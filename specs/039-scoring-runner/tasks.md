# Tasks: The scoring runner

**Input**: Design documents from `specs/039-scoring-runner/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/runner.md,
contracts/ops.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Tests use synthetic callsigns (G4TST, M0TST, DL1TST) and the existing
fixtures (`apps/worker/test/season-005.ts`, `scoring-helpers.ts`).

**Source for ported code**: branch `spike/adr-0041-scoring-runner` (3f1e85c, local). Take only the
files named in each task, with `git show spike/adr-0041-scoring-runner:<path>`. The spike's CI,
docs and e2e diffs are already on `main`, so they are not taken.

**Two releases** (research R8). Cloudflare refuses a rollback past the deploy that first creates a
Durable Object class.

- **Release A**, Phase 2: the class with its binding and migration. Nothing wakes the runner, so
  scoring is unchanged. It merges and deploys first. Production deploys only with the owner's
  approval at the time.
- **Release B**, Phases 3 to 9: the feature, on a branch from `main` after A has merged.

**Order**:

1. Phase 2 (release A) blocks everything.
2. Phase 3, the shared foundations (lease, read guard, ledger mirror), blocks every story.
3. US1 needs the round loop from US2 (T024) to show results.
4. US3 needs the cron kick from US2 (T025).
5. US4 and US5 need only Phase 3 and T025.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task).
- **[Story]**: US1 to US5, from spec.md.

## Phase 1: Setup

- [X] T001 Check `git status` in Worked All is clean on `039-scoring-runner`. Then cut branch
  `039-scoring-runner-a` from `main`, for release A. Keep the spec documents on
  `039-scoring-runner`, and rebase it onto `main` after A merges.
- [X] T002 [P] Check migration numbering: `ls migrations` and `git branch -a`. If
  `038-organiser-members` has merged a `0024_*`, use the next free number everywhere this list
  says 0024, and in data-model.md. `npm run check:migrations` must pass.
- [X] T003 [P] Confirm the spike is still on 3f1e85c, then list its runner files with
  `git diff main spike/adr-0041-scoring-runner --stat`. Take only these:
  - `apps/worker/src/scoring/runner.ts`
  - `apps/worker/src/env.ts`
  - `apps/worker/src/index.ts`
  - `apps/worker/src/refdata/jobs.ts`
  - `apps/worker/src/scoring/jobs.ts`
  - `apps/worker/src/scoring/scheduled.ts`
  - `packages/refdata/src/types.ts`
  - `wrangler.jsonc.example`
  - `apps/worker/wrangler.test.jsonc`
  - `apps/worker/test/setup.ts`
  - `apps/worker/test/cron-005.test.ts`
  - `apps/worker/test/scoring-runner.test.ts`
  - `apps/worker/bench/runner-capacity.bench-test.ts`

---

## Phase 2: Foundational, release A (blocks everything)

**Purpose**: create the Durable Object class on Cloudflare with nothing calling it, so that the
feature's later deploys can be rolled back (research R8).

- [X] T004 Write a failing test, `apps/worker/test/migration-0025.test.ts`, in the style of
  `migration-0023`.
  - The test applies the migration to a database holding 0023 data.
  - It asserts that `scoring_jobs` gains `leased_by TEXT CHECK (leased_by IN ('runner', 'cron',
    'page'))` and `leased_until INTEGER`, both NULL on existing rows.
  - It asserts that `usage_daily` gains `scoring_rows_read INTEGER NOT NULL DEFAULT 0`,
    `runner_rounds INTEGER NOT NULL DEFAULT 0` and `runner_last_at INTEGER`.
  - It asserts that existing rows are unchanged and that `leased_by = 'other'` is rejected.
- [X] T005 Write `migrations/0025_scoring_runner.sql` exactly as in data-model.md, including the
  rollback note. Run `npm run check:migrations` and `npm run check:rollback-note`.
- [X] T006 [P] Port the binding from the spike.
  - Add the `durable_objects` and `migrations` blocks from contracts/runner.md to
    `wrangler.jsonc.example` and `apps/worker/wrangler.test.jsonc`. The tag
    `adr-0041-scoring-runner` is never renamed.
  - Add `SCORING_RUNNER?: DurableObjectNamespace<ScoringRunner>` to `apps/worker/src/env.ts`.
  - Add the test Env type to `apps/worker/test/setup.ts`.
- [X] T007 Port `apps/worker/src/scoring/runner.ts` from the spike with **no callers**: nothing in
  `refdata/jobs.ts` or the routes kicks it yet. Export `ScoringRunner` from
  `apps/worker/src/index.ts`.
- [X] T008 Port the spike's 6 tests into `apps/worker/test/scoring-runner.test.ts`, with
  `settle()` and the `beforeEach` that clears storage and alarms. They call `kick` and `alarm`
  directly, so they pass without any caller.
- [X] T009 [P] Add a test to `scripts/ops/setup.node.test.ts` and `scripts/ops/deploy.node.test.ts`.
  The config that setup and deploy generate must carry the binding and the migration, with no
  account-specific value (constitution II), and setup must ask no new question.
  `npm run check:portability` must pass.
- [X] T010 Run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`. Open the release A
  pull request ("Add the inert scoring runner class (039, release A)"). It must say that it changes
  no behaviour and that it is what lets release B roll back. Ask the owner before merging, because
  merging deploys.

