# Contract: the runner, its wake-ups and the job lease

These are internal interfaces: no public HTTP route is added or changed, apart from the progress
response noted under the step route.

## Binding (installation config)

`wrangler.jsonc.example` and `apps/worker/wrangler.test.jsonc` declare the runner:

```jsonc
"durable_objects": { "bindings": [{ "name": "SCORING_RUNNER", "class_name": "ScoringRunner" }] },
"migrations": [{ "tag": "adr-0041-scoring-runner", "new_sqlite_classes": ["ScoringRunner"] }]
```

- The worker exports `ScoringRunner` from `apps/worker/src/index.ts`.
- `WorkerEnv.SCORING_RUNNER` is optional. When it is absent, the site scores through the cron
  (FR-011).
- The `migrations` tag never changes. Moving to the `exports` form is not allowed, because
  Cloudflare does not let a Worker go back afterwards (research R8).

## Runner RPC (`DurableObjectStub<ScoringRunner>`, name `scoring`)

| Method | From | Returns | Behaviour |
|---|---|---|---|
| `kick(now: number)` | `wakeScoring`, the cron | `KickResult { running, stuck, state }` | Arms an alarm now if none is set; records `kickedAt` if idle; no D1 access. `running: false` when out of rounds or stuck. |
| `alarm()` | the platform | none | One round, under `blockConcurrencyWhile` (contract below). |
| `status()` | tests | `RunnerState & { alarm }` | Read-only. |

### One round

1. Start a new day if the UTC day has changed, and add one to the day's rounds. Over 20,000, log
   `daily-limit` and stop with no alarm.
2. Read the guard: rows written, rows read and `scoring.runner`, in one query. If the switch is
   off, stop with no alarm. If a guard is reached, take the outcome `paused`, clear `kickedAt`, set
   no alarm, and mirror the counters.
3. Step until the queue is empty or the next step could take the round over 40 queries. Each step
   uses `{ maxContacts: 15,000, cpuMs: 400 }` and takes the job lease as `runner`.
4. Mirror `runner_rounds` and `runner_last_at`, folded into the last step's ledger upsert.
5. If work remains, arm the next alarm 1 s later, or 60 s later after an error.
6. Log one line, with counts only:

   ```json
   {"event":"scoring_runner","outcome":"…","steps":n,"mapped":n,"queries":n,"rowsRead":n,"cpuMs":n,"again":bool,"invocations":n}
   ```

## `wakeScoring` (`apps/worker/src/scoring/wake.ts`)

```ts
export function wakeScoring(env: WorkerEnv, ctx: ExecutionContext, now: number): void;
export function wakesAfter(method: string, path: string, status: number): boolean; // path after /api/v1
```

`now` is the request's clock: the test-clock header when the installation allows it, as the
handler reads it, otherwise the platform's.

- It does nothing when there is no binding. It does not read the switch, so the request makes no
  query: under `scoring.runner = off` the kick arms one round, which reads the switch and stops
  without stepping.
- Otherwise it calls `ctx.waitUntil(stub.kick(now).catch(log))`. It never throws and never delays
  the response.
- The failure log line is `{"event":"scoring_runner_wake_failed"}`, with no other fields.

### Where it is called (research R2)

The router has no middleware, so `handleApi` (`apps/worker/src/http/app.ts`) does it after the
handler returns: it calls `wakeScoring` when the method is POST, PUT, PATCH or DELETE, the status is
2xx, and the path (after `/api/v1`) starts with one of these prefixes, matched by whole segments
(implementation note: the coverage test found the entry routes singular and the batch upload queuing
work, so the table below is as built):

| Prefix | Covers |
|---|---|
| `/organiser/` | amendments, adjustments, disallowances, withdrawals, lists, aliases, restores, re-runs |
| `/me/` | aliases, custom values, account deletion |
| `/contests/:id/entry` | entering, leaving, declarations (the routes are singular: `/entry`, `/entry/withdraw`, `/entry/declarations`) |
| `/contacts/` | custom-value edits that rebuild |
| `/imports` | uploads: each batch (custom-value rebuilds queue jobs, `scoring/store.ts`) and the finish (replace jobs) |
| `/scoring-jobs/` | the page's step: a page that stops is finished sooner |

A test lists every route registered under these prefixes and checks that each one is covered. Every
module that queues work (`createJobsStmts`, `createJob`, `rescoreStmt`) must be reached only through
a covered route or the cron. A test walks the import graph to check this, so a new cause cannot
skip the wake unnoticed.

## Cron (`apps/worker/src/refdata/jobs.ts`)

- **While scoring is due**, the cron kicks the runner at the start of the run:

  | Outcome | `JobSummary.runner` | Scoring this run |
  |---|---|---|
  | kick returned `running` | `kicked` | not by the cron; the next due job runs instead (FR-012) |
  | `stuck` | `stuck` | the cron steps |
  | out of rounds | `daily-limit` | the cron steps |
  | the kick threw | `failed` | the cron steps |
  | no binding, or switch off | `absent` | the cron steps |

- **After any job** that leaves a re-score request or job queued, the cron kicks once more at the
  end of the run.

## Job lease (`apps/worker/src/scoring/jobs.ts`)

```ts
export type LeaseHolder = 'runner' | 'cron' | 'page';
export async function claimJob(db, job: JobRow, by: LeaseHolder, now: number): Promise<JobRow | null>; // null: held by another
export async function nextActiveJob(db, now: number): Promise<JobRow | null>; // skips live leases
```

- `stepJob(db, store, job, now, opts & { by: LeaseHolder })` claims the job first, and returns
  `{ status: job.status, skipped: true }` without working if the claim fails.
- `scoringStep` passes `by: 'runner'` from the runner and `'cron'` from the cron and the CLI.

### `POST /scoring-jobs/:id/step` (existing, 005)

The step is taken with `by: 'page'`. If the runner or the cron holds the job, the route returns the
same progress body as today without a step: `{ status, contactsDone, contactsTotal }`. The page
keeps polling, as it already does while a job is running. The response shape does not change.
