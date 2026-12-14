# Tasks: Year on the Air ("Wrapped")

**Input**: Design documents from `specs/029-year-wrapped/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and fail before the
code. Tests use synthetic callsigns (G4TST, M0TST, G4WRA, G4WRB, G4WRC, DL1TST, VK2TST, ZL1TST)
and the country file fixtures.

**Order**: nothing can be seen until an edition is published, so the organiser's story (US6) comes
before the member's (US1–US4), then the club card (US5, P2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US6)

## Phase 1: Setup

- [X] T001 ADR `docs/decisions/0030-year-on-the-air.md`: figures worked out offline by a pure engine
  module and an organiser's command (R1); which contacts count (R2); one row per member, ≤ 8 KB (R6);
  public by default with Private and opt-out (owner, FR-015, FR-015b); Open Graph via
  `run_worker_first` and one picture per edition made with Playwright (R11); the Canvas 2D share
  picture (R12). Link research R1–R15.
- [X] T002 [P] radio-kit (`../radio-kit`, new branch `feat/mode-group`): `src/ham/mode-group.ts`
  exporting `modeGroup(mode: string, submode?: string): 'cw' | 'phone' | 'digital' | 'other'`, with
  a test table covering every ADIF 3.1 mode (CW → cw; SSB, AM, FM, DIGITALVOICE (as phone), C4FM
  submode etc. → phone; FT8, FT4, RTTY, PSK, JT65, MFSK submodes, OLIVIA, JS8 etc. → digital;
  unknown → other). Export from `src/ham/index.ts`; CHANGELOG entry for v0.7.0.
- [X] T003 STOP: ask the owner before pushing radio-kit `feat/mode-group`, opening and merging its
  PR, and tagging v0.7.0. Then `npm_config_allow_git=all npm run kit:switch` to v0.7.0 here; until
  then develop against the local link.

## Phase 2: Foundational (blocks every story)

- [X] T004 Migration test `apps/worker/test/wrapped/migration-0017.test.ts` (fails first): the three
  tables and the column exist; `wrapped_members.figures_json` rejects `length > 8192`;
  `wrapped_club.figures_json` rejects `length > 16384`; `players.wrapped_choice` defaults to
  `'public'` and rejects anything but `'public' | 'private' | 'none'`; `wrapped_years.year` must be
  `BETWEEN 2000 AND 2999` and `period_to > period_from`; deleting a `wrapped_years` row cascades to
  its member and club rows; deleting a player cascades to their member rows.
- [X] T005 `migrations/0017_year_wrapped.sql` exactly as in data-model.md, with the rollback note as
  a header comment. `npm run check:migrations` passes.
- [X] T006 [P] Engine types `packages/rules-engine/src/wrapped/types.ts`: `MemberYear` (v: 1) and
  `ClubYear` (v: 1) as in data-model.md, the input types (`WrappedContact`, `MemberInput` with
  contacts in period and earlier contacts, `ClubContext`), and `PersonalityId`. Export from the
  engine's index under `wrapped`.
- [X] T007 Contacts that count, test first `apps/worker/test/wrapped/read.test.ts`: in the period
  and in some contest's period; excluded from that contest (Replace removal) → not counted unless
  another contest covers it; disallowed (adjustment `disallow`) → not counted; station callsign a
  revoked alias → not counted; approved alias → counted; organiser-imported contacts (025) →
  counted; deleted and suspended members → none; paging returns every contact for a member with
  12,001 contacts in pages of 5,000.
- [X] T008 `apps/worker/src/wrapped/read.ts`: `membersForYear(db)`, `contactsThatCount(db, playerId,
  from, to)` and `earlierContacts(db, playerId, before)` per R2 and R3, paged by `qso_at` (5,000 a
  page) using `CONTACT_COLUMNS`; returns engine `WrappedContact`s.

**Checkpoint**: schema and inputs ready.

## Phase 3: User Story 6 - The organiser publishes it (Priority: P1)

**Goal**: preview, publish, republish and take down an edition, audited.

**Independent Test**: on a seeded local database, preview writes nothing; publish writes members +
2 rows and audit rows; republish replaces; `off` deletes (quickstart §2).

- [X] T009 [P] [US6] Engine tests `packages/rules-engine/test/wrapped/figures.test.ts` for the
  core figures (fail first): `contacts`, `short` when < 10, `rhythm.months` and `top` (earliest on a
  tie), `bands` (site band order on a tie), `modes` with `modeGroup`, determinism (contacts shuffled
  → byte-identical JSON), and the 8 KB limit (a member with 340 countries and 500 squares stays
  under 8192 bytes of JSON).
- [X] T010 [US6] `packages/rules-engine/src/wrapped/figures.ts`: `memberYear(input, ctx)` for the
  figures in T009, enriching with the compiled country table (R4); the other blocks come in US2.
- [X] T011 [P] [US6] Admin tests `scripts/wrapped/commands.test.ts` (fail first): the default period
  is 1 January–30 November; `--to` after 31 December or `--from` after `--to` → usage error (exit 2);
  the preview writes nothing and lists members, short ones, opted out, card counts and checks
  (row > 6 KB, furthest > 20,000 km, > 1,000 contacts in an hour, future dates); `publish` needs
  `--reason`, writes `wrapped_years` (`showing = 1`), member rows, the club row when ≥ 3 members, and
  `wrapped.publish` audit `{ members, club, countryVersion, from, to, republish }`; a second publish
  replaces rows and records `republish: true`; `off` deletes and records `wrapped.off`, and says
  "nothing to take down" with exit 0 when there's none; members with `wrapped_choice = 'none'` get
  no row.
- [X] T012 [US6] `apps/worker/src/wrapped/publish.ts`: `publishStmts(db, edition, members, club)` and
  `offStmts(db, year)`, chunked under D1's 100-parameter limit (JSON via `json_each`, as
  `finalise.ts` does), in one batch.
- [X] T013 [US6] `scripts/wrapped/commands.ts` and wiring in `scripts/admin.ts` and
  `scripts/admin/help.ts`: `wrapped <year> [publish|off|preview-picture] [--from] [--to] [--reason]
  [--json]` as in contracts/cli.md, using the admin context, the newest country file version (R4),
  `read.ts`, the engine and `publish.ts`.
- [X] T014 [US6] Link-preview picture `scripts/wrapped/picture.ts`: an SVG (club name, logo, year,
  "Year on the Air", the site's fonts) rendered to a 1200 × 630 PNG with Playwright's Chromium,
  stored in `wrapped_years.og_png` (≤ 200 KB) with `og_version + 1` and a `wrapped.picture` audit
  row; when Chromium is missing, publish succeeds and prints how to install it. Test in
  `scripts/wrapped/picture.test.ts` (PNG signature, size, fallback message).

**Checkpoint**: an edition can be published locally.

## Phase 4: User Story 1 - Swipe through my year (Priority: P1) 🎯 MVP

**Goal**: a member opens their story and moves through it by touch, mouse, keyboard and screen
reader.

**Independent Test**: publish on the e2e seed, open the story signed in, step through every card on
desktop and phone, light and dark, keyboard only, reduced motion (quickstart §4).

- [X] T015 [P] [US1] Worker tests `apps/worker/test/wrapped/view.test.ts` (fail first) for
  `GET /api/v1/wrapped/:year/:callsign` public case: 200 `{ status: 'ok', year, period, club: {name},
  member, avatar }`; ≤ 2 statements; `Cache-Control: no-cache` and an `ETag`; 400 `VALIDATION_FAILED`
  for a bad year or callsign shape. And `GET /home` gains `wrapped: { year } | null` (newest showing
  edition).
- [X] T016 [US1] `apps/worker/src/wrapped/view.ts` and `apps/worker/src/http/routes/wrapped.ts`
  (registered in the router), plus `home` in `apps/worker/src/http/routes/public.ts`.
- [X] T017 [P] [US1] Theme tokens `--wa-wrap-1-from`, `--wa-wrap-1-to` … `--wa-wrap-15-*`, with dark
  variants, in `apps/web/src/theme.css`; `apps/web/src/contrast.test.ts` checks the card text tokens
  against both ends of every gradient at 4.5:1 (3:1 for large figures). *Done light-only: the site has
  no dark theme (owner, 2026-12-05; `contrast.test.ts` enforces it).*
- [X] T018 [P] [US1] Web tests `apps/web/src/wrapped/story.test.tsx` (fail first): cards in order;
  a segmented progress bar with "Card n of m"; Next/Back buttons, ArrowLeft/ArrowRight, Home/End,
  left/right halves; focus moves to each card's heading; no automatic advance; Play advances every
  6 s and any other control pauses; missing blocks leave their cards out; `short` shows the short
  version; with `prefers-reduced-motion: reduce` no animation class is applied and figures show
  final values at once.
- [X] T019 [US1] The lazy route chunk `apps/web/src/wrapped/` registered in the app's routes for
  `/wrapped/:year/:callsign` and `/wrapped/:year`: `Story.tsx` (the player per contracts/ui.md),
  `count-up.ts`, `wrapped.css`, and the first cards: Hello (avatar or initials over animated waves),
  The big number, Your rhythm, and the summary card. Main chunk stays ≤ 150 KB. *The member route is
  registered here; `/wrapped/:year` arrives with the club card (T026–T030). The upload page became
  its own lazy chunk to make room (main chunk 150.2 → 145.0 KB locally).*
- [X] T020 [US1] Home banner in `apps/web/src/pages/Home.tsx` (from `home.wrapped`): "Your <year> on
  the air is here" for a signed-in member, else "<club>'s <year> on the air"; dismissible for the
  visit. Test in `apps/web/src/pages/home.test.tsx`.

**Checkpoint**: MVP: a member can watch their story.

## Phase 5: User Story 2 - The cards (Priority: P1)

**Goal**: all fifteen cards with exact figures, lines and personality.

**Independent Test**: golden logs per card match hand-worked counts (SC-001); each card renders and
is left out when unsupported.

- [X] T021 [P] [US2] Engine golden tests `packages/rules-engine/test/wrapped/cards.test.ts` with one
  fixture log per card in `packages/rules-engine/test/wrapped/fixtures/` and hand-worked expected
  JSON: world (countries, continents, `allContinents` needs AF, AS, EU, NA, OC, SA; top 5 by
  contacts then name; points in whole degrees), newForYou (absent without earlier contacts), furthest (exact
  distances only, earliest on a tie, `kmPerWatt` from a positive `tx_pwr`), buddy (≥ 2 contacts,
  alphabetical on a tie, club members worked), grids (≤ 100 squares, sorted), outdoors (absent when
  all zero; satellite by `prop_mode = 'SAT'` or `sat_name`), schemes (finalised results in the year:
  best place, award, fun awards, certificates), lastYear (absent without contacts in the previous
  period). *Written in `packages/rules-engine/test/unit/wrapped/` beside the earlier engine tests, with
  the small logs inline and countries from the engine's test country file.*
- [X] T022 [P] [US2] Engine tests `packages/rules-engine/test/wrapped/personality.test.ts` and
  `lines.test.ts`: each personality at its threshold and just below, in rule order, same figures →
  same personality; each line template at its smallest qualifying figures; no template mentions
  days on air, streaks or quiet months (FR-002a).
- [X] T023 [US2] `packages/rules-engine/src/wrapped/figures.ts` (remaining blocks),
  `personality.ts`, `lines.ts` per data-model.md.
- [X] T024 [P] [US2] `packages/rules-engine/test/wrapped/club.test.ts` and
  `packages/rules-engine/src/wrapped/club.ts`: percentile (≥ 5 members, floored to 10s, shown only
  10–90), rarest catch (`members` absent when no one else), members choosing `none` left out of
  every comparison (R8).
- [X] T025 [US2] Web cards in `apps/web/src/wrapped/cards/`: Bands (donut), Modes, Around the world
  (dot-matrix world from `apps/web/src/pages/world-map.ts` with worked countries lighting up; top
  countries with `Flag`), New for you, Furthest contact (great-circle arc drawing itself), Rarest
  catch (spotlight and flag), QSO buddy, Grid squares, Out and about, Your schemes (podium, medals,
  confetti), Your on-air personality (badge). Each has a visually hidden text version of its chart.
  Tests in `apps/web/src/wrapped/cards.test.tsx` (render with figures; absent block → no card;
  text versions present).

## Phase 6: User Story 4 - Send a link with my callsign (Priority: P1)

**Goal**: anyone can open a member's link; members control visibility; chat apps show a preview.

**Independent Test**: signed out, open a public link, an alias link (redirect), a private one and
an unknown one (quickstart §3, §4).

- [X] T026 [P] [US4] Worker tests in `apps/worker/test/wrapped/view.test.ts` and
  `apps/worker/test/wrapped/choice.test.ts` (fail first): private → `{ status: 'private' }`; approved
  alias → `{ status: 'redirect', callsign }`; unknown callsign, no row, `none`, suspended, deleted and
  edition not showing all → the identical `{ status: 'none', year }`; `POST /api/v1/me/wrapped`
  `{ choice }` with `'public' | 'private' | 'none'` only (else 400 `VALIDATION_FAILED`), CSRF-checked,
  audit `me.wrapped_choice` `{ from, to }`; `GET /me` gains `wrapped: { choice, years }`.
- [X] T027 [US4] Implement in `apps/worker/src/wrapped/view.ts`,
  `apps/worker/src/http/routes/me.ts`, and the `/me` response.
- [X] T028 [P] [US4] Worker tests `apps/worker/test/wrapped/og.test.ts` (fail first): for
  `/wrapped/2026/G4WRA` the served HTML has `og:title` "G4WRA's 2026 on the air", `og:description`,
  `og:image` absolute `…/api/v1/wrapped/2026/preview.png?v=<og_version>`, `og:url`, `og:type`,
  `twitter:card`; private and unknown callsigns get the generic club title; values are HTML-escaped;
  one statement; and `GET /api/v1/wrapped/:year/preview.png` (immutable cache when `v` matches,
  404 when none).
- [X] T029 [US4] `apps/worker/src/wrapped/og.ts` (HTMLRewriter over `ASSETS` `index.html`), the route
  in the Worker's fetch for `/wrapped/*`, the picture route, and `run_worker_first: ["/api/*",
  "/wrapped/*"]` in `wrangler.jsonc.example` and wherever setup writes it (check `scripts/setup`).
- [X] T030 [US4] Web: private page ("This one's private"), the "Nothing to see here" page (same for
  every case), alias redirect with `history.replaceState`, last card for visitors ("See the club's
  year", and "See your own" when signed in), and "Copy my link". Account section "Year on the Air"
  in `apps/web/src/pages/Account.tsx` (Public / Private / Don't make one, Save, links to published
  years). Tests in `apps/web/src/wrapped/link.test.tsx` and `apps/web/src/pages/account.test.tsx`.

## Phase 7: User Story 3 - Share my year (Priority: P1)

**Goal**: a 1080 × 1920 PNG of the summary card (or any card) through the share sheet or a
download.

**Independent Test**: on a phone emulation, Share offers a PNG file; on desktop it downloads;
no request leaves the site (quickstart §4).

- [X] T031 [P] [US3] Web tests `apps/web/src/wrapped/share.test.tsx` (fail first, with a stubbed
  canvas, `navigator.canShare` and `navigator.share`): a 1080 × 1920 PNG blob; `share({ files, url })`
  when supported; a download via `<a download>` otherwise; only same-origin fetches (fonts, avatar,
  flags, club logo).
- [X] T032 [US3] `apps/web/src/wrapped/share.ts`: Canvas 2D drawing of the summary card and of any
  single card's headline (R12), with `FontFace` from the site's own font files, the avatar and flags
  via `createImageBitmap`, the club's name and logo and the site's address; Share buttons on the
  last card and a "Share this card" control on each card.

## Phase 8: User Story 5 - The club's year (Priority: P2)

**Goal**: a club card for everyone.

**Independent Test**: publish with ≥ 3 members → the club card shows totals and the map; with 2 →
no club card (quickstart §2, §4).

- [X] T033 [P] [US5] Worker test (fail first) in `apps/worker/test/wrapped/view.test.ts` for
  `GET /api/v1/wrapped/:year`: `{ status: 'ok', …, figures: ClubYear }` with
  `Cache-Control: public, max-age=300`; `{ status: 'none' }` without a club row; `publicMembers`
  lists only members whose choice is `public`.
- [X] T034 [US5] Club route in `apps/worker/src/wrapped/view.ts`; club card page
  `apps/web/src/wrapped/Club.tsx` (totals, top month, bands, modes, world map, links to public
  members' stories). Test in `apps/web/src/wrapped/club.test.tsx`.

## Phase 9: Polish & cross-cutting

- [X] T035 [P] e2e `tests/e2e/wrapped.spec.ts`: publish on the e2e seed through the admin command;
  desktop and phone (320 px), light and dark: banner, every card in order, tap/swipe/keyboard, no
  automatic advance, reduced motion, axe on every card, share picture (PNG 1080 × 1920, no request
  to another origin), private and unknown links, alias redirect, club card, Open Graph tags in the
  served HTML. *Done light only (the site has no dark theme, owner 2026-12-05); the phone project
  is 360 px, with the reflow check on every card.*
- [X] T036 [P] Rehearsal: a step in `tests/rehearsal/season.spec.ts` after judging that publishes
  2027 and checks one member's story and the club card. *Step 13. It found that contacts in a
  judging or final contest weren't counted; R2 says any contest, so now any status but draft.*
- [X] T037 [P] Docs: `docs/FREE_TIER_BUDGET.md` "## 029 year on the air" (R14, with the numbers
  publish printed for the e2e seed and the estimate for 2026) and a history line;
  `docs/TRACEABILITY.md` 029 table (FR-001–FR-016, SC-001–SC-005 → tests); README feature line;
  Help page section "Year on the Air" (what it covers, who can see it, how to make it private).
- [X] T038 Full checks: `npm test`, typecheck, lint, format, `check:*`, build (main chunk ≤ 150 KB),
  `npm run rehearse`, and the whole e2e suite (`WA_E2E_PORT=8790 npm run test:e2e`). Then STOP:
  ask the owner before pushing, opening the PR (it touches `migrations/` and
  `wrangler.jsonc.example`, so it needs a `## Rollback` section) and merging.
- [X] T039 STOP: publishing the 2026 edition on the live site is a live database write; ask the
  owner first, with the preview's output.

## Dependencies & Execution Order

- **Setup (T001–T003)**: T003 waits on the owner; work continues against the local radio-kit link.
- **Foundational (T004–T008)**: blocks every story.
- **US6 (T009–T014)** before any page has data; **US1 (T015–T020)** is the MVP with three cards;
  **US2 (T021–T025)** fills in the cards; **US4 (T026–T030)** and **US3 (T031–T032)** can run in
  parallel after US1; **US5 (T033–T034)** after T024 (club figures).
- **Polish (T035–T039)** last.

### Parallel examples

- After T008: T009 (engine tests) ∥ T011 (admin tests) ∥ T017 (tokens) ∥ T018 (player tests).
- In US2: T021 ∥ T022 ∥ T024.
- After US1: US4's T026 ∥ T028 ∥ US3's T031.

## Implementation strategy

1. MVP: Setup, Foundational, US6, US1. A member can watch a three-card story from a published
   edition. Validate, then continue.
2. Add US2 (all cards), then US4 (links, privacy, previews) and US3 (sharing), then US5 (club).
3. Polish, the full checks, and the owner's approvals for the kit release, the PR and the live
   publish.