**Done 2026-12-23**: PR #54 (`039-scoring-runner-a`). `038-organiser-members` had its own
`0024_account_actions.sql`; it merged first (#53), so release A was rebased and its migration is 0025 (merged as c3a20d9). T009's test went in
`scripts/ops/product.node.test.ts`, where setup and deploy render the config (`renderConfig`).

**Checkpoint**: release A is merged and deployed with the owner's approval, and production scores
exactly as before. Rebase `039-scoring-runner` onto `main` and continue there.

---

## Phase 3: Foundational, release B (blocks every story)

**Purpose**: the lease, the read guard and the ledger mirror. The cron, the page and the CLI use
all three, so they are correct even before the runner steps.

### Job lease (FR-008; research R3)

- [X] T011 [P] Write failing tests in `apps/worker/test/scoring-lease.test.ts`.
  - `claimJob` takes a free job and refuses a job with a live lease held by another
    (`leased_until > now`). It takes an expired one, and renews the caller's own lease.
  - `stepJob` with a refused claim returns `{ skipped: true }` and changes nothing.
  - A runner or cron step clears `leased_by` and `leased_until` at the end. A page step leaves
    `leased_by = 'page'` with `leased_until = now + 60`.
  - A step that throws clears its lease and still counts the attempt. The third failure marks the
    job `failed`.
  - `nextActiveJob(db, now)` skips a job with a live lease and returns the next one.
  - `createJobsStmts` restarting an active job clears its lease.
- [X] T012 Implement the lease in `apps/worker/src/scoring/jobs.ts` to contracts/runner.md:
  - `LeaseHolder`;
  - `JOB_LEASE_SECONDS = 60` in `apps/worker/src/scoring/limits.ts`;
  - `claimJob` as `UPDATE … RETURNING`;
  - the `by` option on `stepJob`;
  - clearing the lease in the step's existing final `UPDATE`s and in the error path;
  - the lease filter in `nextActiveJob`;
  - the lease reset in `createJobsStmts`.

  Port the spike's `StepOptions { maxContacts, cpuMs }` here as well.
- [X] T013 Pass `by` through `apps/worker/src/scoring/scheduled.ts` (`scoringStep(db, store, now,
  opts & { by })`). The cron and `npm run scoring -- step` (`scripts/scoring/commands.ts`) pass
  `'cron'`. Update `apps/worker/test/scoring-jobs.test.ts` and `jobs.test.ts` call sites.
- [X] T014 Write a failing test, then implement the page's lease in `stepOwnJob`
  (`apps/worker/src/http/routes/scoring.ts`).
  - The route steps with `by: 'page'`.
  - When the job is held by the runner or the cron, it returns the progress body without a step.
    The body is `{ status, contactsDone, contactsTotal }`, with the same shape as today.
  - Test both cases in `apps/worker/test/replace.test.ts`.

### Read guard and ledger mirror (FR-006, FR-015; research R4, R5)

- [X] T015 [P] Write failing tests in `apps/worker/test/scoring/usage.test.ts`. If the folder holds
  no such file, create it.
  - `recordWritesStmt` adds `rowsRead` to `scoring_rows_read`. With `round: true` it adds 1 to
    `runner_rounds` and sets `runner_last_at = MAX(runner_last_at, now)`. It is still one
    statement.
  - `scoringMayRun` is still one query. It returns `{ ok: false, reason: 'reads' }` at
    `scoring_rows_read >= 2,500,000`, and `{ ok: false, reason: 'writes' }` at
    `rows_written >= 90,000`. It also returns the `scoring.runner` setting (`'on'` when missing).
  - `pruneUsageStmt` is unchanged.
- [X] T016 Implement this in `apps/worker/src/scoring/usage.ts`, with
  `SCORING_READS_PER_DAY = 2_500_000` in `apps/worker/src/scoring/limits.ts`. Update the callers of
  `scoringMayRun` for its new return shape.
- [X] T017 Extend `countingD1` in `apps/worker/src/scoring/runner.ts` to sum `meta.rows_read` from
  `all`, `run`, `first` and `batch` results, alongside the query count. Add a unit test in
  `scoring-runner.test.ts` comparing the sum with D1's own meta on a known query.
- [X] T018 Make every scoring step record its rows read.
  - `scoringStep` wraps its D1 in `countingD1` and passes the step's `rowsRead` into the
    `recordWrites` call it already makes.
  - `stepOwnJob` does the same.
  - A `paused` outcome now covers both guards, and the step returns its `reason`.
  - Test in `apps/worker/test/cron-005.test.ts`: the cron pauses at the read guard, and its rows
    read appear in `usage_daily`.

**Checkpoint**: the cron and the page behave as before, apart from the lease and the read count, and
`npm test` passes. The runner still does nothing.

---

## Phase 4: User Story 1 - An organiser's change shows within a minute (Priority: P1) 🎯 MVP

**Goal**: any write that queues re-scoring wakes the runner, which applies the change within 60 s.

**Independent test**: on a local installation, disallow one contact. The public board changes
within 60 s with no cron tick.

- [X] T019 [P] [US1] Write failing tests in `apps/worker/test/scoring-wake.test.ts`.
  - `wakesAfter(method, path, status)` is true for POST, PUT, PATCH and DELETE with a 2xx status
    under each prefix in contracts/runner.md (`/organiser/`, `/me/`, `/contests/:id/entry`,
    `/contacts/`, `/imports`, `/scoring-jobs/`). It is false for GET, for 4xx and 5xx, and for
    `/auth/` and `/public/`.
  - The route coverage test lists `buildRouter()`'s registered routes that queue re-scoring and
    checks each one is covered by `wakesAfter`. The routes that queue are those whose handler
    module reaches `createJobsStmts`, `createJob` or `rescoreStmt`.
  - The import-graph test walks imports from `apps/worker/src` with the TypeScript compiler API, or
    `scripts/ops/check-*` helpers. Every module that calls those three functions must be reached
    only from a route module under a covered prefix, from `refdata/jobs.ts` (the cron), from
    `scoring/` itself, or from `rerun/`, which is reached through `/organiser/`. Any other caller
    fails, with its path.
- [X] T020 [US1] Implement `apps/worker/src/scoring/wake.ts`.
  - `WAKE_PREFIXES` and `wakesAfter`.
  - `wakeScoring(env, ctx, now)`, which does nothing without a binding and otherwise calls
    `ctx.waitUntil(scoringRunner(env)!.kick(now).catch(...))`.
  - A failed kick logs `{"event":"scoring_runner_wake_failed"}` only, with no message, callsign or
    path (constitution VII).
- [X] T021 [US1] Call the wake in `handleApi` (`apps/worker/src/http/app.ts`). After the handler
  resolves, call `wakeScoring` when `wakesAfter(request.method, path, response.status)`, where the
  path is the URL path after `/api/v1`. Use the request's clock the way the handler does (the test
  clock header when allowed).
  - Test in `scoring-wake.test.ts` that a disallowance through the organiser route arms the
    runner's alarm, by reading `getAlarm()` with `runInDurableObject`.
  - Test that a 4xx response does not arm it.
  - Test that a kick that throws, from a stub forced to fail, still gives the route's own 2xx
    response.
