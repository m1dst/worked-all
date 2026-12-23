# Implementation Plan: The scoring runner

**Branch**: `039-scoring-runner` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/039-scoring-runner/spec.md`

## Summary

Re-scoring moves from the 5-minute cron to a Durable Object, the `ScoringRunner`, as ADR-0041
decided. It starts as soon as work is queued and keeps going until the queue is empty. The work
builds on the prototype on `spike/adr-0041-scoring-runner` and adds the parts the prototype
skipped.

- **Wake-ups from requests.** `handleApi` wakes the runner after every successful write on the
  routes that can queue scoring, through `waitUntil`, so the response never waits (research R2).
- **One stepper per job.** A 60 s lease on `scoring_jobs` makes sure the runner, the cron and the
  uploader's page never step the same job at once (R3).
- **A daily rows-read guard.** Scoring stops at 2,500,000 rows read a day, whoever does the work,
  counted in `usage_daily` alongside the existing write guard (R4).
- **Visibility.** `doctor` reports the runner's state from a mirror in D1 (R5).
- **The pace.** `scoring -- requests` reports the runner's pace (R9).
- **A switch.** `scoring -- runner on|off` turns the runner off and on (R8).
- **Rollback.** Cloudflare will not roll a Worker back past the deploy that created a Durable
  Object class, so the class ships inert in release A. The feature follows in release B, which can
  be rolled back to A (R8).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, Wrangler ^4.170.0.

**Primary Dependencies**:

- `cloudflare:workers` (`DurableObject`), the existing Worker router and scoring modules.
- No new packages and no radio-kit change.

**Storage**: D1 migration `0024_scoring_runner.sql`. It adds:

- `scoring_jobs.leased_by` and `leased_until`;
- `usage_daily.scoring_rows_read`, `runner_rounds` and `runner_last_at`.

It also adds the setting `scoring.runner`, which defaults to on when missing. The runner's own
storage holds only its scheduling state (data-model.md).

**Testing**: Vitest in the Workers pool (`runInDurableObject`, alarms) for the runner, wake-ups,
lease, guards, fallback and equivalence. Node tests for doctor and the CLI. The bench for capacity.
Playwright for SC-001. A throwaway installation on Cloudflare for releases A and B, rollback, and
CPU (quickstart.md).

**Target Platform**: Cloudflare Workers Free plan, with one Worker, one D1 database and one
SQLite-backed Durable Object class (constitution 1.2.0, Principle I).

**Project Type**: a web application (a Worker API and a React SPA). The SPA is unchanged.

**Performance Goals**:

- **SC-001**: a one-entrant change shows within 60 s.
- **SC-002**: 20,000 contacts in 60 s, and 200,000 in 15 min. The bench measured 21,620 in about
  1.7 s.
- **SC-003**: 1,000,000 a day, within the read guard. That needs about 2.0 M of the 2.5 M reads.

**Constraints**, per round:

- at most 40 D1 queries, against the documented limit of 50;
- at most 5 s CPU, against the 30 s limit (the estimate is about 0.8 s; measured in R10).

Per day:

- at most 20,000 rounds;
- at most 2,500,000 rows read by scoring;
- at most 90,000 rows written by scoring, as today.

Every wake-up adds no time to the request.

**Scale/Scope**: about 20 active entrants and contests of up to tens of thousands of contacts. The
design holds to the site's largest re-score and the daily limits above.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first (1.2.0) | One SQLite-backed Durable Object class, allowed by 1.2.0. It holds only scheduling state, with D1 as the store. It stays within the limits in `FREE_TIER_BUDGET.md`: 40 queries a round, 20,000 rounds a day (20% of 100k), 2.5 M reads (owner), and 90k writes (unchanged). The cron is the fallback in every failure (R6). No other product is added. | Pass |
| II. Portable deployments | The binding and migration have no account-specific value. Setup and deploy ask nothing new. A config without the binding still works (R11). | Pass |
| III. Contests are data | No contest-specific code. | Pass |
| IV. Deterministic scoring | The same `scoringStep` runs, only more often and with bigger steps. The lease prevents concurrent steps. Equivalence tests over every historical scheme are a task (SC-005). | Pass |
| V. Published results frozen | The existing final-contest rule in `scoringStep` applies unchanged. | Pass |
| VI. Shared foundations | Worked All-only scheduling, so nothing goes to radio-kit. | Pass |
| VII. Security and privacy | No new public route. Log lines carry counts only. The switch is audited with a reason. Wake-ups happen only after authenticated writes. | Pass |
| VIII. Test-first | The prototype's tests come over first. Lease, guard, wake-up and fallback tests are written failing before their code. | Pass |
| IX. Accessible, on-brand | No UI change. The replace page's progress shape is unchanged. | Pass |
| Engineering constraints | One additive migration with a rollback note. ADR-0041 already covers the feature. Two releases, so the documented rollback works (R8). Production deploys need the owner's approval at each merge. | Pass |

**Post-design re-check (after Phase 1)**: all pass. These steps need the owner at the time:

- merging release A, which deploys the inert class and migration 0024;
- merging release B, the feature;
- updating ADR-0041's Implementation line, 005's SC-005 and `INSTALL.md` (FR-018) in release B.

## Project Structure

### Documentation (this feature)

```text
specs/039-scoring-runner/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R12
├── data-model.md        # Phase 1: migration 0024, lease, ledger, setting, runner state
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── runner.md        # binding, RPC, one round, wakeScoring, cron, lease, the step route
│   └── ops.md           # doctor, scoring requests, runner on|off, setup/deploy, OPERATIONS
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code

