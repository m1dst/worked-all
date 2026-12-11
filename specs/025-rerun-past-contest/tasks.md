# Tasks: Re-run a Finished Contest from Members' Logs

**Input**: Design documents from `specs/025-rerun-past-contest/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/cli.md, quickstart.md

**Tests**: test-first (constitution VIII). Each service's tests are written first and fail before
the code. Synthetic data only in committed tests. The private Scrabble 2026 logs are used only by the
skipped-unless-present acceptance test (T021).

**Synthetic fixture**: `contests/presets/__fixtures__/scrabble-2026/` (G0TST and M0KYB on the members
list, G4AND on the invited list; hand-computed results in its `README.md` and `expected.json`).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story (US1–US4) from spec.md

## Phase 1: Setup

- [X] T001 Use `contests/presets/__fixtures__/scrabble-2026/` as the re-run source as it stands. It
  is already in the source format: `entrants.json` with groups, and `log-<CALL>.adi`.
  - Add `apps/worker/test/fixtures/rerun/expect.json`: each entrant's monthly best, taken from that
    fixture's `expected.json` (`boards.year.<call>.breakdown`), as `{ callsign, period, score }`
    rows with `period` as the period id. For example G0TST is jan 39, feb 22, apr 54, oct 93,
    nov 87, and G4AND is jan 39, feb 90.
  - Add one row as a 1-based position (`"period": 1`), to cover both forms.

  Every call is synthetic (constitution VIII).

## Phase 2: Foundational (blocks every story)

- [X] T002 Migration `migrations/0012_reruns.sql`, following data-model.md:
  - `contest_reruns(contest_id TEXT PRIMARY KEY REFERENCES contests(id), note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 300), first_imported_at INTEGER NOT NULL, last_imported_at INTEGER NOT NULL)`;
  - `rerun_entrants(contest_id TEXT NOT NULL REFERENCES contests(id), player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, created_player INTEGER NOT NULL CHECK (created_player IN (0,1)), import_id TEXT NOT NULL, contacts INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0,1)), imported_at INTEGER NOT NULL, PRIMARY KEY (contest_id, player_id))`.

  Update any file list in `scripts/ops/check-migrations.ts`. Include both tables in backup/restore
  if `node_modules/@sdarc/radio-kit` backup needs a table list from this repo (check
  `scripts/admin/backup.ts`).
- [X] T003 [P] Add `rerun.import` to `AUDIT_ACTIONS` in `apps/worker/src/refdata/audit.ts`, with a
  test in `apps/worker/test/audit.test.ts`.
- [X] T004 Failing tests `apps/worker/test/rerun/checks.test.ts` for the shared record checks (research R1):
  - for an open contest, `checkRecords(records, { window: 'open' })` gives exactly the accepted
    rows, refusal codes and in-batch duplicates that `createScoringStore(...).prepare` gives today,
    on the fixture logs (parity);
  - with `{ window: <contest id> }` on a closed contest, the same records are accepted, where the
    open-window check refuses them all as `OUTSIDE_OPEN_CONTESTS`;
  - records outside the target contest's window are refused as `OUTSIDE_OPEN_CONTESTS` (reused code).
- [X] T005 Factor the per-record checks out of `prepare` in `apps/worker/src/scoring/store.ts`
  (lines ~102-207) into an exported `checkRecords(db, entrant, records, opts)`. It covers shape,
  `normalizeQso`, the +3600 s future limit, `resolveStation` with approved aliases, the window
  (`couldCount` over the open contests, or over one given contest via `windowOf`), `qsoFingerprint`
  and in-batch duplicates. `prepare` calls it with the open window, so behaviour is unchanged. Pass
  T004, and keep `apps/worker/test/imports-005.test.ts` and the custom-values tests green.
- [X] T006 Failing tests `apps/worker/test/entries/enter-for-rerun.test.ts` (research R4):
  - `enterForRerun` is allowed for `closed` and `judging` contests, and refuses `final` (`RESULTS_FINAL`)
    and `draft|published|open` with uploads open (`CONTEST_NOT_CLOSED`);
  - it **runs the eligibility check** against the contest's recorded list versions and refuses an
    ineligible entrant (`NOT_ELIGIBLE`, with the rule sentence);
  - it sets `grp` (list group or the given group), `entered_by 'organiser'`, and the given
    `first_upload_at`;
  - it writes no `entry.enter` audit row (the run's `rerun.import` row covers it).
- [X] T007 Implement `enterForRerun(db, input)` in `apps/worker/src/entries/service.ts`, sharing
  `enter()`'s group, declaration and statement code (no copy), returning statements for the caller's
  batch. Pass T006, and keep `apps/worker/test/entries.test.ts` green.

**Checkpoint**: shared checks and entries are ready.

## Phase 3: User Story 1 — See what a re-run would give, writing nothing (P1) 🎯 MVP

**Goal**: `admin contest rerun … --dry-run` reports entrants, refusals, eligibility, other contests,
writes needed and scores, and compares with published results, writing nothing.

**Independent Test**: dry run the synthetic source against a local database; every table digest is
unchanged; the report's scores equal `expect.json`.

### Tests for User Story 1

- [X] T008 [P] [US1] Failing tests `apps/worker/test/rerun/source.test.ts`:
  - `readSource({ entrants, logs })` upper-cases callsigns;
  - it refuses duplicate entrants and malformed `entrants.json` (`SOURCE_INVALID`);
  - it maps `log-<CALL>.adi` and `log-<CALL>-<n>.adi` to entrants;
  - it reports logs with no entrant and entrants with no log (`UNMATCHED_FILES`);
  - it returns each file's SHA-256.
- [X] T009 [P] [US1] Failing tests `apps/worker/test/rerun/plan.test.ts`, each refusing with
  nothing written:
  - a `final` contest → `RESULTS_FINAL`;
  - an ineligible entrant → `NOT_ELIGIBLE`;
  - an entrant with an entry holding contacts not recorded in `rerun_entrants` → `OWN_ENTRY`;
  - a deleted account without `restore` → `ACCOUNT_DELETED`;
  - another non-final contest whose window overlaps the contacts, not listed in `alsoCountsFor`
    → `OTHER_CONTESTS`.

  Each problem is listed in the report, and an existing account is reported as `existing`, not
  `new`.
- [X] T010 [P] [US1] Failing tests `apps/worker/test/rerun/dry-run.test.ts`:
  - `dryRun` on the fixture writes nothing (digest every table before and after);
  - its per-entrant, per-period scores equal `expect.json`;
  - its estimated rows written are within 10% of 2.9 rows per contact;
  - with `rules` (no stored contest) it uses the current list versions (research R3).
- [X] T011 [P] [US1] Failing tests `apps/worker/test/rerun/compare.test.ts` (research R11):
  - `period` is accepted as a period id or a 1-based position;
  - `board` defaults to the first board;
  - it counts matches and lists differences with both scores;
  - rows the site scores but the file lacks are "not in the published results".

### Implementation for User Story 1

- [X] T012 [P] [US1] `apps/worker/src/rerun/source.ts`, `readSource` (pure, no `fs`), to pass T008.
  It parses each log with radio-kit `parseAdif` + `recordToQsoInput(r, { extended: true })`, the same
  calls as `apps/web/src/upload/preview.ts`, and returns `{ entrants: [{ callsign, group?, declarations?, records: QsoInput[] }], files: { name: sha256 }, unmatched }`.
- [X] T013 [US1] `apps/worker/src/rerun/plan.ts`, `planRerun(db, refStore, input)`, to pass T009.
  It loads the contest (or compiles `rules` for a contest not yet stored), runs `checkRecords` with
  the target window per entrant, checks eligibility as `enterForRerun` does, and finds existing
  players, own entries, deleted accounts and overlapping non-final contests (via `windowOf` on each).
  It returns the plan and every blocking problem.
- [X] T014 [US1] `apps/worker/src/rerun/compare.ts`, `compareWithPublished(results, expect)`, to
  pass T011.
- [X] T015 [US1] `apps/worker/src/rerun/run.ts`, `dryRun(db, refStore, input)`, to pass T010. It
  scores with `rebuildContest`'s pipeline over the stored contacts plus the planned ones in memory
  (no writes). The rows estimate is `contacts × 2.9`, plus rebuild rows. It returns the report shape
  in contracts/cli.md.
- [X] T016 [US1] Failing tests `scripts/admin/rerun.test.ts` (the admin command tests' workerd
  project, in-memory files) for the dry run:
  - `contest rerun <id> --from <dir> --dry-run` prints the contracts/cli.md report;
  - exit codes: 0 with no problem, 1 with a blocking problem, 3 when `--expect` differs (2 stays
    the front door's usage code; a budget stop is 4);
  - `--json` gives the same fields;
  - `--rules <file>` works with no stored contest;
  - no `--reason` is needed, and the live confirmation is not asked.
- [X] T017 [US1] The command `scripts/admin/rerun.ts`:
  - reads `--from` (`entrants.json`, `log-*.adi`) with `fs`, calls `readSource`, then `dryRun`;
  - formats the report, and maps refusals to exit codes.

  Register `contest rerun` in `scripts/admin/help.ts` with `writes: true` (a dry run is exempted
  from the confirmation in `scripts/admin/dispatch.ts`). Pass T016.

**Checkpoint**: an organiser can see the whole re-run, and its match with the published results,
safely.

## Phase 4: User Story 2 — Import the logs into a finished contest (P1)

**Goal**: a real run stores entrants, entries and contacts as an upload would, under the daily
budget, resumes after a stop, is idempotent, and ends with a rebuild.

**Independent Test**: import the synthetic source into a local `judging` contest; the leaderboards
equal the dry run; a second run changes nothing; an upload to the contest is refused.

### Tests for User Story 2

- [X] T018 [P] [US2] Failing tests `apps/worker/test/rerun/import.test.ts`:
  - **What it writes:** after `runImport` the `scores` equal the dry run's for every entrant and
    period (SC-002). New entrants have a `players` row (`status 'active'`) and **no `credentials`
    row**. Existing accounts are reused, with no second `players` row.
  - **Contacts:** stored with `created_at = qso_at` (research R2), and `first_import_id` = the
    entrant's `imports` row (`mode 'merge'`, `status 'completed'`, `source 'Organiser re-run: <id>'`).
    `entries.first_upload_at` = the earliest contact.
  - **Records and audit:** `rerun_entrants` has `complete = 1` for each entrant, and
    `contest_reruns` has the note. One `audit_log` row is written, `rerun.import`, with the reason,
    file hashes and counts.
  - **What it leaves alone:** no `activity` rows (FR-016), and no change to any other contest's
    scores.
  - **A second run:** writes no contact, entry, player or `imports` row, and reports "0 to store"
    (SC-003).
  - **Refusals:** a blocking problem from T009 → nothing written.
- [X] T019 [P] [US2] Failing tests `apps/worker/test/rerun/budget.test.ts` (research R6):
  - with a test budget smaller than the import, `runImport` stops before the chunk that would cross
    it, records `rows_written` in `usage_daily`, and returns `stoppedForBudget` with the rows written
    and the reset time;
  - the same call on the next test day finishes and rebuilds;
  - the final rows are identical to an uninterrupted import (table digests).
- [X] T020 [P] [US2] Failing test (in `apps/worker/test/rerun/import.test.ts`, through the upload
  batch's own `prepare`): after an import, a normal `POST /imports` by an imported member to the contest is refused per record as
  `OUTSIDE_OPEN_CONTESTS` (SC-006).

### Implementation for User Story 2

- [X] T021 [P] [US2] The private-data acceptance test `scripts/admin/rerun.real-data.node.test.ts`,
  skipped unless `data/private/scrabble-2026/entrants.json` and `.cache/cty.dat` exist:
  - the dry run of `contests/presets/scrabble-2026.json` with `--expect league.json` gives 147 of
    147 (SC-001);
  - 21 entrants, all eligible.

  It never prints callsigns or scores to committed files.
- [X] T022 [US2] `apps/worker/src/rerun/store.ts`, to pass T018 and T019:
  - `createPlayerStmt` (no credential), `importsRowStmt`, `rerunEntrantStmt`, `rerunNoteStmt`;
  - `storeChunk(db, entrant, rows, now)` uses `upsertContactsStmt` with `created_at = qso_at`, in
    chunks of 125, and records writes with `recordWritesStmt`;
  - `budgetLeft(db, now, limit = UPLOAD_ROWS_PER_DAY)` uses `rowsWrittenToday`.
- [X] T023 [US2] `runImport(db, refStore, input)` in `apps/worker/src/rerun/run.ts`, to pass T018–T020:
  1. `planRerun` (refuse on any problem);
  2. players and `enterForRerun` entries plus `imports` rows in one batch per entrant;
  3. contact chunks under the budget, updating `rerun_entrants.contacts`/`complete` and `imports`
     counts;
  4. when every entrant is complete: `rebuildContest`, then each entrant's credits and scores
     written under the same budget (entrant by entrant; a stop resumes, since the diff against
     what is stored is then empty for entrants already written), `contest_reruns`, and the
     `rerun.import` audit row.

  Finding from T021 (2026-12-11): the dry run over the real logs estimates about 283,000 rows,
  because the rebuild writes the winning credits too (about two per contact: the year board and
  the month's). One `applyRebuild` at the end would pass D1's 100,000-a-day limit, so the rebuild
  is budgeted like the contacts. T034 measures the real figures.

  A budget stop also writes the audit row (`stoppedForBudget: true`). `--restore` uses
  `issueRecovery`'s restore path without issuing a code (research R5).
- [X] T024 [US2] The real run in `scripts/admin/rerun.ts`:
  - requires `--reason` (`reasonOf`, 300 characters) for runs that write;
  - `--note`, `--restore`, `--also-counts-for`;
  - the live confirmation from `scripts/admin.ts` for `--env remote` unless `--yes`;
  - exit code 4 and the "run the same command after 00:00 UTC" line on a budget stop.

  Tests in `scripts/admin/rerun.test.ts`: the live prompt is asked (stubbed) for remote
  without `--yes`, and a run without `--reason` is refused.

**Checkpoint**: Scrabble 2026's logs can be imported locally (quickstart §2 steps 1–4).

## Phase 5: User Story 3 — Publish the results like any other contest (P2)

**Goal**: an imported contest finalises with the existing results commands and shows the re-run
note publicly.

**Independent Test**: after a local import, `results finalise`; the results, winners and a
certificate show; the note appears on Overview and Results.

- [X] T025 [P] [US3] Failing test `apps/worker/test/rerun/public.test.ts`:
  - `contestView` includes `rerun: { note }` for a re-run contest and omits it otherwise;
  - `results finalise` on an imported contest works unchanged, and certificates verify (FR-017).
- [X] T026 [US3] `apps/worker/src/public/contest.ts`: read `contest_reruns` in `contestView` and add
  `rerun?: { note: string }` to `ContestView`. Pass T025.
- [X] T027 [P] [US3] Failing test `apps/web/src/pages/contest-rerun.test.tsx`: the note shows on the
  Overview and Results tabs as a plain paragraph after the heading, read once by screen readers, and
  not on other contests.
- [X] T028 [US3] `apps/web/src/pages/Contest.tsx`: add `rerun?: { note: string }` to `Overview` and
  render the note on Overview and Results, in the house style. Pass T027.

## Phase 6: User Story 4 — A member takes over their imported record (P3)

**Goal**: an imported record can't be signed in to until the member redeems an organiser recovery
code; then it is theirs.

**Independent Test**: on a local import, sign-in to an imported callsign fails; `recovery issue`
then `/recover` gives a key shown once; the member sees their contacts and can delete the account.

- [X] T029 [P] [US4] Failing tests `apps/worker/test/rerun/claim.test.ts`:
  - sign-in to an unclaimed imported record fails like a wrong key (SC-004);
  - `issueRecovery` + `POST /auth/recover` issues a new access key (`created_by 'recovery'`);
  - the member's `/me` shows the entry, and their upload history shows the `Organiser re-run`
    import;
  - account deletion of a claimed imported record withdraws non-final entries as usual.
- [X] T030 [US4] Make T029 pass with the smallest change. Outcome: no change was needed; recovery,
  `/me`, `/me/imports`, the export and deletion already serve imported records. Expected: none in recovery. If `/me`
  imports or the data export omit organiser-created `imports` rows, include them in
  `apps/worker/src/entrants/export.ts` and the `/me/imports` query.

## Phase 7: End-to-end, documentation and checks

- [X] T031 [P] `tests/e2e/rerun.spec.ts` (synthetic fixture, the e2e server). It covers the
  quickstart as one journey:
  1. register the fixture contest `--status open`, then `results advance` to judging;
  2. `contest rerun --dry-run`, then a real run;
  3. leaderboards, the note, `results finalise`, results and a certificate;
  4. `recovery issue` and `/recover` for G0TST.

  Add the contest page with the note to the 019 accessibility checklist views
  (`tests/acceptance/views.ts`). Outcome: the views are keyed by route and the contest overview is
  already swept; the journey runs axe on the overview with the note showing, and on the leaderboard.
- [X] T032 [P] `docs/OPERATIONS.md`: add a section "Re-running a past contest from members' logs",
  following quickstart.md: the folder layout, the order of steps (lists, dry run before registering,
  register open, advance, import over two days, finalise), removal on request by disqualification or
  correction, and claiming by recovery.
- [X] T033 [P] `docs/FREE_TIER_BUDGET.md`: the import's writes (2.9 rows per contact; Scrabble 2026
  about 119,000 rows, over two days under `UPLOAD_ROWS_PER_DAY`), and the dry run's and rebuild's
  measured costs from T034.
- [X] T034 Run quickstart §2 locally with the private data (the owner's computer). Record in
  `specs/025-rerun-past-contest/research.md` (counts only, no callsigns):
  - the dry run's result (147 of 147);
  - the two runs' rows written and times;
  - the rebuild's rows.

  Do not run against the live site (that needs the owner's go-ahead at each step).
- [X] T035 [P] `docs/TRACEABILITY.md`: map 025's FR-001–FR-022 and SC-001–SC-006 to their tests.
  README status: add spec 025 to the "Built so far" sentence.
- [ ] T036 Full checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run build`, `npm run test:e2e`, `npm run check:migrations`, `npm run check:portability`.

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T007)** → user stories.
- **US1 (T008–T017)** needs T004–T007. It is the MVP: it proves 147 of 147 with nothing written.
- **US2 (T018–T024)** needs US1's `planRerun` and `dryRun` (the import refuses on the same plan and
  must equal the dry run).