- [X] T022 [US1] Write `tests/e2e/scoring-runner.spec.ts`. As an organiser on the e2e server,
  disallow one contact of a fixture entrant. With no cron trigger, the public board shows the
  entrant's new total within 60 s (SC-001). Also run axe on the board, as the other e2e specs do.

**Checkpoint**: T022 passes once US2's T024 (the round loop) is in. US1 and US2 ship together, as
the MVP.

---

## Phase 5: User Story 2 - Large re-scores finish in minutes, not days (Priority: P1)

**Goal**: the runner drains any queue in rounds 1 s apart, within its per-round and daily limits,
with results identical to a rebuild.

**Independent test**: queue a re-score touching 20,000 contacts. It completes within 60 s, and its
results equal a full rebuild.

- [X] T023 [P] [US2] Write failing tests in `apps/worker/test/scoring-runner.test.ts` for the round
  in contracts/runner.md.
  - Under `scoring.runner = off` a round steps nothing and arms no alarm.
  - At either guard, a round's outcome is `paused`, it arms no alarm, and it clears `kickedAt`.
  - Each round adds 1 to `usage_daily.runner_rounds` and sets `runner_last_at`, with no extra query
    in a round that steps.
  - A round never makes more than 40 queries.
  - The log line has exactly the fields in contracts/runner.md and no callsign. Capture
    `console.log`.
  - A round with an empty queue makes at most 3 queries.
