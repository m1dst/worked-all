---
description: "Task list for 015 Season Watch"
---

# Tasks: Season Watch

**Input**: Design documents from `specs/015-season-watch/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). Each test task comes before its implementation, and must
fail first.

**Never**:
- touch a real Cloudflare account or GitHub repository, push, tag or deploy (013 FR-010). GitHub
  is only ever the fake tracker in tests;
- put a callsign, email, URL or `data/private` path in any notice or summary;
- write to the site from the watch: always through `readOnlyDb`;
- format files that weren't Prettier-clean at HEAD (`vitest.config.ts` is not; edit its lines in
  place).

**Story order**: Setup → Foundational (migration, action codes) → US2 silent failures → US1
notices → US3 weekly summary → US4 print-only and switch → Polish. US2 comes before US1, because
the notice reports US2's new actions. US1 can be demonstrated with the existing actions alone.

**Path note**: the plan's `apps/worker/test/refdata/` folder doesn't exist. Worker tests live flat
in `apps/worker/test/`, so this list uses `apps/worker/test/watch-health.test.ts` and
`migration-0008.test.ts`.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Baseline before any change: `npx vitest run --project worker apps/worker/test/jobs.test.ts scripts/admin/status.test.ts` and `npm run check:workflows`. Record the results in `specs/015-season-watch/checklists/requirements.md` (Notes).
- [ ] T002 Make the new folders testable and runnable:
  - in `vitest.config.ts`, add `'scripts/watch/**/*.node.test.ts'` to `admin-node`'s include, editing in place;
  - add `"watch": "tsx scripts/watch.ts"` to `package.json`;
  - add `"watch.ts"` and `"watch/*.ts"` to `scripts/tsconfig.json`'s include, and `"watch/*.test.ts"` to its exclude, following the pattern for `acceptance`.

---

## Phase 2: Foundational (schema and action codes)

- [ ] T003 [P] Write `apps/worker/test/migration-0008.test.ts` first, modelled on `migration-0007.test.ts`:
  - after all migrations, `scheduler_heartbeat` exists with `CHECK (id = 1)`, so a second row is refused;
  - `job_state.failures` exists with default 0, and existing rows read 0.
- [ ] T004 Create `migrations/0008_watch.sql` (data-model). Add its rollback note where `npm run check:rollback-note` expects it: drop `scheduler_heartbeat`; `job_state.failures` may stay, since older code never reads it. Run `npm run check:migrations` and `npm run check:rollback-note`.
- [ ] T005 Write the tests in `scripts/admin/status.test.ts` first (extending the file). `statusReport().actions` gives `{ code, text, command }` for every existing condition, with the codes, texts and commands of [contracts/status-actions.md](contracts/status-actions.md), and with ` --env remote` only for remote. `needsAction` equals the texts, and the existing text assertions are unchanged. Codes match `^[a-z0-9:-]+$` plus contest ids and country markers, and carry no counts: two alias requests and three give the same code.
- [ ] T006 Implement action codes and commands in `scripts/admin/status.ts`:
  - add a `StatusAction` type and `actions` to `StatusReport`;
  - build `needsAction` from the actions;
  - keep `statusText()`'s lines identical.

**Checkpoint**: `npx vitest run --project worker scripts/admin/status.test.ts` and `launch-check`'s tests (`npx vitest run --project admin-node scripts/ops/launch-check.node.test.ts`) pass.

---

## Phase 3: User Story 2 — Silent failures become visible (P1)

**Goal**: The site records its heartbeat and consecutive failures, and status reports stopped and
failing jobs.
**Independent test**: quickstart §1.

- [ ] T007 [P] [US2] Write `apps/worker/test/watch-health.test.ts` first, driving `runRefdataJobs` with injected `jobs` and times.
  - **The heartbeat:**
    - the first run writes it;
    - a run 5 minutes later doesn't change it (`meta.changes === 0`);
    - a run 15 minutes after the first does.
  - **The failure count:**
    - a handler that throws raises `job_state.failures` to 1, 2, 3 over three due runs;
    - an outcome of `failed`, or `refused`, counts too;
    - `ok`, `not-configured`, `held` and `paused` reset it to 0;
    - `last_reason` is still scrubbed.
  - **The budget:** across 288 simulated 5-minute runs (one day), the heartbeat writes at most 96 rows.
- [ ] T008 [US2] Implement the health record in `apps/worker/src/refdata/d1-store.ts` and `apps/worker/src/refdata/jobs.ts`:
  - add `heartbeatStmt(now)`, the throttled upsert of research R2;
  - `jobStateStmt` gains `failed: boolean` and sets `failures = CASE WHEN ?failed THEN failures + 1 ELSE 0 END` in the same statement;
  - `jobStates()` returns `failures`;
  - `runRefdataJobs` runs the heartbeat first, and passes `failed` from the outcome (`FAILED_OUTCOMES = ['error', 'failed', 'refused']`, exported).

  Existing `jobs.test.ts` and `cron-005.test.ts` must still pass.
- [ ] T009 [US2] Extend `scripts/admin/status.test.ts` first, with `jobs-stopped` and `job-failing:<job>`.
  - **`jobs-stopped`:**
    - none when the heartbeat is 59 minutes old;
    - present at 61 minutes, with the last time;
    - present with "never" when there is no row.
  - **`job-failing:<job>`:**
    - none at 2 failures;
    - present at 3, with the count and the scrubbed reason;
    - gone after a success.
  - **New report fields:** `StatusReport.scheduler` and `jobs` (data-model).
- [ ] T010 [US2] Implement it in `scripts/admin/status.ts`:
  - two more queries in the same `db.batch`;
  - `STOPPED_AFTER = 3600` and `FAILING_AFTER = 3`, exported and documented;
  - the per-job commands of the contract;
  - `statusText()` gains a "Scheduled jobs:" line.
- [ ] T011 [P] [US2] Last backup from the database (research R5), test first.
  - **The test** (extending `scripts/admin/backup.node.test.ts`): a remote backup against the fake account writes one `backup.taken` audit entry, with no path; a local backup writes none.
  - **The test** (in `scripts/admin/status.test.ts`): with no manifests, a `backup.taken` 3 days old gives no backup action and `lastBackup.source === 'audit'`. The newer of a manifest and an audit entry wins.
  - **The implementation:** add `'backup.taken'` to `AUDIT_ACTIONS` in `apps/worker/src/refdata/audit.ts`, record it in `scripts/admin/backup.ts` after the manifest is written, and read it in `statusReport`.

**Checkpoint**: quickstart §1 passes. `npm run admin -- status` against the local database shows the new line.

---

## Phase 4: User Story 1 — Told when something needs me (P1) 🎯 MVP

**Goal**: The daily check keeps one notice: open, comment on new codes, edit, close.
**Independent test**: quickstart §2.

- [ ] T012 [P] [US1] Write `scripts/watch/notice.node.test.ts` first, for the pure `planNotice(open, actions)` of research R4, covering every row of its table:
  - `none` with nothing open and no actions;
  - `open`;
  - `comment` listing only the new codes;
  - `edit` for a subset;
  - `none` for an identical body;
  - `close`.

  It also covers `readCodes(body)` and `writeMarkers(codes)` round-tripping, and sorted codes.
- [ ] T013 [P] [US1] Write `scripts/watch/render.node.test.ts` first.
  - **`renderNotice()`** follows [contracts/notice.md](contracts/notice.md): the title with a count and plurals, the two markers, each action with its command (or "Nothing to do" for `uploads-paused`), and the checked time and version.
  - **`renderNewComment()` and `renderResolved()`.**
  - **`assertNoPersonalData()`:**
    - it refuses a planted callsign (`G4ABC`, `M0XYZ/P`) and a planted email;
    - it accepts every action code's rendering, and the fixed `watch-withheld` text;
    - a job reason built from `scrub('fetch https://x.example/members.csv for G4ABC')` passes.
- [ ] T014 [US1] Implement `scripts/watch/notice.ts` and `scripts/watch/render.ts`.
  - **The scan:** it reuses 003's callsign pattern (export it from `apps/worker/src/refdata/jobs.ts` beside `scrub`), and adds an email pattern.
- [ ] T015 [P] [US1] Write `scripts/watch/fake-tracker.ts`: an in-memory `IssueTracker` (contract), recording `calls` and holding issues with number, title, body, state and comments.
- [ ] T016 [P] [US1] Write `scripts/watch/github.node.test.ts` first, against an injected `fetch` that records requests:
  - `githubTracker` sends the right method, path and JSON for `findOpen` (it lists `state=open&creator=github-actions%5Bbot%5D`, and matches the marker on the first line), `create`, `edit`, `comment`, `close` (`state_reason: completed`) and `keepalive` (`PUT …/actions/workflows/watch.yml/enable`);
  - it sends `Authorization: Bearer <token>` and the API version header;
  - a 403 becomes a `GitHubRefused` error;
  - the token never appears in an error message.
- [ ] T017 [US1] Implement `scripts/watch/github.ts`.
- [ ] T018 [US1] Write `scripts/watch/watch.node.test.ts` first. It runs `runWatch(argv, deps)` against the 009 fake account's local database, with `fakeTracker`, using `WA_TEST_NOW`:
  1. nothing wrong: no issue;
  2. a staged country file: one issue, with `country-staged:<marker>`;
  3. the next day, unchanged: no new call except `findOpen`;
  4. uploads paused as well: one comment naming only that;
  5. both resolved: a "Resolved" comment, and closed;
  6. the notice closed by hand while a problem remains: a new issue.

  It also checks:
  - **every action code** (SC-001), table-driven: an injected status with that one action gives an
    `open` plan, and a notice that passes the scan and names the action's command;
  - **the watch can't write:** a write through the database handle `runWatch` opens throws
    (`readOnlyDb`, FR-011);
  - an unreadable database (a missing migration) gives `site-unreadable`, exit 1;
  - a scan failure (a contest titled with a callsign) sends the fixed `watch-withheld` notice
    instead, never the refused text, and exits 3 (research R13);
  - a `GitHubRefused` gives exit 4;
  - `--ci` with `WA_TEST_NOW` set is refused (013's clock).
- [ ] T019 [US1] Implement `scripts/watch.ts`: `runWatch` and `main`, with `runIfMain`.
  - **Options:** `--summary`, `--print`, `--local`, `--ci`, `--json`. Usage errors exit 2.
  - **`--ci`:** the installation comes from the environment exactly as in `scripts/ops/deploy-steps.ts`; extract the shared part rather than copy it.
  - **The database:** `OpsContext.openDb` wrapped in `readOnlyDb`.
  - **Backups:** none from disk with `--ci`.
  - **A scan hit:** the `watch-withheld` substitution (research R13).
  - **The rest:** keepalive with `--ci` (a warning on failure), and exit codes per [contracts/watch-cli.md](contracts/watch-cli.md).
- [ ] T020 [US1] Write `.github/workflows/watch.yml` per [contracts/workflow.md](contracts/workflow.md):
  - actions pinned to the same commit hashes as `deploy.yml`;
  - the radio-kit guard, checkout and install steps copied from `deploy.yml`;
  - the preflight reads `WA_WATCH`.
- [ ] T021 [US1] Workflow rules, test first. In `scripts/ops/workflows.node.test.ts`:
  - the real three files pass;
  - `issues: write` at the top level of `watch.yml` fails;
  - `issues: write` in `ci.yml` fails;
  - a `pull_request` trigger in `watch.yml` fails;
  - a missing preflight `WA_WATCH` check fails;
  - a secret directly in `run:` fails.

  Then implement the rules of the contract in `scripts/ops/workflow-rules.ts` (`Workflows.watch`, and the per-file write rule), and have `scripts/ops/check-workflows.ts` read `watch.yml`.

**Checkpoint**: quickstart §2 and §4 pass. This is the MVP: the organiser is told.

---

## Phase 5: User Story 3 — A weekly season summary (P2)

**Goal**: Counts per active contest and a health line, as a weekly comment.
**Independent test**: quickstart §2 (summary cases).

- [ ] T022 [P] [US3] Write `scripts/admin/summary.test.ts` first (worker project). Seed two contests:
  - one open, with entries and completed imports in this week and the last;
  - one whose uploads closed 40 days ago.

  `summaryReport(db, now)` lists only the open one. It gives entrants (active only), uploads and contacts this week (from `records_accepted`, counting only imports whose `affected_games_json` includes the contest), total contacts within the contest's dates, and the days to uploads close.

  The health line:
  - the busiest day of 7 in `usage_daily`;
  - `high` at 80,000 rows and not at 79,999;
  - with no active contest, `contests: []`.
- [ ] T023 [US3] Implement `scripts/admin/summary.ts` (read only, one batch, runtime-neutral). Add the `admin summary [--json]` command to `scripts/admin/commands.ts` and `scripts/admin/help.ts`; it is not a write, so `writes()` stays false.
- [ ] T024 [US3] Summary delivery, test first, in `scripts/watch/render.node.test.ts` and `scripts/watch/watch.node.test.ts`:
  - `renderSummary()` matches contracts/notice.md, with thousands separators, "in N days", the ⚠ line, and the no-contest text;
  - `--summary` creates `Season summary <year>` once, then adds one comment a week;
  - the summary passes the scan, and a refused summary becomes the fixed "withheld" comment.

  Then implement it in `scripts/watch/render.ts` and `scripts/watch.ts`.

---

## Phase 6: User Story 4 — On demand, and switchable (P3)

**Goal**: Print-only by hand, and `WA_WATCH=off`.
**Independent test**: quickstart §3.

- [ ] T025 [US4] Test first, in `scripts/watch/watch.node.test.ts`: `--print` (and `--local` alone) prints the same plan and Markdown as a real run, constructs no tracker, and needs no `GITHUB_TOKEN`. Implement anything missing in `scripts/watch.ts`.
- [ ] T026 [US4] Launch check line, test first, in `scripts/ops/launch-check.node.test.ts`:
  - "Season watch" is on when `WA_WATCH` is unset or not `off`;
  - it is off (a warning, not blocking) when `off`;
  - it is unknown without `gh`.

  Implement it in `scripts/ops/launch-checks.ts`: `GhRunner.variableValue(name)`, and `scripts/ops/node-context.ts` through `gh variable get` (values of variables only, never secrets).
- [ ] T027 [P] [US4] Setup's closing steps, test first, in `scripts/ops/setup.node.test.ts`: they name the season watch, that it's on once the GitHub secrets are set, and `WA_WATCH=off` to switch it off. Implement it in `scripts/ops/setup-steps.ts`.

---

## Phase 7: Polish & cross-cutting

- [ ] T028 Extend 013's rehearsal (`tests/rehearsal/season.spec.ts`) with `npm run watch -- --local --print --json` at three points:
  - the opening: no actions;
  - after staging a country file: `country-staged:…`;
  - after uploads close: no actions.

  Add the results to `tests/rehearsal/report.ts`'s output. Run `npm run rehearse`.
- [ ] T029 [P] Write the docs:
  - `docs/OPERATIONS.md`:
    - a new "The season watch" section: what raises a notice, each code and what to do, closing, the weekly summary, `WA_WATCH`, and "The scheduled jobs stopped";
    - "During the season (weekly)" becomes "read the notice", with `admin status` kept;
  - `docs/LAUNCH.md`: a step after secrets, covering the first print and check runs by hand, and confirming the workflow stays active (research R7), with owner approval;
  - `docs/CI.md`: `watch.yml`, its permissions, and `WA_WATCH`;
  - `docs/INSTALL.md`: one line;
  - `docs/decisions/0021-season-watch.md`: the ADR, covering R1, R4, R7, R8, R12 and R13, including the rejected narrower token and why the watch stays out of radio-kit for now.

  Keep the guides' and runbook tests passing (`scripts/ops/guides.node.test.ts`, `scripts/ops/launch-runbook.node.test.ts`).
- [ ] T030 [P] Update the records:
  - `docs/TRACEABILITY.md`: a "015 season watch" section, mapping FR-001–FR-013 (with FR-004a) and SC-001–SC-007 to test files;
  - `README.md`: one sentence;
  - the 014 acceptance register, only if a cited file moved.
- [ ] T031 Run the full gate:
  - `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
  - `npm run check:migrations`, `check:rollback-note`, `check:workflows`, `check:portability`, `check:kit-link`;
  - `npx playwright test` (e2e) and `npm run acceptance -- --no-browser`.

  Prettier-check only new files, and files clean at HEAD. Record the results and any findings in the checklist's notes, and mark the tasks [X].

