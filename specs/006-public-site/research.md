# Research: Public Site (006)

## R1. Still a single-page app

- **Decision**: public pages are routes in 004's SPA, fed by small JSON endpoints. No server-side
  rendering; the 004 `<noscript>` notice stays.
- **Rationale**: the frame, theme, router and accessibility tests already exist (004); a second
  rendering path would double the page work. Public JSON is cheap to cache (R2), and the main bundle
  has room (85.9 KB of 150 KB).
- **Alternatives**: Worker-rendered HTML for public pages. It would read without JavaScript, but
  every public page would cost Worker CPU for templating, and two renderers would drift.

## R2. Public data is cached in D1, keyed by a contest's score version

- **Decision**:
  - **Version**: `contest_versions(contest_id, scores_version, updated_at)`, bumped in the same D1
    batch as every `scores` write (005 finish, job final step, rebuild apply, deletion) and every
    entry change that hides or shows an entrant (withdraw, restore, deletion).
  - **Cache**: `public_cache(key, version, json, created_at)`. A public endpoint reads the contest's
    version and its cached row in one batch; if the row's version matches, it returns the JSON as
    text. Otherwise it recomputes, stores the row, and returns.
  - **Isolate memo**: the latest response per key is also kept in memory for 10 s, with no D1 read.
  - **HTTP**: `Cache-Control: public, max-age=30` so browsers don't re-ask on every click.
- **Rationale**:
  - Ranking 200 entrants reads 200+ rows; 10,000 views a day would read 2–6 million rows against
    the Free plan's 5 million (spec SC-004). With the cache, a view reads 2 rows until a score
    changes.
  - Cloudflare's Cache API does nothing on `*.workers.dev` hosts (D8 allows them), so it can't be
    the answer.
  - Freshness (FR-011, SC-003) holds because a score write bumps the version in the same batch.
- **Alternatives**: a fixed TTL without versions (stale for the TTL, and still recomputes on every
  miss); the Cache API (unavailable on workers.dev); materialising standings on every score write
  (writes rows for 200 entrants per upload).

## R3. Ranking without loading reference data

- **Decision**: leaderboards rank stored `scores` with the engine's `rankBoard`, given a minimal
  compiled shape (`{ contest }`) because ranking reads only the rules (tie-breaks, bonuses). 005's
  `standings()` gains this path.
- **Rationale**: compiling a contest loads the country table (≈ 3–4 ms cold). Ranking doesn't need
  it, so a cold leaderboard miss costs ≈ 1 ms.
- **Alternatives**: calling 005's `standings()` as is (it compiles).

## R4. Weekly movement from a snapshot table