- [X] T024 [US2] Implement the round in `apps/worker/src/scoring/runner.ts` to contracts/runner.md:
  - steps 1 to 6;
  - the switch and the guard from `scoringMayRun`'s one query;
  - steps taken with `by: 'runner'`;
  - the mirror folded into the last step's ledger statement, or one upsert when nothing stepped;
  - `rowsRead` and `cpuMs` in the log line. `cpuMs` is the wall time of the round's work: in
    workerd that is the CPU spent between I/O, the closest available measure.
- [X] T025 [US2] Port the cron kick from the spike into `apps/worker/src/refdata/jobs.ts`.
  - While scoring is due, kick, and on `running` set `scoring = false` so the next due job runs.
  - Add the `JobSummary.runner` values `kicked | stuck | daily-limit | failed | absent` in
    `packages/refdata/src/types.ts`.
  - Kick once more at the end of a run whose job left a pending `rescore_requests` row or an active
    `scoring_jobs` row. Check with one `SELECT EXISTS` query, only after country-stage, list-sync,
    invited-sync, QRZ and restore jobs.
- [X] T026 [US2] Write `apps/worker/test/scoring-runner-equivalence.test.ts` (SC-005). Run
  `scriptedSeason()` from `season-005.ts` with the cron replaced by `kick` plus `settle()`. Then
  `compareResults(storedContest(...), rebuildContest(...))` must be equal for every contest the
  season creates. Repeat it with a country file applied mid-queue.
- [X] T027 [P] [US2] Extend `apps/worker/bench/runner-capacity.bench-test.ts`.
  - Cases for 20,000 and 200,000 contacts. Assert completion within 60 s and 15 min of simulated
    rounds, where each round costs its measured time plus 1 s.
  - Assert at most 40 queries a round.
  - Assert that rows read are counted and match the summed `meta.rows_read`.
  - Print the figures for `docs/FREE_TIER_BUDGET.md`.
- [X] T028 [US2] Add the pace to `npm run scoring -- requests` in `scripts/scoring/commands.ts`, to
  contracts/ops.md and research R9:
  - the runner's pace, from today's `scoring_rows_read` and `SCORING_READS_PER_DAY`, when the
    installation has the binding and the switch is on;
  - otherwise the cron's pace;
  - when a guard is the limit, the time it resumes.

  Write the test in `scripts/scoring/commands.test.ts` first.

**Checkpoint**: US1 and US2 work together, and T022, T026 and T027 pass. This is the MVP.

---

## Phase 6: User Story 3 - Never worse than today (Priority: P2)

**Goal**: in every failure mode the cron scores as today, and nothing is lost.

**Independent test**: make the runner unreachable, stuck, out of rounds and switched off in turn.
Queued work still completes through the cron each time.

- [X] T029 [P] [US3] Write failing fallback tests in `apps/worker/test/cron-005.test.ts`, extending
  the spike's `cronOnly()` cases.
  - **Kick throws** (a stub forced to fail): `runner: 'failed'`, and the cron steps.
  - **Woken over 900 s ago with no step**: `stuck`, and the cron steps.
  - **20,000 rounds used**: `daily-limit`, the cron steps, and on the next UTC day the runner takes
    over again.
  - **`scoring.runner = off`**: `absent`, and the cron steps.
  - **No binding**: `absent`, and the cron steps.
  - **A runner paused by the read guard**: not stuck the next morning, and the cron does not step
    while the guard holds.
  - In each case every queued request completes, with the same results as a rebuild.
