# Research: The scoring runner

These are the decisions for spec 039. They come from the ADR-0041 checks (`docs/FREE_TIER_BUDGET.md`),
the prototype on branch `spike/adr-0041-scoring-runner` (3f1e85c), and reading the code on
2026-12-23.

## R1. Start from the prototype

**Decision**: port the prototype's `ScoringRunner` as it stands and build the rest of the feature
around it. That covers:

- one SQLite-backed Durable Object named `scoring`, declared with the `migrations` form
  (`new_sqlite_classes`);
- `kick(now)`, which sets an alarm only if none is set and keeps the caller's clock offset for test
  clocks;
- `alarm()` under `blockConcurrencyWhile`, which drains steps until the query budget is spent or
  the queue is empty, then sets the next alarm 1 s later, or 60 s later after an error;
- `countingD1` to count queries;
- state that holds only `{lastStepAt, kickedAt, offset, day, invocations}`.

The prototype's step sizes stand: 15,000 contacts and at most 30 queries a step, 40 queries a
round, 400 ms CPU guard. ADR-0041 check 3 measured them.

**Rationale**: checks 1, 3 and 4 passed with this code, both locally and on Cloudflare. Its
6 tests also cover the kick and alarm race that `blockConcurrencyWhile` fixed.

**Alternatives considered**: a fresh design. It would gain nothing and would lose the measured
figures.

## R2. Waking the runner from requests (FR-001, FR-002)

**Decision**: add one helper, `wakeScoring(env, ctx, now)`. It calls `ctx.waitUntil(stub.kick(now))`, so the
response never waits for the runner, and a failed kick is only logged (`scoring_runner_wake_failed`,
counts only). Two places call it:

1. **`handleApi`, after the handler.** Every successful (2xx) POST, PUT, PATCH or DELETE under these routes:
   - the organiser's routes (`/organiser/**`, `organiser-contests`);
   - the entrant's entry, alias, custom-value, contact, import and deletion routes
     (`/me/**`, `/contests/:id/entry/**`, `/contacts/**`, `/imports` and `/imports/**`).

   `contracts/runner.md` lists them all.
2. **The cron.** At the end of each run, if a job it ran (country stage, list sync, invited sync,
   QRZ pull, restore) left re-scoring queued. It also kicks at the start while scoring is due, as
   the prototype does.

A kick on an already-armed runner costs one Durable Object request and does nothing more. A kick on
an idle runner with nothing queued costs one round, which finds an empty queue in 2 queries.

**Rationale**: re-scoring is queued from at least 11 modules (`createJobsStmts`, `createJob` and
`rescoreStmt` callers: amend, adjust, the score store, finish, the contacts route, deletion, the
entry service, lists, country stages, re-run, QRZ). Many are reached from several routes. A wake
in each module would be easy to miss when the next feature adds a cause. The route groups that can
change scoring are few, and every one of them writes as a signed-in user.

**Cost**: requests that write as a signed-in user are a few hundred to a few thousand a day. Each
uses at most one Durable Object request and one round, well within the 20,000-round daily limit.

**Alternatives considered**:

- **A wake in every queuing function.** Those functions take a `D1Database`, not the request
  context, so the context would have to be threaded through about 20 call sites, and a new cause
  that forgot the wake would only be slow, never wrong. Rejected as fragile.
- **Checking D1 after each request for queued work.** It adds about 10 ms of database round trip to
  the response (FR-002).
- **Waking on every non-GET request, sign-in included.** It wastes rounds.

## R3. One worker per job (FR-008): a lease on the job row

**Decision**: add two columns to `scoring_jobs`, `leased_by` (`'runner' | 'cron' | 'page'`) and
`leased_until` (Unix seconds).

- **Taking the lease.** Before a step, the stepper claims the job:

  ```sql
  UPDATE scoring_jobs SET leased_by = ?2, leased_until = ?3 WHERE id = ?1
    AND (leased_until IS NULL OR leased_until <= ?4 OR leased_by = ?2) RETURNING ...
  ```

  If no row comes back, someone else holds the job and the stepper moves on.
