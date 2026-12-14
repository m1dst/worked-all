# Tasks: Organiser Activity Dashboard

**Input**: Design documents from `specs/030-organiser-dashboard/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and fail before the
code. Tests use synthetic callsigns (G4TST, M0TST, G4ACA, G4ACB, G4ACC, M0ACQ) and the existing
contest fixtures.

**Order**:

1. Nothing can be shown until uploads are summarised, so the foundation is the migration, the fold
   on every upload path, and the backfill.
2. Then the three P1 stories (US1 overview, US2 schemes, US3 members).
3. Then the P2 stories (US4 Free plan, US5 Nearly there).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US5)

## Phase 1: Setup

- [X] T001 ADR `docs/decisions/0031-organiser-activity.md`, linking research R1–R14:
  - summaries kept as uploads finish, never read from `contacts` or by scanning `imports` (R1–R4);
  - statuses and the quiet-days setting (R5, R6);
  - Nearly there limited to complete-set bonuses and bingo full cards, because the engine has no
    award levels (R10);
  - a POST for the audited CSV (R11);
  - the local-Node backfill (R13).

## Phase 2: Foundational (blocks every story)

- [X] T002 Migration test `apps/worker/test/activity/migration-0018.test.ts` (fails first):
  - `activity_weeks`, `member_activity` and `import_scheme_counts` exist with the data-model.md
    columns;
  - `activity_weeks.week` rejects `length <> 8`;
  - every count rejects negatives;
  - deleting a player cascades their `member_activity` row;
  - deleting an import cascades its staging rows.
- [X] T003 Migration `migrations/0018_activity.sql`, forward-only, with the rollback note in its
  header (029's 0017 is the model). Then update the existing migration-aware tests:
  - `apps/worker/test/migration.test.ts`: the expected table list;
  - `migration-000{2,3,4,5}.test.ts`: drop order, if they drop every table;
  - `tests/acceptance` if it lists tables.

  Run `npm run check:migrations`. *Done; account deletion (004) also deletes the member's
  `member_activity` row, because the players row is kept and no cascade fires.*
- [X] T004 [P] Fold tests `apps/worker/test/activity/fold.test.ts` (fail first), through the real
  upload route with `client()` and `registerAs`:
  - a merge upload in 2 batches touching 3 schemes adds 1 upload and the right accepted count to
    each scheme's week, and 1 upload to the `'*'` row;
  - nothing is counted before the last batch (still receiving);
  - a repeated batch counts nothing twice;
  - a second upload by the same member in the same week adds an upload but no uploader; in the
    next week it adds both;
  - a replace upload records `removed` per replaced scheme, from `contact_exclusions.import_id`,
    and never negative accepted;
  - a hand-entered contact adds to `hand`, not `uploads`;
  - `member_activity` has the right `last_upload_at`, `uploads`, `last_source` and `hand`;
  - the staging rows are gone after the fold;
  - the fold's writes are recorded in `usage_daily`.
- [X] T005 Fold `apps/worker/src/activity/fold.ts`:
  - `stageStmt(db, importId, contestId, accepted)`;
  - `foldStmts(db, importId, playerId, now)`, following data-model.md "The fold", in one batch.

  Call `stageStmt` from `scoring/store.ts` `applyStatements` for each scheme with `mine.length > 0`.
  Run the fold when `handleImportBatch` returns `completedNow`, in `http/routes/imports.ts` and
  `http/routes/contacts.ts` (hand entry). Record the fold's rows written.
- [X] T006 [P] Re-runs: an organiser re-run import (`rerun/run.ts`) must leave `activity_weeks`,
  `member_activity` and `import_scheme_counts` untouched. *Revised while implementing: a re-run is
  the organiser loading a finished season, not members uploading, and spec 025 FR-016 already keeps
  it out of the activity feed. Asserted in `apps/worker/test/rerun/import.test.ts`; research R3,
  data-model and ADR-0031 updated.*
- [X] T007 [P] "Improved" test, then code: when an upload's first finish of a scheme has
  `newCredits > 0`, `activity_weeks.improved` goes up once per member per scheme per week
  (research R10a). Put it in `scoring/finish.ts`, beside the `activityStmts` branch. Test in
  `apps/worker/test/activity/improved.test.ts`.
- [X] T008 [P] Prune: `refdata/prune.ts` deletes `import_scheme_counts` rows whose import is not
  completed and older than 2 days. Extend the prune job's existing test.
- [X] T009 [P] Settings: add `activity.quietDays` (7–365, default 30) to `apps/worker/src/settings.ts`
  (or `activity/settings.ts` if the settings type is kept to site-wide fields), with a read helper
  and its test.
- [X] T010 Backfill tests `scripts/activity/commands.test.ts` (fail first; contracts/cli.md):
  - a dry run prints the counts and writes nothing;
  - with `--reason`, it rebuilds both tables to match what the live fold would have written for
    the same uploads (re-sent contacts aside, which the output notes);
  - it is idempotent;
  - it stops at the write guard with exit 4;
  - it audits `activity.backfill`;
  - it refuses without a target.
- [X] T011 Backfill `scripts/activity/commands.ts`, plus wiring in `scripts/admin/dispatch.ts`,
  `commands.ts` and `help.ts` (group `activity`, command `backfill`, writes only with `--reason`).

**Checkpoint**: every upload path keeps the summaries, and the history can be rebuilt.

## Phase 3: User Story 1 - How's the season going? (P1) 🎯 MVP

**Goal**: an organiser opens Activity and sees the headline figures and the weekly chart.

**Independent test**: on seeded uploads, every headline figure equals a direct SQL query
(SC-002), and a non-organiser gets 404 (SC-004).

- [X] T012 [P] [US1] Worker tests `apps/worker/test/activity/overview.test.ts` (fail first):
  - **Season:** open schemes; with none open, the most recent season, labelled `recent` with
    `endedAt`.
  - **Headline figures:**
    - `takingPart`, `uploaded7`, `uploaded30`, `enteredNeverUploaded` and `newMembersThisMonth`,
      each equal to SQL over `entries`, `players` and `imports`;
    - `thisWeek` is the current ISO week so far; `lastWeek` is the previous full week, from the
      `'*'` rows.
  - **Weeks:** only the season's weeks.
  - **Access:** 404 signed out and for a non-organiser; `no-store`.
  - **Cost:** one batch, and fewer than 5,000 rows read for 300 seeded members (`countingDb`).
- [X] T013 [US1] `apps/worker/src/activity/overview.ts` (season, headline, weeks).
  `apps/worker/src/http/routes/organiser-activity.ts` registers `GET /organiser/activity`
  behind `requireOrganiser`, from `registerOrganiserRoutes`.
- [X] T014 [P] [US1] Web tests `apps/web/src/activity/overview.test.tsx` (fail first):
  - each figure has its sentence;
  - week-on-week is in words with an arrow ("Up 12 on last week (40 → 52)"), and also "Down …"
    and "The same as last week";
  - the recent-season label;
  - the bar chart has a summary sentence and a "Show as a table" table equal to the data;
  - the Organiser overview links to Activity.
- [X] T015 [US1] `apps/web/src/activity/Overview.tsx`, `charts.tsx` (Bars, with its table version),
  `activity.css`, a lazy route `/organiser/activity` in `App.tsx`, and the link in
  `pages/Organiser.tsx`. Use existing tokens only, and add a contrast test if a new pair appears.

## Phase 4: User Story 2 - Which schemes are popular? (P1)

**Goal**: each open scheme as a sortable row with a trend, and a page per scheme.

- [X] T016 [P] [US2] Worker tests, extending `overview.test.ts` and adding
  `apps/worker/test/activity/scheme.test.ts` (fail first):
  - **Scheme rows:** `entrants`, `uploaded`, `neverUploaded`, `uploads30`, `accepted30` and
    `trend` (weekly uploads from the scheme's first week only), each against SQL;
  - **Counting:** one upload into three schemes counts once in each and once overall;
  - **The scheme page:** weeks with `uploaders`, `accepted`, `removed`, `hand` and `improved`;
    404 for an unknown or draft scheme.
- [X] T017 [US2] Scheme rows in `overview.ts`, `apps/worker/src/activity/scheme.ts`, and the route
  `GET /organiser/activity/schemes/:id`.
- [X] T018 [P] [US2] Web tests `apps/web/src/activity/scheme.test.tsx` (fail first):
  - sorting each column with `aria-sort`, so "uploads in the last 30 days" puts the busiest first;
  - the sparkline is `aria-hidden`, with its numbers in text;
  - the scheme page's grouped chart has a table version.
- [X] T019 [US2] The schemes table in `Overview.tsx`; `Scheme.tsx` with its route
  `/organiser/activity/schemes/:id`; and Sparkline and Grouped bars in `charts.tsx`.

## Phase 5: User Story 3 - Who's active, who's gone quiet? (P1)

**Goal**: the member list with statuses, filters, the quiet-days setting and an audited CSV.

- [X] T020 [P] [US3] Worker tests `apps/worker/test/activity/members.test.ts` (fail first):
  - **Statuses:**
    - Active, Gone quiet (by `quietDays`, per still-open scheme) and Entered never uploaded (with
      `enteredAt`);
    - Not registered: open `members` list periods that are neither a registered callsign nor an
      approved alias, shown with the callsign only;
    - a member entered automatically by an upload is Active.
  - **Who appears:** aliases appear under the registered callsign; suspended and deleted members
    are left out.
  - **Changing quiet days:**
    - `POST /organiser/activity/settings` checks the range (`VALIDATION_FAILED`), and needs the
      same origin and a reason;
    - it audits `settings.activity_quiet_days`;
    - it changes the statuses on the next read.
  - **Download:** `POST /organiser/activity/members.csv` returns `text/csv` with the filter applied,
    quoted cells, `'` before a leading `= + - @`, and the audit row `organiser.activity_download`.
  - **Access and cost:** 404 for non-organisers on all three; one batch; fewer than 5,000 rows for
    300 members.