- [X] T030 [US3] Make T029 pass in `apps/worker/src/refdata/jobs.ts`. Read the switch with the job
  chooser's existing settings read, or folded into `scoringMayRun`, with no new query.
- [X] T031 [P] [US3] Write failing tests in `scripts/scoring/commands.test.ts` for
  `npm run scoring -- runner on|off --reason "…"`.
  - It requires a reason.
  - It writes `scoring.runner` and one `audit` row (`scoring.runner.set`, with the old value, the
    new value and the reason).
  - It prints the state line from contracts/ops.md.
  - Setting the current value again changes nothing and writes no audit row.
  - It accepts `--as` and `--env remote` as the other admin commands do.
- [X] T032 [US3] Implement `runner on|off` in `scripts/scoring/commands.ts`, using `auditStmt` from
  `apps/worker/src/refdata/audit.ts` and the settings writer in `apps/worker/src/settings.ts`. Add it
  to the usage string and to `scripts/admin/help.ts`.

**Checkpoint**: with the runner broken in any of these ways, scoring proceeds at today's pace
(SC-004).

---

## Phase 7: User Story 5 - Installing and updating need nothing new (Priority: P2)

**Goal**: setup and deploy carry the runner with no new step, `doctor` reports it, and the
documented rollback works.

**Independent test**: a fresh fork and an upgraded installation both have a working runner, `doctor`
reports it, and a rollback from B to A keeps scoring.

- [X] T033 [P] [US5] Write failing tests in `scripts/ops/doctor.node.test.ts` for the
  **Scoring runner** line. Cover each state in contracts/ops.md (idle, working, paused, out of
  rounds, switched off, stuck, not deployed), against `scripts/ops/fake-account.ts`.
  - Check the status and fix for each state.
  - Check the `--json` fields.
  - When the bindings API is refused, the line falls back to the D1 mirror alone and says so.
- [X] T034 [US5] Implement the line in `scripts/ops/doctor-checks.ts`.
  - Read the `usage_daily` row for today, the counts and oldest `updated_at` of pending requests
    and active jobs, the `scoring` row of `job_state` and `scoring.runner`, in one read-only
    query batch.
  - Read the bindings from the Worker settings API (contracts/ops.md).
- [X] T035 [US5] Add a **Scoring runner** section to `docs/OPERATIONS.md`, to contracts/ops.md:
  - what the runner is, `doctor`'s states, and the switch;
  - that `wrangler rollback` cannot go back past release A, and to use the switch or deploy a fix
    forward instead;
  - what to look for in the `scoring_runner` log lines.

  Link it from the deploy section's rollback paragraph. `scripts/ops/guides.node.test.ts` must
  still pass.
- [ ] T036 [US5] Run the Cloudflare check in quickstart.md on throwaway installations, then delete
  them.
  - Set up release A fresh, and deploy it onto an upgraded installation. Check the data
    fingerprint is unchanged and `doctor` shows idle.
  - Deploy B onto both. A 20,000-contact re-score must finish within 60 s. Record the heaviest
    round's `cpuMs` (research R10). If it is over 5 s, lower `RUNNER_CONTACTS_PER_STEP` and repeat.
  - Run `wrangler rollback` from B to A: scoring continues through the cron.
  - Deploy B again, then turn the switch off and on.
  - Record the results in `docs/FREE_TIER_BUDGET.md`.

  Ask the owner before creating the throwaway resources if the account is near its cron-trigger
  limit (5 on Workers Free).

**T036 deferred (owner, 2026-12-23)**: the account's 5 Free-plan cron triggers are in use, so no
throwaway installation could be made. Meanwhile ADR-0041 check 4 set up and upgraded throwaway
installations with the class, release A deployed to production with `doctor` showing the runner idle,
and the local e2e server runs the runner (`tests/e2e/scoring-runner.spec.ts`). Production CPU per
round (research R10) is to be read from the live `scoring_runner` log lines after release B.