```text
migrations/0024_scoring_runner.sql

apps/worker/src/scoring/runner.ts          # ScoringRunner, countingD1 (+ rows read), scoringRunner(env)  [from the spike]
apps/worker/src/scoring/wake.ts            # wakeScoring(env, ctx, now), WAKE_PREFIXES, wakesAfter(method, path, status)
apps/worker/src/scoring/jobs.ts            # claimJob, lease in stepJob/nextActiveJob, StepOptions  [spike + lease]
apps/worker/src/scoring/scheduled.ts       # scoringStep(by, opts), rows read into the ledger
apps/worker/src/scoring/usage.ts           # scoring_rows_read, runner mirror, scoringMayRun with the read guard
apps/worker/src/scoring/limits.ts          # SCORING_READS_PER_DAY, JOB_LEASE_SECONDS, RUNNER_*
apps/worker/src/refdata/jobs.ts            # kick/fallback (spike), kick after queuing jobs
apps/worker/src/http/routes/scoring.ts     # stepOwnJob takes the page lease
apps/worker/src/http/app.ts                # handleApi calls wakeScoring after a covered 2xx write
apps/worker/src/env.ts, index.ts           # binding type, class export  [spike]
packages/refdata/src/types.ts              # JobSummary.runner  [spike]
wrangler.jsonc.example, apps/worker/wrangler.test.jsonc   # binding + migrations  [spike]

apps/worker/test/scoring-runner.test.ts    # [spike] + switch, guards, mirror
apps/worker/test/scoring-wake.test.ts      # every covered route; import-graph check
apps/worker/test/scoring-lease.test.ts     # runner/page/cron on one job
apps/worker/test/scoring-runner-equivalence.test.ts   # SC-005
apps/worker/test/cron-005.test.ts          # cronOnly() [spike] + switch off
apps/worker/bench/runner-capacity.bench-test.ts       # [spike] + 200k, rows read

scripts/ops/doctor-checks.ts (+ test)      # Scoring runner line
scripts/scoring/commands.ts (+ test)       # requests pace, runner on|off
tests/e2e/scoring-runner.spec.ts           # SC-001

docs/FREE_TIER_BUDGET.md, docs/OPERATIONS.md, docs/INSTALL.md, docs/TRACEABILITY.md,
docs/decisions/0041-…md (Implementation), specs/005-…/spec.md (SC-005)
```

**Structure Decision**: the existing Worker layout. All runner code is in `scoring/`, next to the
step it drives. The ops changes go into the existing `doctor` and `scoring` commands.

**Order of work**:

1. **Release A** (one PR, then a deploy the owner approves):
   - migration 0024;
   - the class with its binding and config;
   - the doctor line;
   - nothing kicks the runner yet.
2. **Release B, built on A**:
   - the lease and the read guard. Their tests come first; they are useful even without the
     runner, because the cron and the page share them;
   - the runner's rounds;
   - the cron kick and fallback;
   - `wakeScoring` and the call in `handleApi`;
   - the switch and CLI;
   - the equivalence, bench and e2e tests;
   - the Cloudflare check (quickstart);
   - the docs.
3. The owner approves merging release B, which deploys it.

The spike branch is the source for the class, config and cron changes. Its unrelated diffs (CI,
docs, e2e) are already on `main` and are not taken.

**Numbering**: migration 0024 is the next free number unless `038-organiser-members` merges first.
If it does, renumber (`check:migrations`). No new ADR.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| Job lease columns | FR-008: the final step applies credit differences, so two steppers could apply one twice | A compare on `updated_at` after the fact runs too late; skipping recent `replace` jobs still races the cron (R3) |
| `usage_daily.scoring_rows_read` | FR-006: the owner's read limit, which has to hold whoever is stepping | A counter in the object breaks FR-009, and `doctor` could not see it (R4) |
| Runner mirror in `usage_daily` | FR-015: `doctor` reaches D1, not object storage | A status route needs authentication the CLI does not have (R5) |
| Two releases and a switch | FR-014: Cloudflare refuses a rollback past the class's first deploy | One release would leave no working rollback (R8) |
| Route-prefix wake-ups in `handleApi` | FR-001: re-scoring is queued from 11+ modules, and a missed wake fails silently | Threading the request context through about 20 call sites is fragile (R2) |
