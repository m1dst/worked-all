# Tasks: Country Flags

**Input**: Design documents from `specs/028-country-flags/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and fail before the
code. Tests use synthetic callsigns (G4TST, GM4TST, GW4TST, GI4TST, EI4TST, F4TST, G4TST/MM) and
the country file fixtures.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US4)

## Phase 1: Setup

- [X] T001 ADR `docs/decisions/0029-country-flags.md`. It records:
  - flag-icons rasterised to 32 × 24 PNGs in radio-kit (R1);
  - the table keyed by primary prefix, with the borrowing rules and Northern Ireland → Union flag
    (owner, 2026-12-12) (R2);
  - static files without the Worker (R5);
  - `entries.home_entity` written by the score writer (R7);
  - no flags on the map (owner);
  - the cache format constant (R13).

  Link research R1–R13.
- [X] T002 [P] radio-kit (`../radio-kit`, new branch `feat/flags`): the skeleton.
  - Add `src/flags/index.ts`, the exports `"./flags": "./src/flags/index.ts"` and
    `"./flags/png/*": "./src/flags/png/*"` in `package.json`, and `flags` in the pure project of
    `vitest.config.ts`.
  - Add dev dependencies `flag-icons@7.8.0` and `@resvg/resvg-js`, with the justification from R1
    in the PR body.
- [X] T003 [P] radio-kit `scripts/flags-snapshot.ts` (`npm run flags:snapshot -- <cty.dat>`).
  - It parses the file with `parseCountryFile` and writes `src/flags/entities.snapshot.json` as
    `{ source, date, entities: { prefix, name, dxcc }[] }`, sorted by prefix.
  - Run it on the current AD1C `cty.dat`, downloaded to a scratch folder and not committed; commit
    the snapshot. Its header attributes AD1C (R12).

## Phase 2: Foundational (blocks every story)

- [X] T004 radio-kit: failing tests `src/flags/flags.test.ts`, for the invariants in data-model.md:
  1. every snapshot entity has a row in `ENTITY_FLAGS`;
  2. every `flag` has `src/flags/png/<code>.png`, and every PNG is used or is `xx`;
  3. every PNG passes `inspectRaster` and is exactly 32 × 24;
  4. borrowed and `xx` rows have a non-empty `why`.

  Plus functional tests:
  - `flagForEntity('GI') === 'gb'`, `flagForEntity('GM') === 'gb-sct'`,
    `flagForEntity('CU') === 'pt'`, `flagForEntity('IT9') === 'it'`,
    `flagForEntity('GM/s') === 'gb-sct'`, `flagForEntity('CE9') === 'xx'` (Antarctica),
    `flagForEntity('ZZZ') === 'xx'`;
  - `flagForCallsign(table, 'G4TST')` gives England's flag, `'G4TST/MM'` gives `null`, and an
    invalid callsign gives `null`;
  - `unmappedEntities` lists an entity added to a fixture table.
- [X] T005 radio-kit `src/flags/table.ts`: `ENTITY_FLAGS` for every snapshot entity.
  - Follow R2's rules, written in the file header: own flag; nation's flag with a `why`; UN flag for
    the UN and ITU entities; `xx` with a `why` otherwise.
  - Northern Ireland (`GI`) → `gb`, `why: "No official flag of its own; Union flag (owner,
    2026-12-12)"`.
  - Antarctica → `xx`.
  - The owner may review the borrowed rows in the PR.
- [X] T006 radio-kit `scripts/flags-render.ts` (`npm run flags:render`).
  - It rasterises `node_modules/flag-icons/flags/4x3/<code>.svg` with `@resvg/resvg-js` to
    `src/flags/png/<code>.png` at 32 × 24, for every code `ENTITY_FLAGS` uses plus `xx`.
  - It deletes PNGs that aren't used.
  - Run it and commit the PNGs.
  - Copy flag-icons' licence to `src/flags/LICENSE-flag-icons.txt`.
  - A second run leaves `git status` clean.
