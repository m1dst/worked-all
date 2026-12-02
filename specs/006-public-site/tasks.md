---
description: "Task list for 006 Public Site"
---

# Tasks: Public Site

**Input**: Design documents from `specs/006-public-site/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green.

**Paths**:
- Paths are relative to the Worked All repository root.
- Public read models live in `apps/worker/src/public/`, archive storage in
  `apps/worker/src/archive/`, pages in `apps/web/src/pages/`, and the CLI in `scripts/`.

**Never commit**:
- anything under `data/private/` (real archive files from the owner's results pages);
- the real `cty.dat`;
- generated configs.

Archive fixtures for tests are synthetic.

**Story order**: US1 (P1) → US2 (P1) → US3 (P2) → US4 (P2) → US5 (P3).
- US2's activity comes from 005's finish.
- US3 reuses US1's board read model.
- US4 and US5 are independent of US3.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Add the root script `archive` (`tsx scripts/archive.ts`) to `package.json`. Add `scripts/archive/**/*.test.ts` to the `worker` Vitest project in `vitest.config.ts`, and `archive/*.ts` (excluding tests) to `scripts/tsconfig.json`. Confirm `data/private/` stays ignored (`git check-ignore data/private/archive/x.json`). Add no placeholder file there; the folder is documented in `docs/archive.md` (T038)
- [ ] T002 [P] Write the synthetic archive fixtures:
  - `apps/worker/test/fixtures/archive/wac-2015.json`: two tables, 12 rows, invented callsigns in the `G0Z..`/`M0Z..` blocks, one tie.
  - `apps/worker/test/fixtures/archive/wam-2016.json`: one table.
  - `apps/worker/test/fixtures/archive/bad.json`: a duplicate callsign, a place out of order, a missing score, an extra-column count mismatch and an invalid id.

---

## Phase 2: Foundational (blocks every story)

### Migration 0004

- [ ] T003 Write `apps/worker/test/migration-0004.test.ts`. It checks:
  - every table and index in data-model.md exists;
  - `job_state` accepts `snapshot` and keeps earlier rows (re-applied through 0001–0004 as 0003's test does);
  - `archive_rows` cascade with their scheme;
  - `public_cache` has no columns beyond key, version, json and created_at.

  Update the table lists in `migration.test.ts` and `migration-0003.test.ts` where they enumerate tables.
- [ ] T004 Write `migrations/0004_public.sql` per data-model.md (rollback header), seed `job_state` with `snapshot`, and add the new tables to `resetDb` in `apps/worker/test/helpers.ts` (children first) (T003 green)

### Versions and cache

- [ ] T005 [P] Write `apps/worker/test/public/versions.test.ts`. The contest's `scores_version` rises in the same batch as:
  - a finish;
  - a job's final step;
  - a rebuild apply;
  - a deletion step;
  - a withdraw, restore or deletion (004).

  A failed batch doesn't bump it.
- [ ] T006 [P] Write `apps/worker/test/public/cache.test.ts`. `cached(db, key, version, compute)`:
  - returns the stored JSON on a version match without calling `compute`;
  - recomputes and stores on a mismatch;
  - uses the 10 s isolate memo;
  - reads at most 3 rows on a hit (counting DB).
- [ ] T007 Implement `apps/worker/src/public/versions.ts`:
  - `bumpScoresStmt(db, contestId, now)` and `bumpSiteStmt(db, name, now)`;
  - add the bump to 005's `writeScoresStmts` callers (`finish.ts`, `jobs.ts`, `rebuild.ts`), to `rescore-scan.ts` (deletion), and to 004's `withdraw`, `enter` (restore) and `deleteAccount` batches (T005 green).
- [ ] T008 Implement `apps/worker/src/public/cache.ts`: `cached()` with the isolate memo, the stored row and `Cache-Control: public, max-age=30` on responses. A response over the 1 MB cap is served uncached and counted in the request log line (a count, never contents); a test covers it. Add `public_cache` and `rank_snapshots` retention to 003's prune job (`apps/worker/src/refdata/prune.ts`) (T006 green)
- [ ] T009 Make ranking independent of reference data:
  - Test first, in `apps/worker/test/standings.test.ts`: `rankScores(contest, board, rows)` gives the same order as 005's `standings()` for every preset fixture's scores.
  - Then implement `rankScores` in `apps/worker/src/public/boards.ts`, using the engine's `rankBoard` with `{ contest }` only (research R3).

**Checkpoint**: versions, cache and ranking are in place.

---

## Phase 3: User Story 1 - See who's leading (P1) 🎯 MVP

**Goal**: public leaderboards with breakdowns, switcher, search, sort and weekly movement.
**Independent Test**: spec US1; quickstart scenarios 1–2.

### Tests (write first, must fail)

- [ ] T010 [P] [US1] Write `apps/worker/test/public/boards.test.ts`, covering `GET /contests/:id/boards/:board`:
  - ranks 1, 1, 3 for the spec's scores;
  - breakdown columns labelled from the board;
  - club column where the contest has groups;
  - withdrawn and deleted entrants absent;
  - hidden boards and drafts give `NOT_FOUND`;
  - a new score shows on the next request (version bump);
  - a second request reads ≤ 3 rows;
  - SC-002: for the 005 scripted season, rows equal ranking a full rebuild's scores.
- [ ] T011 [P] [US1] Write `apps/worker/test/public/snapshot.test.ts`:
  - the `snapshot` job runs weekly (Monday 00:00 UTC) after 003's due jobs and before `scoring`;
  - it stores rank and total per active entrant per visible board;
  - it keeps 8 weeks and skips final contests;
  - movement is `up`/`down`/`same`/`new` against the latest snapshot;
  - `npm run scoring -- snapshot` works (extends `scripts/scoring/commands.test.ts`).
- [ ] T012 [P] [US1] Write `apps/web/src/pages/leaderboard.test.tsx`:
  - the board switcher is a labelled select;
  - search filters with a polite count, keeping real ranks;
  - column sort with `aria-sort`;
  - movement as text;
  - empty states;
  - callsigns link to entrant pages.

### Implementation

- [ ] T013 [US1] Implement `apps/worker/src/public/boards.ts` (`boardView(db, contest, board, now)` cached by `scores_version`) and register the route in `apps/worker/src/http/routes/public.ts` and `app.ts` (T010 green)
- [ ] T014 [US1] Implement `apps/worker/src/public/snapshot.ts` and the `snapshot` job in `apps/worker/src/refdata/registry.ts` and `jobs.ts` (next run: next Monday 00:00 UTC). Add `snapshot` to `JobName` in `packages/refdata/src/types.ts`, and `scoring snapshot` to `scripts/scoring/commands.ts` (T011 green)
- [ ] T015 [US1] Implement `apps/web/src/pages/Leaderboard.tsx` at `/contests/:id/leaderboards/:board` (T012 green)

**Checkpoint**: MVP: anyone can see who's leading.

---

## Phase 4: User Story 2 - What's on, and the rules (P1)

**Goal**: home, contest tabs, activity.
**Independent Test**: spec US2; quickstart scenario 3.

- [ ] T016 [P] [US2] Write `apps/worker/test/public/home-contest.test.ts`:
  - `GET /home` lists open, closed-taking-uploads and published contests, with top five and activity;
  - `GET /contests/:id` overview;
  - `GET /contests/:id/rules` equals `renderRules` on the stored rules (cached by rules hash);
  - changelog newest first;
  - `GET /contests/:id/activity` ≤ 50 lines, only active, non-deleted entrants, labels only.
- [ ] T017 [P] [US2] Write `apps/worker/test/public/activity.test.ts` (005 finish writes ≤ 10 activity lines per upload for newly held main-board credits, labels from `creditLabel`, capped at 200 per contest; rebuilds and jobs write none; deletion removes the player's lines)
- [ ] T018 [P] [US2] Write `apps/web/src/pages/home-contest.test.tsx`:
  - home: countdown text, top five, signed-in "Upload your log" versus "Register" and "Sign in";
  - contest tabs as links with `aria-current`;
  - the rules view rendering every block kind (paragraph, list, table with caption, example, callout).
- [ ] T019 [US2] Implement activity in `apps/worker/src/scoring/finish.ts` and `apps/worker/src/public/activity.ts`, and the deletion clean-up in `rescore-scan.ts` (T017 green)
- [ ] T020 [US2] Implement `apps/worker/src/public/{home,contest}.ts` and their routes (T016 green)
- [ ] T021 [US2] Implement `apps/web/src/pages/Home.tsx` (replacing 004's contest list), `Contest.tsx` with tab routes, and `apps/web/src/public/rules-view.tsx`. Add header links "Hall of Fame" and "Help" in `apps/web/src/frame/Layout.tsx`. Update 004's tests that assert the old home page's contest list (`apps/web/src/pages/auth.test.tsx` and any others) to the new home (T018 green)

---

## Phase 5: User Story 3 - How am I doing? (P2)

**Goal**: entrant pages with score card, grid, map and own suggestions.
**Independent Test**: spec US3; quickstart scenario 4.

- [ ] T022 [P] [US3] Write `apps/worker/test/public/entrant.test.ts`. `GET /contests/:id/entrants/:call`:
  - score card per board;
  - grid entities × board dims from credits;
  - `listable` true for WAE (EU countries listed) and false for squares (worked only);
  - map points with country centres or grid squares;
  - `NOT_FOUND` for not entered, withdrawn or deleted;
  - the response contains no worked callsign or contact time (scan).

  `GET /contests/:id/me/next` (session): ≤ 20 unworked combinations by popularity.
- [ ] T023 [P] [US3] Write `apps/web/src/pages/entrant.test.tsx`:
  - grid cells have text alternatives;
  - the map SVG has a title and the "N of M worked" text;
  - the visitor view has no "Your contacts";
  - the own view shows "What you need next".
- [ ] T024 [US3] Implement `apps/worker/src/public/entrant.ts` (cached by `scores_version`, compiled contest from 005's cache) and the routes (T022 green)
- [ ] T025 [US3] Implement `apps/web/src/pages/Entrant.tsx`, `apps/web/src/public/grid.tsx` and `apps/web/src/public/map.tsx` (SVG: equirectangular country dots; Maidenhead rectangles) (T023 green). Link each active entry on 004's `/account` page to its entrant page "Your progress in <contest>" (FR-016), with a test added to `apps/web/src/pages/account.test.tsx`

---

## Phase 6: User Story 4 - The club's history (P2)

**Goal**: archived schemes and the Hall of Fame.
**Independent Test**: spec US4; quickstart scenario 5.

- [ ] T026 [P] [US4] Write `packages/refdata/test/unit/archive.test.ts` (`validateArchive`: the fixtures pass or fail with JSON paths for every problem in `bad.json`; limits; ties allowed; extra columns)
- [ ] T027 [P] [US4] Write `scripts/archive/commands.test.ts`:
  - `validate`, `import --reason` (stored exactly; audited), re-import replaces, `list`, `show`;
  - `remove-row --reason`, `delete --reason`;
  - a missing reason exits 2;
  - a bad file exits 1 and changes nothing.
- [ ] T028 [P] [US4] Write `apps/worker/test/public/hall-of-fame.test.ts`:
  - `GET /hall-of-fame` by year, newest first, with archived winners (place 1 of each table, ties included) and site contests "In progress" or "Results pending";
  - `GET /hall-of-fame/:id` rows equal the imported file (SC-006);
  - the cache bumps on import.
- [ ] T029 [P] [US4] Write `apps/web/src/pages/hall-of-fame.test.tsx` (years, winners, the archived page with the "Shown as published at the time; not re-scored" note and the source link)
- [ ] T030 [US4] Implement `packages/refdata/src/archive.ts` (`validateArchive`, exported) (T026 green)
- [ ] T031 [US4] Implement `apps/worker/src/archive/store.ts`, `scripts/archive.ts` and `scripts/archive/commands.ts` (options as `npm run entrants`) (T027 green)
- [ ] T032 [US4] Implement `apps/worker/src/public/hall-of-fame.ts` and its routes (T028 green), then `apps/web/src/pages/{HallOfFame,ArchivedScheme}.tsx` (T029 green)

---

## Phase 7: User Story 5 - Help (P3)

- [ ] T033 [P] [US5] Write `apps/web/src/pages/help.test.tsx`:
  - the table of contents links to each section;
  - each of the seven loggers has an export section;
  - the station rules text matches 005's behaviour (STATION_CALLSIGN, then OPERATOR, else assumed; aliases);
  - FAQ topics are present.
- [ ] T034 [US5] Write `apps/web/src/pages/Help.tsx` at `/help` (T033 green)

---

## Phase 8: Polish & cross-cutting

- [ ] T035 [P] Write `apps/worker/test/privacy-006.test.ts` (SC-005). After the 005 scripted season with a withdrawal and a deletion, fetch every public endpoint for every contest, board and entrant. No response contains a worked callsign, a contact time, a withdrawn or deleted entrant's callsign, or anything from `contacts` columns.
- [ ] T036 [P] Write `tests/e2e/public.spec.ts` and `tests/e2e/hall-of-fame.spec.ts`:
  - home → leaderboard → search → entrant page → Hall of Fame → archived scheme;
  - a withdrawal disappears from the board within a minute (SC-003);
  - every request stays on this site (SC-008);
  - SC-001: from home, any contest's leaderboard is at most two clicks away, and with 4G-like network throttling (about 9 Mbit/s, 170 ms) and 4× CPU on the phone project its table shows within 2 s; the time is recorded in `docs/FREE_TIER_BUDGET.md`.

  Extend `tests/e2e/a11y.spec.ts` with every new route in both themes and both projects, and `tests/e2e/keyboard.spec.ts` with the public journey (SC-007).
- [ ] T037 [P] Add `apps/worker/bench/public.bench-test.ts`:
  - 200 entrants × 3 contests (WAE 2027, Squares, Members 17 boards), cold and warm;
  - endpoints: home, board, entrant, rules and Hall of Fame;
  - budgets: ≤ 8 ms CPU (median), ≤ 45 queries, ≤ 3 rows read on a hit;
  - 10,000 views projected against the daily allowances (SC-004);
  - figures into `docs/FREE_TIER_BUDGET.md`.
- [ ] T038 [P] Docs:
  - `docs/archive.md` for organisers (file format, how to extract a past results page into it, the CLI, privacy and removal on request);
  - `README.md` status;
  - `docs/scoring.md` (leaderboards, movement, activity);
  - `docs/TRACEABILITY.md` 006 rows with their tests.
- [ ] T039 Run the quickstart scenarios against a fresh local database and record the evidence in `specs/006-public-site/checklists/requirements.md`
- [ ] T040 Run the full gate:
  - typecheck, lint, `npm test`, e2e, build (bundle budget), the benches serially and `bench:preview`;
  - the radio-kit tests;
  - `git status` shows no forbidden files.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories.
- **Within Phase 2:** T003 → T004 → (T005 ‖ T006) → T007 ‖ T008; T009 after T004.
- **By story:**
  - **US1:** needs Phase 2.
  - **US2:** needs Phase 2. The home teaser reuses US1's board model (T013).
  - **US3:** needs T013.
  - **US4 and US5:** need Phase 2 only.
- **Polish:** after all stories; T040 last.

```text
Setup ─► Foundational ─► US1 (MVP) ─┬─► US2
                                    └─► US3
                     └─► US4 ‖ US5 ────────► Polish
```

## Parallel examples

- **Phase 2:** T005 ‖ T006 ‖ T009 (test parts).
- **US1:** T010 ‖ T011 ‖ T012, then T013 → T014 ‖ T015.
- **US4:** T026–T029 together, then T030 → T031 → T032.

## Implementation strategy

1. **MVP = US1:** public leaderboards for WAE 2027.
2. **+ US2:** the front door and the rules.
3. **+ US3:** entrant progress.
4. **+ US4:** the Hall of Fame (real archive data follows once the owner's URLs are extracted into
   `data/private/archive/`).
5. **+ US5:** Help.
6. Commit at the end of each phase when the user asks.