**Checkpoint**: SC-007 and FR-013 to FR-015 hold.

---

## Phase 8: User Story 4 - Other scheduled jobs are not held up (Priority: P3)

**Goal**: while the runner works, the cron runs its other due jobs.

**Independent test**: with a re-score running and a QRZ pull due, the pull runs in the next cron
run.

- [X] T037 [US4] Write a test in `apps/worker/test/cron-005.test.ts`, using the QRZ stand-in from
  `apps/worker/test/qrz/`. Queue a long re-score and make a QRZ pull due. With the runner kicked,
  one cron run must report the QRZ job as run (SC-006). In the same run, with `cronOnly()`, it
  reports scoring, as today. This should pass with T025's `scoring = false`. If it does not, fix the
  job chooser in `apps/worker/src/refdata/jobs.ts`.

---

## Phase 9: Polish and cross-cutting

- [X] T038 [P] Update `docs/FREE_TIER_BUDGET.md`.
  - A "Scoring runner (039)" section with rounds a day, rows read against 2.5 M, rows written and
    CPU per round, from T027 and T036.
  - A note that the read limit is counted per installation, so two installations in one account
    can use the whole account's reads (spec Assumptions).
  - A History line.
- [X] T039 [P] Update `docs/INSTALL.md`. Where it says "one Worker and one D1 database", add the
  runner and say it needs no step.
- [X] T040 [P] In `specs/005-…/spec.md`, restate SC-005 as spec 039's SC-002 and SC-003, with a note
  that 039 supersedes it. In `docs/decisions/0041-durable-object-runs-the-scoring-queue.md`, set
  the Implementation line to spec 039 and both release PRs.
- [X] T041 [P] Add FR-001 to FR-018 and SC-001 to SC-008 to `docs/TRACEABILITY.md`, each with the
  tests above.
- [X] T042 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run bench` and
  the e2e shards locally (`npm run test:e2e -- --shard=N/4`, on a free `WA_E2E_PORT`). Each must
  pass. Note any flaky test separately, rather than retrying it until it passes.
  Done 2026-12-23. Flaky, noted rather than retried: e2e shard 3 once hit a local D1 "internal
  error" in the amend spec (passed 38/38 on the next run); the full `npm run bench` run missed
  6 CPU limits by about 2x, including the untouched rules engine, while the scoring and sync
  benches pass alone on both main and this branch, so it was machine load.
- [ ] T043 Open the release B pull request, linking release A, ADR-0041 and this spec. Ask the owner
  before merging, because merging deploys. After the deploy, run the live checks in quickstart.md
  and report what `doctor` shows.

---

## Dependencies

```text
Setup (T001–T003)
  └─ Release A (T004–T010) ── owner merges, deploys
       └─ Foundations B (T011–T018)
            ├─ US2 round + cron kick (T023–T025) ─┬─ US1 wake-ups (T019–T022)  ← MVP = US1 + US2
            │                                       ├─ US2 rest (T026–T028)
            │                                       ├─ US3 fallback + switch (T029–T032)
            │                                       ├─ US4 (T037)
            │                                       └─ US5 doctor, docs, Cloudflare (T033–T036)
            └─ Polish (T038–T043) after all stories
```

Within Phase 3, the lease (T011–T014) and the guard (T015–T018) are independent of each other.
T017 must come before T018.

## Parallel examples

- **Phase 2**: T006 and T009, while T004 and T005 are written.
- **Phase 3**: T011 (lease tests) beside T015 (guard tests). Then T012 beside T016.
- **After T025**: T019 (US1 wake tests), T027 (bench), T029 (fallback tests), T031 (switch CLI
  tests) and T033 (doctor tests) touch different files and can run together.
- **Polish**: T038 to T041.

## Implementation strategy

1. **Release A first** (Phases 1 and 2). It is small, changes no behaviour, and unblocks the
   rollback.
2. **MVP** (Phases 3 to 5): the foundations, then US2's round and cron kick, then US1's wake-ups.
   The site then applies organiser changes within a minute and large re-scores within minutes.
3. **US3, then US5**: fallback, switch and `doctor`. These must be in place before release B ships.
   The MVP is not released without them, because constitution 1.2.0 requires the fallback.
4. **US4**: a check on behaviour T025 already gives.
5. **Polish**: then release B, with the owner's approval.