- [X] T007 radio-kit `src/flags/index.ts`: `FlagCode`, `flagForEntity`, `flagForCallsign` (via
  `lookup` from `../dxcc`) and `unmappedEntities`, to pass T004.
  - README row: "`@sdarc/radio-kit/flags` | Which flag each DXCC entity shows, and the pictures".
  - `CHANGELOG.md` "## 0.6.0 — <date>"; `package.json` 0.6.0; `npm run release:check`.
  - **Stop and ask the owner** before pushing, opening the PR, merging and tagging v0.6.0.
- [X] T008 Pin radio-kit v0.6.0 in `package.json` and `package-lock.json` (`npm run kit:switch`, with
  `npm_config_allow_git=all` on Node 26); `npm run check:kit-pin`.
- [X] T009 [P] Failing test `apps/worker/test/public/cache-format.test.ts`: a `public_cache` row stored
  under the previous format is recomputed, not served. Then add `PUBLIC_VIEWS_FORMAT` (first value
  `'f1'`) to the version compared in `cachedJson`, in `apps/worker/src/public/cache.ts`. It is
  applied to both the isolate memo and the stored row (R13).
- [X] T010 [P] Flag pictures on the site, in `apps/web/vite.config.ts` (no new package).
  - A plugin that copies `@sdarc/radio-kit/flags/png/*.png` into `dist/flags/` on `writeBundle`, and
    the licence to `dist/licences/flag-icons-MIT.txt`.
  - A `configureServer` middleware serving `/flags/<code>.png` in development, refusing anything
    that doesn't match `^[a-z]{2}(-[a-z]{3})?$`.
  - Add `/flags/*` with `Cache-Control: public, max-age=604800` to `apps/web/public/_headers`.
  - The copy is checked end to end: T030 fetches `/flags/gb-eng.png` from a built site.
- [X] T011 [P] The `Flag` component.
  - First, failing tests `apps/web/src/frame/flag.test.tsx`: renders
    `<img src="/flags/<code>.png" alt="" width="16" height="12" class="flag" loading="lazy"
    decoding="async">`; it has no accessible name; an invalid code renders nothing.
  - Then `apps/web/src/frame/Flag.tsx`.
  - Token `--wa-flag-edge` in `apps/web/src/theme.css` (a mid grey with ≥ 3:1 against
    `--wa-white`, checked in `apps/web/src/contrast.test.ts`).
  - `.flag` in `apps/web/src/styles.css`: `display:inline-block; vertical-align:-0.1em;
    outline:1px solid var(--wa-flag-edge); outline-offset:-1px; margin-inline-end:0.35em;
    flex:none`.

**Checkpoint**: the kit release is pinned, flags are served, the component exists, and cached views
refresh.

## Phase 3: User Story 1 — Flags beside country names (P1) 🎯 MVP

**Goal**: the entrant grid, "What you need next" and a new rules-page list show flags before
country names.

**Independent Test**: an entrant page and rules page for a country contest show a flag, or the
placeholder, before every country name; non-country contests show none; axe passes and each name
is read once.

- [X] T012 [P] [US1] Failing tests `apps/worker/test/flags/lists.test.ts`.
  - The entrant view's `grid.entities[].flag` is set for the WAE contest, with `CU` → `pt`.
  - `nextFor` items carry `flag`.
  - A grid-square contest (`fields-2028` preset) has no `flag` fields.
  - `map.points` have no `flag`.
  - `rulesView` returns `countries` sorted by name (`en-GB`) with `{ id, name, flag }` for WAE, and
    none for a non-country contest.
  - Statement counts for the entrant view and rules are unchanged (the existing counting helper).
- [X] T013 [US1] `apps/worker/src/public/entrant.ts`.
  - In `progressView`, add `flag: flagForEntity(e.id)` to grid entities when
    `cc.entityIsCountry && cc.entityOf === 'country'`.
  - In `nextFor`, keep each candidate's entity id and add `flag` under the same condition.
  - Update `EntrantView['grid']` and the next type.