- [X] T021 [US3] `apps/worker/src/activity/members.ts` (statuses and CSV) and the settings write.
  Routes: `GET /organiser/activity/members`, `POST …/members.csv` and `POST …/settings`, through the
  organiser guard (`organisers/guard.ts`: same origin, rate limit, write allowance and reason). Add
  `npm run admin -- settings quiet-days` with its test in the settings group.
- [X] T022 [P] [US3] Web tests `apps/web/src/activity/members.test.tsx` (fail first):
  - **Filters:** by status and by scheme, with the polite live region count;
  - **Sorting:** by last upload;
  - **Statuses:** shown in words;
  - **Quiet-days form:** the number and a reason, which saves and refreshes;
  - **Download:** posts the filter and saves the file; the "recorded in the audit log" note is
    shown.
- [X] T023 [US3] `apps/web/src/activity/Members.tsx` and its route `/organiser/activity/members`.

## Phase 6: User Story 4 - Are we within the Free plan? (P2)

- [X] T024 [P] [US4] Worker test, extending `overview.test.ts` (fails first): `usage.today` gives
  `rowsWritten`, `stopAt` = `UPLOAD_ROWS_PER_DAY` and `resetsAt` = the next 00:00 UTC, from the same
  ledger `uploadsOpen` reads. `days` covers the last 30, with `paused` when a day reached the stop
  point.
