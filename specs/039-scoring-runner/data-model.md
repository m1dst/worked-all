# Data model: The scoring runner

D1 stays the only store (constitution I, FR-009). The feature adds one migration and one setting.
The runner's own storage holds nothing but its scheduling state.

## Migration `0024_scoring_runner.sql`

```sql
-- 039: the scoring runner (ADR-0041). Additive.
-- Rollback: the columns are harmless to older code, which never reads them. To remove the data:
--   UPDATE scoring_jobs SET leased_by = NULL, leased_until = NULL;
-- (SQLite cannot drop a column cheaply; leave them.)
ALTER TABLE scoring_jobs ADD COLUMN leased_by    TEXT    CHECK (leased_by IN ('runner', 'cron', 'page'));
ALTER TABLE scoring_jobs ADD COLUMN leased_until INTEGER;
ALTER TABLE usage_daily  ADD COLUMN scoring_rows_read INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_daily  ADD COLUMN runner_rounds     INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_daily  ADD COLUMN runner_last_at    INTEGER;
```

No index is needed. `nextActiveJob` already scans only the active jobs, and the lease is checked on
the rows it finds.

### `scoring_jobs` (existing, 005), with the lease added (research R3)

| Column | Meaning |
|---|---|
| `leased_by` | Who is stepping the job: `runner`, `cron` (the scheduled run and the admin CLI) or `page` (the uploader's page). Null when no one is. |
| `leased_until` | Unix seconds, on the caller's clock. The lease is live while `leased_until > now`. |

**Rules**:

- A stepper takes the lease before a step, only if no one else holds a live lease.
- A runner or cron lease lasts `now + 60` and is cleared by the step's final `UPDATE`.
- A page lease lasts `now + 60`, is renewed by each of the page's steps, and lapses if the page
  stops.
- If a step fails, its lease is cleared as well, so the 3-attempt rule (`MAX_ATTEMPTS`) applies as
  today.
- `createJobsStmts` restarts an active job and clears its lease, so a new cause starts from
  scratch.

### Job lease states

```text
free --claim(runner|cron)--> leased(runner|cron) --step ends--> free
free --claim(page)--> leased(page) --page steps again--> leased(page)
                                   --60 s with no page step--> free (runner or cron may claim)
any --job done|failed--> (no longer active)
```

### `usage_daily` (existing), with the runner's counters added (research R4, R5)

| Column | Written by | Meaning |
|---|---|---|
| `scoring_rows_read` | every scoring step (runner, cron, page, CLI) | Rows read by scoring today (D1 `meta.rows_read`). Scoring pauses at `SCORING_READS_PER_DAY` = 2,500,000. |
| `runner_rounds` | the runner, once a round | Rounds today, mirroring the object's own count, for `doctor`. |
| `runner_last_at` | the runner, once a round | Unix seconds of its last round. |

All three columns go into the step's existing ledger upsert (`recordWritesStmt`), so no query is
added. The weekly prune already drops rows older than 30 days.

## Setting `scoring.runner` (research R8)

| Value | Meaning |
|---|---|
| missing, or `on` | Requests and the cron wake the runner. |
| `off` | Nothing wakes the runner, and the cron scores alone. An armed alarm still runs once, finds the switch off, and stops without stepping. |

The setting is changed only with `npm run scoring -- runner on|off --reason "…"`, which writes an
`audit` row (`scoring.runner.set`, with the old and new value and the reason). It is in the
existing `settings` table. The value is read once per kick or round, at no extra cost: it is
folded into the query that reads the guard.

## Runner storage (in the object, not D1)

`RunnerState` is the same as the prototype's (research R1).

| Field | Meaning |
|---|---|
| `lastStepAt` | When a round last stepped, on the caller's clock. |
| `kickedAt` | When a kick found the runner idle. Cleared when the queue is empty or a guard pauses scoring. |
| `offset` | The caller's clock minus the platform's, in seconds: 0 in production, set by tests' fixed clocks. |
| `day`, `invocations` | The UTC day and the rounds on it. Scoring stops after 20,000. |

Losing this state loses nothing. The next kick starts afresh, and the queue, results and guards are
all in D1.

## Constants (`apps/worker/src/scoring/limits.ts`)

| Name | Value | Source |
|---|---|---|
| `SCORING_READS_PER_DAY` | 2,500,000 | owner, 2026-12-23 (spec FR-006) |
| `JOB_LEASE_SECONDS` | 60 | spec FR-008 |
| `RUNNER_*` | as in the prototype | research R1; `RUNNER_CONTACTS_PER_STEP` may fall after R10 |