- [X] T014 [US1] `apps/worker/src/public/contest.ts` `rulesView`: add
  `countries?: { id: string; name: string; flag: string }[]` when the entity is a DXCC country and
  `validSet.members.size <= 500`. Use `entityLabel` for the name, sorted with
  `localeCompare(…, 'en-GB')`.
- [X] T015 [P] [US1] Failing web tests.
  - `apps/web/src/public/grid.test.tsx` (new): a `Flag` before each row header's label when `flag`
    is present, and none when absent; the hidden cell text is unchanged.
  - `apps/web/src/pages/entrant.test.tsx`: flags in "What you need next".
  - `apps/web/src/pages/rules-reference.test.tsx`, or the rules page test: "Countries that count (N)"
    in a `<details>` closed when N > 20 and open otherwise, with a flag per item.
- [X] T016 [US1] Show the flags.
  - `apps/web/src/public/grid.tsx` (`GridData.entities[].flag?`, and `<Flag>` inside the row's
    `<th>` before the label).
  - `apps/web/src/pages/Entrant.tsx` (next items).
  - The contest rules page component that renders `rulesView`: the countries list
    `<details><summary>Countries that count (N)</summary><ul class="country-list">…`.
  - CSS `.country-list` in `apps/web/src/styles.css`: columns that collapse to one at 320 px.

**Checkpoint**: US1 works on its own.

## Phase 4: User Story 2 — Flags beside entrants' callsigns (P2)

**Goal**: leaderboards, results, the entrant page heading and Hall of Fame site winners show each
entrant's flag, with no extra reads.

**Independent Test**: a leaderboard with G, GM, GW, GI and EI entrants shows the flags of England,
Scotland, Wales, the Union flag and Ireland; the statement count per page is unchanged; a `/MM`
entrant has no flag; certificates have none.

- [X] T017 [US2] Failing migration test `apps/worker/test/migration-0016.test.ts`, then
  `migrations/0016_entry_home_entity.sql`:
  `ALTER TABLE entries ADD COLUMN home_entity TEXT CHECK (home_entity IS NULL OR length(home_entity) BETWEEN 1 AND 12);`
  - Header comment: forward-only; older Workers never read it; rollback is leaving it or restoring
    the deploy's D1 bookmark.
  - `npm run check:migrations`.
- [X] T018 [P] [US2] Failing tests `apps/worker/test/flags/home-entity.test.ts`.
  - An upload's score write sets `home_entity` (G4TST → `G`, GM4TST → `GM`, G4TST/MM → NULL).
  - A rebuild, a correction rescore and a re-run (025) set it too.
  - An unchanged value writes no row (`home_entity IS NOT ?3`).
  - Scores are byte-for-byte unchanged against the existing goldens.
- [X] T019 [US2] `apps/worker/src/scoring/finish.ts` `writeScoresStmts`: append
  `UPDATE entries SET home_entity = ?3 WHERE contest_id = ?1 AND player_id = ?2 AND home_entity IS NOT ?3`.
  - The value comes from `lookup(sc.cc.ref.countryTable, callsign)` (the entity's
    `primaryPrefix`, or null).
  - Pass the registered callsign in from each caller (`finish.ts`, `jobs.ts`, `rebuild.ts`,
    `rerun/run.ts`), taken from the entrant context or entry row they already load. Add no new
    query; if a caller has no callsign, extend its existing query to select `p.callsign`.
  - Update `rerun/run.ts`'s statement count per step (`+ 1`).
- [X] T020 [P] [US2] Failing tests `apps/worker/test/flags/callsign-flags.test.ts`.
  - The board rows, the entrant view (`flag`), results rows, award winners, segment winners, fun
    award winners and Hall of Fame site winners (`flags`, parallel to `callsigns`) carry the right
    codes.
  - GI4TST → `gb`.
  - The `/MM` entrant has no field.
  - The D1 statement count of each view is the same as before this feature (record the counts in
    the test).