- [X] T025 [US4] Usage in `overview.ts`.
- [X] T026 [P] [US4] Web test, extending `overview.test.tsx` (fails first): "Today: 18,400 of
  70,000 rows (26%) before uploads pause. Resets at 00:00 UTC."; paused days are marked in words
  and by pattern; the chart has a table version.
- [X] T027 [US4] The Free plan card in `Overview.tsx`, and the usage chart in `charts.tsx`.

## Phase 7: User Story 5 - Who's nearly there? (P2)

- [X] T028 [P] [US5] Worker tests `apps/worker/test/activity/nearly.test.ts` (fail first):
  - **Complete sets:** a `completeSet` scheme with members 1, 2 and 3 short lists the first two,
    closest first, each with the missing entity labels and flags, read from their own credits;
  - **Bingo:** a bingo scheme lists members within 2 of a full card;
  - **Nothing to show:** a scheme with neither gives `kind: 'none'`;
  - **Limits:** at most 20 items; reads only `scores` and those members' credits (`countingDb`);
  - **No re-scoring:** no engine reduce is called.
- [X] T029 [US5] Nearly there in `apps/worker/src/activity/scheme.ts`, with its route `GET
  /organiser/activity/schemes/:id/nearly`. `NEARLY_THERE = 2` is a named constant.