---

## Dependencies

- T001–T002 → T003–T006 (Foundational) → US2 (T007–T011) → US1 (T012–T021) → US3 (T022–T024) → US4 (T025–T027) → Polish.
- **Within US1:**
  - T012, T013, T015 and T016 are independent;
  - T014 needs T012 and T013;
  - T017 needs T016;
  - T018 and T019 need T014, T015 and T017;
  - T020 and T021 can follow T019, or run beside it.
- T024 needs T019 and T023.
- T028 needs T019.

## Parallel examples

- **Foundational:** T003 (migration test) with T005 (status code tests).
- **US2:** T007 (worker health) with T011 (backup audit).
- **US1:** T012, T013, T015 and T016 together, then T014 and T017.
- **Polish:** T029 with T030.

## Implementation strategy

1. **MVP:** Setup, Foundational, US2 and US1. The organiser gets notices, including for stopped
   and failing jobs. Demonstrate it with quickstart §1, §2 and §4.
2. **Then:** US3, the weekly summary.
3. **Then:** US4, print-only, the switch, the launch check and setup.
4. **Finally:** Polish, the rehearsal and docs, and the full gate.

| Story | Tasks |
|---|---|
| Setup and Foundational | 6 |
| US2 | 5 |
| US1 | 10 |
| US3 | 3 |
| US4 | 3 |
| Polish | 4 |
| **Total** | **31** |
