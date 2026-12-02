# Implementation Plan: Public Site

**Branch**: `006-public-site` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-public-site/spec.md`

## Summary

Everything visitors see, built on 005's stored scores:
- **Pages:** home, contest pages (overview, rules, leaderboards, activity, changelog), entrant
  pages (score card, progress grid, an SVG map, own suggestions) and Help, as routes in 004's SPA.
- **Hall of Fame:** this site's contests plus past SDARC schemes, archived as their published
  standings. They're loaded from private files with a new `npm run archive` command.
- **Ranking:** leaderboards rank at read time with the engine's `rankBoard`, without loading
  reference data (research R3).
- **Caching:** every public response is cached in D1 keyed by the contest's score version, which
  is bumped in the same batch as each score write (R2). A view therefore usually reads two rows,
  keeping a busy day inside the Free plan's read allowance.
- **Movement:** a weekly `snapshot` job stores ranks for movement arrows (R4).
- **Activity:** 005's finish records up to 10 activity lines of entity labels per upload, never
  worked callsigns or times (R5).

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19

**Primary Dependencies**:
- `@worked-all/rules-engine`: `rankBoard`, `renderRules`, `creditLabel`, and the compiled valid set
  and dimensions.
- `@worked-all/refdata`: the archive file schema and validation (pure).
- `@sdarc/radio-kit` `http`, `web`, `ham` (callsign validation) and `ops` (CLI).
- No new runtime dependencies.

**Storage**: D1 migration 0004 adds `contest_versions`, `site_versions`, `public_cache`,
`rank_snapshots`, `activity` and `archive_schemes/tables/rows`, plus the `job_state` rebuild
adding `snapshot`.

**Testing**:
- Vitest: Workers integration for the endpoints, cache invalidation, snapshot job, archive
  import and the privacy scan; Node for archive validation; jsdom for the pages.
- Playwright e2e and axe.
- workerd benches for the public endpoints with 200 entrants.

**Target Platform**: Cloudflare Workers (fetch, scheduled); evergreen browsers; Node (CLI)

**Project Type**: web application (Worker API, SPA) plus a CLI

**Performance Goals**:
- Public endpoints ≤ 10 ms CPU and ≤ 45 queries, cold included.
- A cache hit reads ≤ 3 rows.
- A new score is visible within 1 minute.

**Constraints**:
- Free plan: 5 M rows read and 100 k rows written a day; 100 k requests a day.
- CSP: no other origins.
- Constitution VII: no contact-level data in public.
- Archive files are never committed.

**Scale/Scope**: ≤ 200 entrants, ≤ 20 contests, ≤ 17 boards per contest, ≤ 30 archived schemes of
≤ 50 tables × 1,000 rows

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Versioned D1 cache: a view reads ≤ 3 rows until a score changes. Ranking needs no reference data. Weekly snapshots and capped activity bound the writes. Benches gate every endpoint | Pass |
| II. Portable | No new secrets or services; works on `*.workers.dev` (no Cache API dependency) | Pass |
| III. Contests Are Data | Boards, breakdowns, grids and labels come from rules documents and the engine; no contest-specific code | Pass |
| IV. Deterministic, server-authoritative | Ranks come from the engine's `rankBoard` over stored scores; a test compares them with a full rebuild's ranking | Pass |
| V. Frozen / Reproducible | Public pages show the versions scores record. Archived schemes are shown exactly as published, never re-scored | Pass |
| VI. Shared Foundations | Uses radio-kit `http`, `web`, `ham` and `ops`; nothing duplicated | Pass |
| VII. Privacy and security | Public data stops at credits-level facts. Activity stores labels only. Withdrawn and deleted entrants are hidden; archived rows can be removed on request. Archive files live in `data/private/` | Pass |
| VIII. Test-first, history | Tests before code; the ranking-equals-engine test; archive round-trip tests | Pass |
| IX. Accessible | 004's frame; axe and keyboard e2e for every new page; grid and map have text alternatives; medals and arrows carry text | Pass |

No violations. **Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/006-public-site/
├── plan.md
├── research.md          # R1–R14
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── pages.md
│   └── cli.md
└── tasks.md
```

### Source Code

```text
migrations/0004_public.sql
packages/refdata/src/archive.ts                 # archive@1 schema and validation (pure)
apps/worker/src/public/{cache,versions,home,contest,boards,entrant,activity,snapshot,hall-of-fame}.ts
apps/worker/src/archive/store.ts                # import, replace, remove-row, delete
apps/worker/src/http/routes/public.ts
apps/worker/src/scoring/{finish,jobs,rebuild,rescore-scan,standings}.ts   # version bumps, activity
apps/worker/src/entries/service.ts, entrants/deletion.ts                  # version bumps
apps/worker/src/refdata/{registry,jobs}.ts      # `snapshot` job
apps/web/src/pages/{Home,Contest,Leaderboard,Entrant,HallOfFame,ArchivedScheme,Help}.tsx
apps/web/src/public/{grid,map,rules-view}.tsx
scripts/archive.ts, scripts/archive/commands.ts (+ tests); scripts/scoring/commands.ts (+ snapshot)
apps/worker/test/fixtures/archive/{wac-2015,bad}.json     # synthetic
tests/e2e/{public,hall-of-fame}.spec.ts; a11y.spec.ts and keyboard.spec.ts extended
apps/worker/bench/public.bench-test.ts
docs/organisers: docs/archive.md
```

**Structure Decision**: the public read models live in `apps/worker/src/public`. They're pure
functions over rows where possible, so they can be tested on their own and reused by 007's
results. Archive validation is pure (`packages/refdata`), so the CLI checks a file before opening
any database.

## Phasing

1. **Foundation:**
   - migration 0004;
   - version bumps wherever scores or visibility change;
   - the public cache helper;
   - ranking without reference data.
2. **US1:** the leaderboards endpoint and page, the snapshot job, search, sort and movement.
3. **US2:** home, contest tabs (overview, rules, activity, changelog) and 005's finish writing
   activity.
4. **US3:** the entrant endpoint, grid, map, "next" and the page.
5. **US4:** archive validation, the store, the CLI, the Hall of Fame endpoints and pages.
6. **US5:** Help.
7. **Polish:**
   - the privacy scan;
   - benches into `docs/FREE_TIER_BUDGET.md`;
   - a11y and keyboard;
   - docs;
   - the quickstart;
   - the full gate.

## Dependencies and hand-offs

- **005:** `scores`, `credits`, `standings()`, finish, jobs and rebuild (each gains a version bump
  in its score-writing batch); explanations and "Your contacts".
- **004:** entries and visibility (withdraw and restore bump the version); the frame and theme.
- **003:** the changelog; the scheduled dispatcher (gains `snapshot`); prune (gains `public_cache`
  and `rank_snapshots` retention).
- **007:** fills in the Results tab and the Hall of Fame winners for this site's contests, reusing
  the board read model.
- **Owner:** the URLs of past results pages, to be extracted into `data/private/archive/`.

## Complexity Tracking

No constitution violations to justify.