- [X] T030 [P] [US5] Web test, extending `scheme.test.tsx` (fails first): the list reads "G4ACA
  needs 1 more for All counties: Rutland"; it shows both "nothing to show" messages.
- [X] T031 [US5] The Nearly there section in `Scheme.tsx`.

## Phase 8: Polish & cross-cutting

- [X] T032 [P] e2e `tests/e2e/activity.spec.ts`, on desktop and on a 360 px phone:
  - an organiser and two uploading members; the overview's figures; the schemes table sorted;
  - the members filtered by Gone quiet after moving the clock 31 days;
  - changing quiet days; Download (the CSV's rows);
  - the scheme page with Nearly there;
  - axe on each page, and reflow on the phone;
  - 404 for a non-organiser.

  The e2e database is shared between specs, so put any contest the spec opens back to `judging`
  in `afterAll`, and reopen it at the start, as `wrapped.spec.ts` does.
- [X] T033 [P] Rehearsal: a step in `tests/rehearsal/season.spec.ts` (and `report.ts` STEPS) that
  opens Activity as an organiser after the uploads. Each headline figure must equal a direct SQL
  query of the rehearsal database (SC-002). Update `docs/LAUNCH.md`'s step count.
- [X] T034 [P] Docs:
  - `docs/FREE_TIER_BUDGET.md` "## 030 organiser dashboard": R14, with the rows read per page as
    measured in T012, T016 and T020, the fold's writes per upload, and a history line;
  - `docs/TRACEABILITY.md` 030 table (FR-001–FR-011, SC-001–SC-004 → tests);
  - a README feature line;
  - the Help page, if it has an organisers' section; otherwise the organiser docs.
- [X] T035 Full checks:
  - `npm test`, typecheck, lint, format and `check:*`;
  - build, with the main chunk ≤ 150 KB;
  - `npm run rehearse`;
  - the whole e2e suite (`WA_E2E_PORT=8790 npm run test:e2e`).

  Then STOP: ask the owner before pushing, opening the PR and merging. It touches `migrations/`
  and `scripts/`, so it needs a `## Rollback` section.
- [X] T036 STOP: running `activity backfill` on the live site is a live database write. Ask the
  owner first, with the dry run's output. (2026-12-14: the dry run found 0 uploads to fold, so nothing was
  written.)

## Dependencies

- **Setup (T001)** comes first.
- **Foundational (T002–T011)** blocks every story:
  - T002 → T003 → T004/T005;
  - T006, T007 and T008 come after T005;
  - T010 → T011.
- **US1 (T012–T015)** is the MVP. US2, US3 and US4 each need only the Foundational phase and the
  route file from T013. US5 needs T017's scheme route.
- **Polish (T032–T036)** comes last.

## Parallel examples

- After T005: T006, T007, T008 and T009 together (different files).
- Within each story: the worker test and the web test ([P]) together, then the two implementations.
- After T013: US2, US3 and US4 can go side by side if their `overview.ts` edits are made in order.

## Implementation strategy

1. **MVP:** Setup, Foundational and US1. An organiser can see how the season is going, and the
   numbers are right from the first upload after deploy, plus the backfilled history.
2. **Then:** US2 and US3, the two other questions the committee asked.
3. **Then:** US4 and US5.
4. **Last:** Polish. Stop at T035 and T036 for the owner.