- [X] T021 [US2] Add the flags to the views.
  - `apps/worker/src/public/boards.ts`: select `e.home_entity` in the board query and map it
    through `flagForEntity`, only when non-null.
  - `apps/worker/src/public/entrant.ts`: the locate query, `EntrantView.flag`.
  - `apps/worker/src/public/results.ts`: `LEFT JOIN entries en ON en.contest_id = … AND
    en.player_id = …` in the `award_results`, `fun_award_results` and `result_rows` queries already
    made; segment winners reuse the award rows.
  - `apps/worker/src/public/hall-of-fame.ts`: the site-winners query.
- [X] T022 [P] [US2] Failing web tests: `leaderboard.test.tsx`, `results.test.tsx`,
  `results-fun.test.tsx`, `entrant.test.tsx` and `hall-of-fame.test.tsx`.
  - A `.flag` sits beside each callsign that has a flag, after the avatar and before the callsign
    text, and none where the field is absent.
  - The callsign link's accessible name is the callsign alone.
  - `certificate.test.tsx`: no `.flag` on a certificate or its print view.
- [X] T023 [US2] Render `<Flag>` beside callsigns.
  - Files: `apps/web/src/pages/Leaderboard.tsx`, `Results.tsx`, `Entrant.tsx` (heading),
    `HallOfFame.tsx`, and the shared callsign-cell component if there is one.
  - Keep the flag outside the callsign link so the link's name is unchanged.
  - The certificate components are untouched.
- [X] T024 [US2] Backfill command.
  - First, failing tests `scripts/entrants/home-countries.test.ts`: a dry run writes nothing and
    reports set, changed and right counts; `--apply` writes only changes, bumps the contest's public
    version, and audits `entrants.home_countries` with contest, rows and reason; a second run
    changes nothing; `--apply` without `--reason` is refused.
  - Then `apps/worker/src/entrants/home-countries.ts` (shared logic) and
    `entrants home-countries <contest>|--all [--apply] --reason` in
    `scripts/entrants/commands.ts`, plus `scripts/admin/help.ts`, as contracts/cli.md.

**Checkpoint**: US2 works on its own (with T008 and T011).

## Phase 5: User Story 3 — A Country column in My contacts and the upload preview (P3)

**Goal**: entrants see each worked station's country and flag beside their contacts.

**Independent Test**: My contacts and the upload preview's custom-values table show
"Country" with name and flag, and "Not recognised" for an unknown prefix; no sideways scroll at
320 px.

- [X] T025 [P] [US3] Failing tests in `apps/worker/test/flags/contacts.test.ts`.
  - `myContacts` returns `countryColumn: true` and `country: { name, flag }` for a WAE contest.
  - It returns `country: null` for an unrecognised callsign.
  - A grid-square contest has no `countryColumn`.
  - The statement count is unchanged.
- [X] T026 [US3] `apps/worker/src/scoring/contacts.ts` `myContacts`: when the contest counts
  countries, add `country` per row from `lookup(sc.cc.ref.countryTable, workedCall)`, and set
  `countryColumn: true`.
- [X] T027 [P] [US3] Failing web tests.
  - `apps/web/src/pages/my-contacts.test.tsx`: a "Country" column after Callsign, with the flag and
    name, or "Not recognised".
  - `apps/web/src/upload/preview.test.ts`: `CustomNeed.contacts[].country` is set from the country
    table in country contests.
  - `apps/web/src/pages/upload.test.tsx`: a Country column in the custom-values table.
- [X] T028 [US3] Show the Country column.
  - `apps/web/src/pages/MyContacts.tsx` (column when `countryColumn`).
  - `apps/web/src/upload/preview.ts`: add `country` to `CustomNeed.contacts` with `lookup` and
    `flagForEntity`, imported only here so the table stays in the lazy preview chunk.
  - `apps/web/src/pages/Upload.tsx` (column).
  - Check with `npm run build` that the main chunk doesn't contain the flag table.

**Checkpoint**: US3 works on its own.

## Phase 6: User Story 4 — The progress map stays as it is (P4)

- [X] T029 [US4] Test in `apps/web/src/pages/entrant.test.tsx` that the progress map renders no
  `.flag` and its title and summary are unchanged. Make no change to `apps/web/src/public/map.tsx`.

