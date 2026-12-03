# Implementation Plan: Season Watch

**Branch**: `015-season-watch` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/015-season-watch/spec.md`

## Summary

The site and a free scheduled GitHub run watch the season together, so the organiser no longer has
to remember to run `admin status`.

- **The Worker records its own health** (migration 0008):
  - a throttled scheduler heartbeat, at most one row written every 15 minutes;
  - a count of each job's consecutive failures, kept in the `job_state` update the job already
    makes.
- **`admin status` reads both** and adds two actions: "scheduled jobs have stopped" (no heartbeat
  for over 1 hour), and "a job keeps failing" (3 or more in a row). Every action gains a stable
  **code**, so a repeat can be told from a change (research R3). Status also learns the last
  backup's time from the database (R5), because the scheduled run has no backup folder.
- **`npm run watch`** (new, Node) reads status through the read-only database guard 013's launch
  check uses, and keeps one **notice issue** in the club's repository:
  - opened when there is any action;
  - commented on only when a new action code appears;
  - edited quietly when an action goes;
  - closed with a "resolved" comment when there are none left.

  `--summary` posts the weekly season summary as a comment on one summary issue per year.
  `--print` sends nothing.
- **`.github/workflows/watch.yml`** runs `watch` daily at 06:00 UTC and `watch --summary` on
  Mondays at 07:00 UTC, with `issues: write` (and `actions: write` to keep the schedule alive,
  R7). It is off when `WA_WATCH` is `off`, and `check:workflows` holds it to the same rules as the
  other two workflows.

No new paid service, no email, and no personal data in anything sent.

## Technical Context

**Language/Version**: TypeScript 5.x, Node 22.12+; the Worker on workerd

**Primary Dependencies**:
- existing: Vitest (with `@cloudflare/vitest-pool-workers`), the 009 fake account, 008's admin
  commands, 013's read-only database guard and test clock, 003's `scrub`;
- new: none. GitHub's REST API is called with `fetch`, behind an injected `IssueTracker`
  interface, so tests use an in-memory fake (R4).

**Storage**: D1 migration `0008_watch.sql`:
- a one-row `scheduler_heartbeat`;
- `job_state.failures`.

Notices and summaries live in GitHub issues and nowhere on the site. The notice's state (its
action codes) is a hidden marker in the issue body (R4).

**Testing**:
- Vitest `worker`: heartbeat, failure counts, status actions and codes, the summary queries;
- Vitest `admin-node`: the watch command against the fake account and a fake tracker, workflow
  rules and the personal-data scan;
- 013's rehearsal: extended with watch steps.

**Target Platform**:
- the Worker's existing 5-minute cron;
- GitHub Actions' free scheduled runs (ubuntu-latest);
- the maintainer's computer, for `--print`.

**Project Type**: Operations tooling (a Node command and a workflow), with a small Worker and
schema change

**Performance Goals**: the watch run in under 3 minutes, mostly `npm ci`. Status reads are a single
D1 batch, as now.

**Constraints**:
- the Free plan: the health record writes under 1 % of the 100,000 daily rows (≤ 96 heartbeat rows
  a day, R2);
- the cron frequency is unchanged;
- the watch never writes to the site (the read-only guard);
- no personal data leaves the site (FR-007);
- nothing outward without the owner (013 FR-010).

**Scale/Scope**: one installation, about 50 entrants. One open notice at most, and 52 summary
comments a year.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Free-tier first | The Worker gains ≤ 96 row writes a day (R2) and no new request path. The watch runs on GitHub's free scheduled runs. No paid service. | ✓ |
| II. Portable, club-owned | Nothing hard-codes the repository, account or address. The workflow uses its own repository, the existing secrets and variables, and `WA_WATCH`. Migration 0008 is additive and idempotent through Wrangler's migration table. | ✓ |
| III. Contests are data | No contest-specific code. The summary loops over contests by status and time. | ✓ |
| IV. Deterministic scoring | Scoring is untouched. The failure count is set in the same `job_state` statement as the outcome. | ✓ |
| V. Frozen rules, reproducible results | Untouched. | ✓ |
| VI. Shared foundations | Read-only access reuses the existing `readOnlyDb`. No kit behaviour is patched. The watch reads Worked All's own status, so it is product tooling. The generic `IssueTracker` can move to the kit when War Machines needs it (R12). | ✓ |
| VII. Privacy minimisation | Notices and summaries carry codes, counts, contest ids and titles, versions and twice-scrubbed reasons. A test scans them for callsigns and emails. The token stays in secrets and is passed through `env`. | ✓ |
| VIII. Test-first, verified | Tests for each status action, the notice state machine and the workflow rules are written first. Acceptance runs against the fake account and a fake tracker. | ✓ |
| IX. Accessible | No new views. Issue text is plain Markdown with headings and lists. | ✓ |
| Workflow rules (009) | `watch.yml` is pinned, `contents: read` at the top, with writes only on its job (`issues`, `actions`). No `pull_request` trigger, and the kit token guard comes before `npm ci`. | ✓ (rules extended, R6) |

**Re-check after Phase 1:** unchanged, all ✓. No complexity to justify.

## Project Structure

### Documentation (this feature)

```text
specs/015-season-watch/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── status-actions.md   # codes, texts and commands for every status action
│   ├── watch-cli.md        # npm run watch: options, exit codes, output
│   ├── notice.md           # the notice and summary issues: format, marker, state machine
│   └── workflow.md         # watch.yml and its check:workflows rules
└── tasks.md                # /speckit-tasks
```

### Source Code (repository root)

```text
migrations/0008_watch.sql                    # scheduler_heartbeat; job_state.failures (+ rollback note)
apps/worker/src/refdata/jobs.ts              # heartbeat (throttled); failures counted with the outcome
apps/worker/src/refdata/d1-store.ts          # jobStateStmt(failures); heartbeatStmt; jobStates(failures)
apps/worker/test/watch-health.test.ts         # (worker tests live flat in apps/worker/test/)
apps/worker/test/migration-0008.test.ts
scripts/admin/status.ts                      # actions with codes; jobs stopped/failing; backup from audit
scripts/admin/status.test.ts                 # (extended)
scripts/admin/summary.ts                     # weekly counts (runtime-neutral, read only)
scripts/admin/summary.test.ts
scripts/admin/backup.ts                      # records audit `backup.taken` after a remote backup
apps/worker/src/refdata/audit.ts             # AUDIT_ACTIONS += 'backup.taken'
scripts/watch.ts                             # npm run watch (Node entry)
scripts/watch/notice.ts                      # pure: actions → notice plan (open/comment/edit/close/none)
scripts/watch/render.ts                      # notice and summary Markdown; the personal-data scan
scripts/watch/github.ts                      # IssueTracker over GitHub REST (fetch); keepalive
scripts/watch/fake-tracker.ts                # in-memory IssueTracker for tests
scripts/watch/*.node.test.ts
.github/workflows/watch.yml
scripts/ops/workflow-rules.ts                # watch.yml rules; check-workflows reads three files
scripts/ops/launch-checks.ts                 # "Season watch" line (on/off, WA_WATCH)
scripts/ops/setup-steps.ts                   # next steps mention the watch and WA_WATCH
tests/rehearsal/…                            # watch --print steps in the season rehearsal
docs/OPERATIONS.md, docs/LAUNCH.md, docs/CI.md, docs/INSTALL.md, docs/decisions/0021-season-watch.md
```

**Structure Decision**: The health record lives with the scheduled jobs that produce it
(`apps/worker/src/refdata/`), and status reads it, as status already reads `job_state`'s
neighbours. The watch is a Node operations command beside `launch-check` and `acceptance`. Its pure
parts (notice planning, rendering) are separate from the GitHub client, so they are tested without
a network.

## Complexity Tracking

None.
