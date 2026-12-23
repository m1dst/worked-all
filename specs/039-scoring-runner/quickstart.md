# Quickstart: checking the scoring runner

## Local

1. `npm test`. The Worker tests cover:
   - the runner: kick, drain, the race with `blockConcurrencyWhile`, daily rounds, test clocks
     (the prototype's 6 tests, ported);
   - the wake-ups: every route in [contracts/runner.md](contracts/runner.md) wakes the runner
     after a 2xx write and not after a 4xx, a failed kick still returns the response, and the
     import-graph test passes;
   - the lease: runner and page on one job (the page steps and the runner skips it; the page stops
     and the runner finishes after 60 s); the cron and the runner never both step one job; a failed
     step clears its lease;
   - the guards: the read guard pauses the runner, the cron and the page at 2,500,000; the write
     guard still pauses at 90,000; a paused runner is not reported stuck;
   - fallback: unreachable, stuck, out of rounds, switch off and no binding (`cronOnly()`) each
     score through the cron, and nothing queued is lost;
   - other jobs: with the runner kicked, a due QRZ pull runs in the same cron run;
   - equivalence: every historical scheme's fixture logs, re-scored by the runner, match a full
     rebuild (SC-005).
2. The same `npm test` run's `admin-node` project covers `doctor`'s runner states, `scoring -- runner
   on|off` and its audit row, and the `requests` pace line.
3. `npm run bench` (`apps/worker/bench/runner-capacity.bench-test.ts`, extended): 20,000 and
   200,000 contacts re-score within SC-002's times; at most 40 queries a round; rows read are
   counted and match `meta.rows_read`.
4. `npm run test:e2e`: the existing upload, replace and organiser specs pass with the runner on.
   One new case: an organiser's disallowance shows on the public board within 60 s, with no cron
   tick (SC-001).

## On Cloudflare (a throwaway installation, then deleted)

1. **Release A** (inert class): set up a fresh fork with `npm run setup`, and deploy an existing
   installation with `npm run deploy`. Both pass, `doctor` shows "idle", and the data fingerprint is
   unchanged.
2. **Release B** (the feature), deployed onto both.
   - Queue a 20,000-contact re-score. It finishes within 1 minute.
   - `scoring_runner` log lines show the rounds, with `cpuMs` for each. Record the heaviest in
     `docs/FREE_TIER_BUDGET.md` (research R10).
3. **Rollback.** `wrangler rollback` from B to A succeeds, and scoring continues through the cron.
   Then:
   - deploy B again;
   - `npm run scoring -- runner off`: the cron scores alone and `doctor` says "switched off";
   - `npm run scoring -- runner on`.
4. Delete both installations.

## Live (after the owner approves each merge, which deploys)

- After release A: `npm run doctor` shows the runner line, idle.
- After release B:
  - make one organiser change and watch the board update within a minute;
  - `npm run doctor` shows "working" then "idle";
  - `npm run scoring -- requests` shows the runner's pace.