- **Ending the lease.** The step's existing final `UPDATE` clears the lease for the runner and the
  cron. The uploader's page (`POST /scoring-jobs/:id/step`) leaves its 60 s lease in place, so it
  keeps the job between its own steps. If the page stops coming back, the lease lapses and the
  runner finishes the job.
- **Picking jobs.** `nextActiveJob` skips jobs whose lease is live.
- **The page's view.** A page that finds its job leased by the runner gets the current progress
  back without a step (`status: 'running'`), and its loop carries on polling. The runner holds a
  lease for one step at most, under a second.

**Rationale**: the final step applies credit differences and writes scores. If two steppers ran it
at once, they could apply the same difference twice, so a compare on `updated_at` after the fact
cannot protect it. Claiming the job first makes the second stepper stand aside before it does any
work. The claim adds 1 query and 1 row written per step. That is nothing against the 90,000-row
guard: about 70 steps re-score 1,000,000 contacts.

**Alternatives considered**:

- **Making the runner skip `replace` jobs updated in the last minute.** It still races the cron,
  and a page arriving just after the runner's check.
- **Locking inside the runner only.** The page and the cron do not go through the runner.

## R4. The daily rows-read guard (FR-006): in D1, shared by every stepper

**Decision**: add `usage_daily.scoring_rows_read`. Each scoring step, whether from the runner, the
cron or a page, adds the `meta.rows_read` of its queries. `countingD1` sums it alongside the query
count, and the figure goes into the step's existing `recordWrites` upsert, so no query is added.

`scoringMayRun` reads `rows_written` and `scoring_rows_read` in its one existing query and allows a
step only while both are under their limits:

- `SCORING_ROWS_PER_DAY` (90,000 written);
- `SCORING_READS_PER_DAY` (2,500,000 read; owner, 2026-12-23).

When either limit is reached, the step's outcome is `paused`, whoever is stepping.

**Rationale**: the limit protects the account's reads, so it must count every scoring read, not just
the runner's. If the cron took over when the runner was paused, it would spend the same allowance
(spec FR-006). Keeping the counter in D1 also satisfies FR-009: the count lives in D1, not in the
object.

**Measured basis**: check 3 measured about 2,000 rows read per 1,000 contacts mapped. A day's
limit is therefore about 1,250,000 contacts mapped, and SC-003 asks for 1,000,000.

**Alternatives considered**:

- **Counting only the runner's reads.** The cron fallback could then spend another 2.5 M on a day
  the runner was paused.
- **A counter in the Durable Object.** It breaks FR-009, and `doctor` could not read it.

## R5. What `doctor` can see (FR-015): a mirror in D1, no extra query

**Decision**: add `usage_daily.runner_rounds` and `usage_daily.runner_last_at`. The runner sets both
in its last step's ledger upsert of each round, using `runner_rounds + 1` and
`MAX(runner_last_at, ?)`. A round with no step (an empty queue) adds one small upsert.

`npm run doctor` reads, from the live database:

- today's ledger row;
- the count of pending re-score requests and of active jobs, with the oldest `updated_at`;
- the `scoring` row of `job_state`.

From those it reports one Scoring runner line:

| State | Doctor shows | When |
|---|---|---|
| idle | ok | nothing is queued |
| working | ok | a round ran in the last 2 minutes |
| paused for reads or writes | advice | the guard stopped scoring; it resumes at 00:00 UTC |
| out of rounds | advice | today's 20,000 rounds are used |
| stuck | fail | work has been queued for over 15 min with no round since |
| not deployed | fail | the Worker has no `SCORING_RUNNER` binding |

The stuck and not-deployed failures come with their fix: `npm run deploy`, and the logs command.

**Rationale**: `doctor` talks to D1 through Wrangler and cannot reach Durable Object storage. A
`/admin` route would need authentication that the CLI does not have. The mirror costs no extra query
in a working round.

**Alternatives considered**: a public status route. It would expose internals and count against
requests.

## R6. Fallback and the stuck rule (FR-010)

**Decision**: keep the prototype's rules:

- The cron scores itself when the kick throws, or `kick()` returns `stuck` (woken over 900 s ago
  with no step since), or returns `daily-limit`.
