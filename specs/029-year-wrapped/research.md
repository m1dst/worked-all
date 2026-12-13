# Research: Year on the Air ("Wrapped")

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-13

Each decision gives what was chosen, why, and what else was considered. File references are to
the repository as of `main` at e7ea9da.

## R1. Where the figures are worked out

**Decision**: a pure module `packages/rules-engine/src/wrapped/` works out every figure from plain
inputs (a member's contacts in the period, their earlier contacts, the country table, the club's
per-member summaries). The admin command `npm run admin -- wrapped <year>` (local Node) reads D1,
calls it, and writes the rows. Nothing runs in a Worker request or a scheduled run (FR-002).

**Rationale**: the engine package is already pure, deterministic and golden-tested (Principle IV,
VIII), and its `enrich` module already gives each contact its country, continent, CQ zone, 4-character
square and distance (`packages/rules-engine/src/enrich/enrich.ts`, `registry/fields.ts:40-57`). Fun
awards (026) work the same way: `apps/worker/src/results/fun.ts` is imported by the local-Node
`results fun` command (`scripts/results/commands.ts:322`).

**Alternatives**: a Worker endpoint or cron (rejected: a year of contacts can't be read in 10 ms
CPU); working it out in the member's browser (rejected: club comparisons need every member's
figures, and figures must be identical for everyone who opens the link).

## R2. Which contacts count

**Decision**: a member's contact counts in year *Y* when all of these hold:

1. `qso_at` is within the edition's period `[from, to]` (UTC, inclusive dates).
2. Some contest (not deleted) has a period that contains `qso_at` and the contact isn't in
   `contact_exclusions` for that contest. This is what "in the club's schemes" means: the contact
   lies in a scheme and wasn't removed from it, by a Replace upload or by a judge.
3. It isn't disallowed by a judge (an `adjustments` row with kind `disallow` for its fingerprint).
   A disallow already adds a `contact_exclusions` row (0005:35), so rule 2 covers it; rule 3 is a
   belt-and-braces check in tests.
4. Its station callsign, when recorded, isn't a **revoked** alias of the member. Contacts are stored
   per member, not per callsign, so contacts logged under the registered callsign or an approved
   alias (whenever approved) count; see the spec's edge cases.
5. The member's account is active (not deleted or suspended). Deleted accounts' contacts are gone
   (004).

Contacts the organiser imported for a member (025) are ordinary stored contacts and count.