## Phase 7: Polish & cross-cutting

- [X] T030 [P] E2E `tests/e2e/flags.spec.ts`, desktop and phone, as quickstart.md §3.
  - `/flags/gb-eng.png` is a PNG with the cache header.
  - Flags on the leaderboard, results, entrant page, grid, next list and rules list.
  - The map has none; the Country column appears in My contacts and the upload preview.
  - Certificates have none.
  - `checkPage` (axe) on each page; no sideways scroll at 320 px.
  - Every request stays on the site.
  - Use `WA_E2E_PORT=8790` and run the **whole** e2e suite before pushing.
- [X] T031 [P] Import and doctor reporting.
  - The country-file import report prints `Entities without a flag: …`, in the refdata import code
    under `apps/worker/src/refdata/` and `scripts/refdata.ts`.
  - `scripts/doctor.ts` adds the flags line from contracts/cli.md, as a warning.
  - Tests for both, with a fixture file that adds an entity.
- [X] T032 [P] Docs.
  - `docs/FREE_TIER_BUDGET.md` "## 028 country flags": static files without the Worker, the one
    `UPDATE` per score write, no read statements added, and the measured bytes for a 200-row
    leaderboard.
  - `docs/TRACEABILITY.md` rows FR-001 to FR-021 and SC-001 to SC-007.
  - README feature line and a short "Bundled third-party material" note (fonts, flags and their
    licences).
  - The Help page: one sentence saying flags come from the callsign's country in the contest's
    country file.
- [X] T033 Budget checks (done 2026-12-12: main chunk 149.7 KB; the 028-relevant benches pass; the engine-map and real-cty benches fail on main too, unrelated): `npm run build` (main chunk ≤ 150 KB; if over, lazy-load a rarely visited
  page per R10, never raise the budget), and `npm run bench` (score write and My contacts within
  their recorded CPU).
- [X] T034 Screenshots (done: leaderboard and entrant; results screenshots unchanged, the rehearsal has no final contest): retake the README screenshots that now show flags (leaderboard, entrant,
  results) from a local rehearsal. Serve the rehearsal state with the 2027 test clock header and
  the club name "Example Radio Club".
- [ ] T035 Full checks: `npm test`, typecheck, lint, format, `check:*`, build, the whole e2e suite,
  and `npm run rehearse`.
  - The PR carries a `## Rollback` section (migration 0016).
  - Ask the owner before pushing and before merging (merging deploys).
  - After deploying, ask before running `entrants home-countries --all --apply` on the live site.

## Dependencies & execution order

- **Phase 1** (T001–T003): T002 before T003.
- **Phase 2** (T004–T011) blocks every story:
  - T004 → T005 → T006 → T007 → the owner's v0.6.0 tag → T008.
  - T009, T010 and T011 can run beside the kit work; T010 needs T008 for the real path.
- **US1** (T012–T016) needs Phase 2 only.
- **US2** (T017–T024) needs Phase 2. T017 → T018 → T019 → T020 → T021; T022 → T023; T024 after
  T019.
- **US3** (T025–T028) needs Phase 2 only.
- **US4** (T029) any time after T011.
- **Polish** after the stories it covers; T035 last.

## Parallel examples

- **Phase 2**: T009 (cache format), T010 (Vite copy) and T011 (component) together while the kit
  PR awaits the owner.
- **US1**: T012 (Worker tests) and T015 (web tests) together.
- **US2**: T018, T020 and T022 (test files) together after T017.
- **US3**: T025 and T027 together.
- **Polish**: T030, T031 and T032 together.

## Implementation strategy

1. **MVP**: Phases 1 and 2, then US1. Country names get flags: the main visual win, with no
   migration.
2. **Then US2**: callsign flags with the migration and backfill command; the biggest change.
3. **Then US3**: the Country column.
4. **US4** and Polish: the map check, e2e, docs, budgets, screenshots and full checks; one PR for
   the whole feature, with a separate radio-kit PR first.