- A runner paused by either guard has its alarm cleared (`again = false` on `paused`), and its
  `kickedAt` is cleared when it pauses. So it is not stuck, and the cron does not step either: the
  cron's own steps would also hit the shared guard (R4).
- `JobSummary.runner` records `kicked | stuck | daily-limit | failed | absent` for the cron's log
  line.

**Rationale**: these rules were measured on Cloudflare in check 4. Clearing `kickedAt` on a pause
keeps a paused runner from showing as stuck the next morning.

## R7. Other scheduled jobs (FR-012)

**Decision**: keep the prototype's `if (runner === 'kicked') scoring = false`. When the runner has
taken scoring, the cron's job chooser picks the next due job in the same run.

**Rationale**: this is already built and tested in `cron-005.test.ts`, so nothing new is needed.

## R8. Rollback (FR-014): Cloudflare refuses a rollback across the class's first deploy

**Finding**: Cloudflare blocks a rollback to a version from before a Durable Object class was
created. This applies with the `migrations` form too: Wrangler refuses it ([Rollbacks][rb],
[Durable Object class exports][dox]). Once this feature is deployed, `wrangler rollback` to any
earlier version fails.

**Decision**: ship in two releases.

1. **Release A: an inert class.** The `ScoringRunner` class and its binding are deployed, but
   nothing kicks it, so the cron scores exactly as today. This release creates the class.
2. **Release B: the feature.** It goes out at least one deploy later. Rolling it back lands on
   release A (or later), which is allowed and scores through the cron.

As well as the rollback, add an off switch: the setting `scoring.runner` (missing means on). It
is set with `npm run scoring -- runner off|on --reason "…"`, which is audited. While it is off,
nothing kicks the runner and the cron scores alone. It reaches the same state as a rollback,
without one.

**Rationale**: FR-014 needs the documented undo to leave scoring working. The switch also lets the
owner stop the runner in seconds if production shows a problem the checks missed. The rollback
section of `docs/OPERATIONS.md` will say that a rollback cannot go past release A, and that the
database's time-travel restore is unaffected.

**Alternatives considered**:

- **A single release.** Its rollback would fail, which breaks FR-014.
- **An environment variable instead of the setting.** Changing it needs a deploy.

[rb]: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
[dox]: https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/

## R9. The uploader's estimate (FR-016)

**Decision**: `npm run scoring -- requests` estimates time left at the runner's pace when the
installation has the binding and the switch is on. It also says when today's read or write guard
is the limit, and when it resumes. Otherwise it uses today's cron pace.

| Pace | Contacts per day |
|---|---|
| Runner | `min(the guard's remaining rows read / 2, about 15,000 a second)` |
| Cron | 288 runs × 1,000 contacts |

## R10. Measuring CPU on Cloudflare (spec Assumptions)

**Decision**: a task in the tasks list. On a throwaway installation, run a 20,000-contact re-score
with the runner. Read each round's CPU time from the `scoring_runner` log line (`cpuMs`, added for
this) or from Workers Logs. If the heaviest round is over 5 s, cut `RUNNER_CONTACTS_PER_STEP` until
it is under. Record the result in `docs/FREE_TIER_BUDGET.md`.

**Rationale**: check 3 estimated about 0.8 s from local timing but never measured it. The limit is
30 s, so the margin is wide, but SC-008 and the docs need the real figure.

## R11. Local development, tests and the admin CLI (FR-011)

**Decision**: nothing to build here.

- `npm run dev` and the e2e server use `wrangler.test.jsonc`, which declares the class, so the
  runner works locally as in check 3.
- The admin CLI (`npm run scoring -- step`) runs in Node without the binding and steps directly.
  It takes the job lease as `'cron'` (R3).
- An installation config without the binding scores through the cron, as the prototype's
  `cronOnly()` tests show.

## R12. Numbering

Migration `0025_scoring_runner.sql` and the spec's changes to `docs/FREE_TIER_BUDGET.md` and
`docs/OPERATIONS.md`. No new ADR is needed, since ADR-0041 covers the feature, but the ADR's
Implementation line is updated when the feature ships. Branch `038-organiser-members` took 0024
first (#53), so this is 0025, as `check:migrations` enforces.