"Earlier contacts" for *New for you* and *change on last year* use the same rules with `qso_at`
before `from` (all of history for "ever", the previous edition's period for "last year").

**Rationale**: the contacts table holds one copy per member (`0003_scoring.sql`, primary key
`(player_id, fingerprint)`), and a contest takes its contacts by time window, so "in a scheme" is a
period test plus the exclusions table.

**Alternatives**: only contacts in contests the member entered (rejected: an entry may have been
withdrawn after a year of uploads, and the owner's wording is "the contacts the site holds");
reading the stored credits (rejected: credits are per board and deduplicated, so they undercount).

## R3. Reading the contacts in local Node

**Decision**: one query per member, paged by `qso_at` in pages of 5,000 rows, using the existing
`CONTACT_COLUMNS` (`apps/worker/src/scoring/contacts.ts:52`) and index `contacts_player_time`. The
command reads through the admin context's database (`scripts/admin/context.ts`), local or remote.

**Rationale**: fun awards read one member at a time with no paging (`fun.ts:54`); a 100,000-contact
member (the spec's edge case) needs paging to keep each D1 response small. Reads are counted in
the budget (R14).

## R4. Country file and enrichment

**Decision**: the figures use the newest country file version stored (the one in force at publish),
compiled once in Node; its version is recorded on the edition (`wrapped_years.country_version`).
Enrichment reuses the engine's `enrichQso` with that table: country (primary prefix and name),
continent, CQ zone, grid4, `distanceKm` (from both locators when present; otherwise the figure is
left out, not approximated, so the furthest-contact card is exact).

**Rationale**: the spec's edge case ("the country file in force at publish, recorded with the
year"). The engine's distance falls back to entity centres (`approx: true`); the furthest-contact
card uses only exact distances, so no member gets "18,000 km" from two country centres.

## R5. Mode groups (CW, phone, digital)

**Decision**: add `modeGroup(mode, submode?) → 'cw' | 'phone' | 'digital' | 'other'` to radio-kit's
`ham` module, in a minor release (v0.7.0), with the ADIF mode list as its test table. Worked All
uses it in the Modes card.

**Rationale**: generic radio code belongs in radio-kit (Principle VI); War Machines can use it too.
Nothing in either repository groups modes today. The release needs the owner's approval, as for
v0.6.0.

**Alternatives**: a table inside Worked All (rejected by Principle VI).

## R6. Storage

**Decision**: migration `0017_year_wrapped.sql` adds three tables and one column:

- `wrapped_years` — one row per edition: year, period, country file version, published at, showing,
  the preview picture (PNG, R11) and its version.
- `wrapped_members` — one row per member per edition: figures JSON (≤ 8 KB, checked at publish).
- `wrapped_club` — one row per edition: club figures JSON.
- `players.wrapped_choice` — `'public'` (default), `'private'` or `'none'` (don't make one).

See [data-model.md](data-model.md).

**Rationale**: FR-006 (one small row per member and one for the club); a single choice per member
covers "make it private at any time" and "opt out before publish" across editions with one column.

**Alternatives**: a choice per member per edition (rejected: members would have to opt out again
each year); storing figures in the audit log or a settings row (rejected: one read per page).

## R7. The figures each card needs

**Decision**: the member row holds exactly the card figures, no contacts. The worked countries are
stored as primary prefixes with rounded coordinates for the map (one decimal), so the page needs no
country table. Card rules, thresholds and tie-breaks are in [data-model.md](data-model.md#card-figures);
they are fixed, documented and golden-tested (FR-003, SC-001).

Tie-breaks (spec edge cases): the earliest month; the band or mode first in the site's band and mode
order; the QSO buddy first alphabetically; the rarest country by fewest members, then name.

## R8. Club comparisons without revealing anyone

**Decision**:

- **Percentile** ("more than N% of the club"): computed over members with contacts in the edition who
  didn't choose `none`; shown only when there are at least 5 such members; N is floored to a multiple
  of 10 and shown only when 10 ≤ N ≤ 90 (so never "100%" or "the only one").
- **Rarest catch**: for each country, the number of such members who worked it; the member's country
  with the fewest, shown as "one of N members" only when N ≥ 2, otherwise "a country no one else in
  the club worked this year" without a number.
- **QSO buddy's "club members worked"**: distinct worked callsigns that are registered, active
  members' callsigns or approved aliases.
- **Club card**: totals over the same members; not published when fewer than 3 (FR-016).

**Rationale**: FR-004 and US2 scenario 3; members choosing `none` are left out of every comparison
(US4 scenario 7).

## R9. The story player

**Decision**: a lazily loaded route chunk (`apps/web/src/wrapped/`) at `/wrapped/:year/:callsign`
and `/wrapped/:year` (the club card). Cards are React components drawing SVG and CSS. The player:

- shows one card at a time with a segmented progress bar;
- moves by the left and right halves of the card (tap or click), swipe, the arrow keys, and Back
  and Next buttons; Home and End go to the first and last card;
- never advances by itself; a Play button starts a timed advance (6 s a card) that any interaction
  stops (FR-012, WCAG 2.2.2);
- moves focus to each new card's heading, and the card's words and figures are in reading order with
  a text version of every chart (a visually hidden list or table) (US1 scenario 5);
- leaves out cards whose figures are absent (FR-013);
- with fewer than 10 contacts, shows the short version (US1 scenario 6).

**Rationale**: the main web chunk is at 149.7 KB of its 150 KB budget, so all of this must be lazy;
the site's router already loads chunks lazily (028's upload preview).

## R10. Animation and colour

**Decision**: CSS keyframes and SVG stroke and transform animations, plus one small
`requestAnimationFrame` count-up helper. Each card has its own gradient from new theme tokens
(`--wa-wrap-<n>-from/-to`, light and dark); all text sits on the gradient's darker side or on a
token-coloured panel, with `contrast.test.ts` checking every text token against both gradient ends.
`prefers-reduced-motion: reduce` turns every animation off and shows end states at once
(FR-010, FR-011, US1 scenario 4). Confetti is a fixed set of SVG shapes animated with CSS, no
library.

**Rationale**: no animation library (FR-011); colours as tokens (Principle IX).

## R11. Link previews (Open Graph)

**Decision**:

- `run_worker_first` gains `/wrapped/*` (in `wrangler.jsonc.example` and setup). For those paths the
  Worker reads the SPA's `index.html` from `ASSETS`, looks up the callsign (one D1 query), and adds
  `og:title`, `og:description`, `og:image`, `og:url`, `twitter:card` with `HTMLRewriter`. A callsign
  with nothing to show, or a private one, gets the generic "<club>'s year on the air" title, so the
  preview reveals nothing extra (US4 scenario 6).
- The picture is one PNG per edition, made at publish (FR-015a), stored in `wrapped_years.og_png`
  (≤ 200 KB) and served at `GET /api/v1/wrapped/<year>/preview.png` with a long cache keyed by its
  version.
- The PNG is drawn in local Node by rendering an SVG with the site's own fonts in Playwright's
  Chromium, which the project already uses for e2e. If Chromium isn't installed, publish goes ahead
  without a picture and says how to add it (`npx playwright install chromium`, then
  `wrapped <year> preview-picture`).

**Rationale**: chat apps read only server HTML; no per-request drawing (FR-015a); no new dependency.

**Alternatives**: `@resvg/resvg-js` as a Worked All dev dependency (rejected: a new native
dependency, and it can't read the site's woff2 fonts); a fixed committed picture (rejected: the
spec asks for one per year).

## R12. The share picture

**Decision**: drawn with the Canvas 2D API in the member's browser (1080 × 1920), using the site's
own fonts loaded with `FontFace` from `/assets`, the member's avatar and flags fetched from the site
and decoded with `createImageBitmap`, then `canvas.toBlob('image/png')`. Offered with
`navigator.share({ files })` when `navigator.canShare` accepts it, otherwise downloaded through an
`<a download>` with an object URL (a navigation, not an image load, so the CSP is unchanged).

**Rationale**: drawing an SVG into a canvas taints it in some browsers (Safari) and needs fonts
inlined; drawing directly with Canvas 2D avoids both. The only existing canvas code is the avatar
encoder (`apps/web/src/avatar/encode.ts`).

## R13. Visibility, opt-out and the "nothing to see" page

**Decision**:

- Account page: a "Year on the Air" choice with three options: Public (default), Private, Don't make
  one. `POST /api/v1/me/wrapped` (CSRF-checked) sets `players.wrapped_choice` and writes an audit row.
- `GET /api/v1/wrapped/:year/:callsign` returns the figures for a public member, `private` for a
  private one, a redirect target for an approved alias, and the same `none` for every other case
  (no such callsign, not a member, no contacts, `none` chosen, suspended or deleted).
- Choosing `none` after publish hides the member's row like `private`; the next publish doesn't make
  one and leaves them out of comparisons.

## R14. Budget

**Decision**: recorded in `docs/FREE_TIER_BUDGET.md` under "## 029 year on the air":

- **Publish (local Node, remote D1)**: reads ≈ all stored contacts of active members (Scrabble 2026:
  ≈ 40,600 rows) plus their earlier contacts; writes = members + 2 rows (100 members → 102 rows,
  SC-003).
- **Member page**: one request, 2 statements (resolve callsign or alias; read the row), no scoring
  (FR-008).
- **Preview HTML**: one Worker request and 1 statement per `/wrapped/*` page view (R11).
- **Preview picture**: one request per chat-app fetch, cached for a year by version.

## R15. Public cache and freshness

**Decision**: member responses carry `Cache-Control: no-cache` with an `ETag` of the edition's
published-at time plus the member's choice, so browsers revalidate (a 304 costs the same one
indexed read) and a member who switches to private is hidden at once. The club response, which
names no one but public members, may be cached for 5 minutes.

**Rationale**: privacy changes must take effect straight away; a single indexed read per view is
well within the budget, so no public-views cache entry is needed.