- **Decision**: a scheduled `snapshot` job (in 003's dispatcher, before `scoring`) runs weekly
  (Mondays 00:00 UTC). For each open, closed or judging contest and each visible board, it stores
  rank and total per active entrant in `rank_snapshots`, keeps the last 8 weeks, and stops once a
  contest is final. Leaderboards compare with the latest snapshot.
- **Rationale**: spec FR-009. About 200 entrants × up to 17 boards × 3 contests is about 10,000
  rows written once a week. Even on the busiest board, that fits in one step (one D1 batch per
  contest, under 10 ms).
- **Alternatives**: deriving movement from score history (not stored).

## R5. Activity is written at finish, not derived from credits

- **Decision**: `activity(id, contest_id, player_id, at, label)`. 005's finish, after reducing,
  inserts up to 10 lines for the credits on the entrant's main board that this upload's contacts
  newly hold (`first_import_id = import`), using the engine's `creditLabel` ("Andorra · 6m").
  Jobs don't add activity. Keep the last 200 per contest (pruned at insert). Shown only for active
  entries of non-deleted players, joined at read time.
- **Rationale**:
  - Credits record when the contact was made, not when it was credited.
  - Storing a label (entity and dimensions only) means no worked callsign or contact time ever
    reaches public data (FR-005, SC-005).
  - Activity is a display feed, not results: rebuilds ignore it.
- **Alternatives**: a `credited_at` column on `credits` (rebuilds couldn't reproduce it).

## R6. Progress grid from the entrant's credits and the contest's valid set

- **Decision**:
  - **Server**: `GET /contests/:id/entrants/:call` returns the score card plus a grid built from the
    entrant's credits on their main board. Its rows are entities (with labels) and its columns the
    board's other key dimensions (for example band × mode group). It also returns the valid set's
    size and, when the set is bounded and listable, the unworked entities. Cached as in R2.
  - **Bounded sets** (EU countries, members, a list) are listed in full.
  - **Unbounded sets** (all squares) show worked entities and counts only, with no "needed" list.
- **Rationale**: spec FR-012, FR-014, edge case "very large grids". Entity labels need the compiled
  contest (country names), which is cached per isolate (005).

## R7. Maps drawn by the site

- **Decision**: an inline SVG.
  - **Countries**: dots at each worked country's centre (the country file's latitude and longitude),
    on an equirectangular frame with graticule lines.
  - **Maidenhead fields, squares and subsquares**: rectangles in their true positions.
  - No base map, tiles or fonts. The SVG has a text alternative: the grid, and "N of M worked".
- **Rationale**: FR-013, FR-025 (CSP forbids other sites). The data is already on the server.
- **Alternatives**: an OSM or other tile service (external requests); bundled world outlines
  (adds 100+ KB for little gain; can come later).

## R8. "What you need next"

- **Decision**: for the signed-in entrant's own page, `GET /contests/:id/me/next` lists up to 20
  unworked combinations (entity × the board's other key dims). They're ordered by how many entrants
  in the contest hold them (popularity from `credits`, computed in the same cached recompute as the
  leaderboard), then by label.
- **Rationale**: FR-015, "most common first" means easiest to find. Popularity is one grouped query
  per recompute.

## R9. Rules page from the engine, cached by rules hash

- **Decision**: `GET /contests/:id/rules` returns the engine's `renderRules` view (002), cached in
  `public_cache` by `rules_hash` (it changes only when the rules change). The web app renders the
  view's blocks; the main bundle doesn't include the engine.
- **Rationale**: FR-003, "identical to the organiser's preview" (the CLI previews the same view).

## R10. Archived schemes: a file format, three tables and an organiser command

- **Decision**:
  - **File**: one JSON file per scheme (`worked-all/archive@1`) in `data/private/archive/`,
    validated by a schema in `packages/refdata` (pure, testable in Node).
  - **Tables**: `archive_schemes`, `archive_tables`, `archive_rows`. Re-import replaces the scheme
    in one D1 batch (delete, then insert).
  - **CLI**: `npm run archive -- import <file> --reason`, `list`, `show <id>`,
    `remove-row <id> <table> <callsign> --reason`, `delete <id> --reason`. Audited as
    `organiser:<name>`.
  - **Extraction from the owner's URLs** happens outside the site, once per page, into this
    format (assumption in the spec).
- **Rationale**: FR-017–FR-022, FR-028; owner's decision 2026-12-02. A schema-validated file keeps
  "exactly as published" checkable (SC-006).
- **Alternatives**: CSV per table (loses scheme metadata and multi-table structure); storing the
  original HTML (not structured, and might carry more than the tables).

## R11. Hall of Fame

- **Decision**: `GET /hall-of-fame` lists every year with:
  - **Archived schemes**: title, and winners (place 1 of each table).
  - **This site's contests**: status "in progress", "results pending" (closed or judging) or "final"
    (007 fills in winners).

  Cached by a global version bumped on archive changes and contest status changes.
- **Rationale**: FR-017, US4 AS4.

## R12. Hidden boards, withdrawn and deleted entrants

- **Decision**: visible boards exclude `hidden`. Every public query joins entries with
  `status = 'active'` and players with `status <> 'deleted'` (005 `standings()` already does).
- **Rationale**: FR-007, SC-005.

## R13. Budget per public request

| Request | Hit | Miss (recompute) |
|---|---|---|
| Leaderboard | 2 reads, 1 query | ≤ 6 queries; ranking 200 entrants ≈ 1 ms |
| Entrant page | 2 reads | ≤ 8 queries; compiled contest (cached per isolate); grid ≈ 1–2 ms |
| Home | 1 + contests | ≤ 10 queries |
| Rules | 2 reads | renderRules ≈ 1 ms |

Benches with 200 entrants and 3 contests prove it, cold included (SC-004).

## R14. Help content as static pages

- **Decision**: Help is static text in the web app (no API). It's split into sections with anchors
  (exporting ADIF per logger, station and operator rules, FAQs). The station rules text comes
  from 005's behaviour (ADR-0018).
- **Rationale**: FR-023; nothing dynamic.