- **US3 (T025–T028)** needs US2 for the note (`contest_reruns`) and an imported contest.
- **US4 (T029–T030)** needs US2's imported records.
- **Phase 7** needs everything. T034 needs US2, and T033 needs T034.

### Parallel opportunities

- T003 runs alongside T004–T007.
- In US1, tests T008–T011 can be written together; T012 runs alongside T013/T014 once T008 is written.
- In US2, tests T018–T020 together; T021 at any time after T015.
- US3 (T025–T028) and US4 (T029–T030) can proceed in parallel once US2 is done.
- T031, T032, T033 and T035 in parallel.

### Parallel example: User Story 1

```text
Write together: T008 source.test.ts, T009 plan.test.ts, T010 dry-run.test.ts, T011 compare.test.ts
Then: T012 source.ts ∥ T014 compare.ts; then T013 plan.ts → T015 run.ts (dryRun) → T016/T017 command
```

## Implementation Strategy

1. **MVP (US1):**
   - complete T001–T017;
   - stop and run the dry run against the private data (T021's check, or quickstart §2 step 1);
   - confirm 147 of 147 before any import code exists.
2. **The import (US2):** run the local rehearsal with the two-day budget stop (quickstart §2
   steps 2–4).
3. **US3 then US4:** the public note and finalising, then claiming records.
4. **Phase 7:** the e2e journey, docs, the recorded rehearsal (T034) and all checks.
5. **The live run is not a task:** it follows quickstart §3 only with the owner's explicit
   go-ahead for each write: backup, register, advance, the two import runs, and finalise.
