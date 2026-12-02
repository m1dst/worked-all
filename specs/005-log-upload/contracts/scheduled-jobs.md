# Contract: Scheduled scoring (005)

This extends 003 `contracts/scheduled-jobs.md`.

## Trigger

- **Cron:** a single cron, `*/5 * * * *` (it was `23 * * * *`; ADR-0013 supersedes the cadence part
  of ADR-0007). `job_state` keeps each job's own cadence:
  - country check every 6 h;
  - members sync daily from 03:00 UTC;
  - invited syncs daily;
  - freeze every run;
  - prune weekly.
- **Dispatcher:**
  - Each invocation runs at most one heavy step.
  - Priority: due 003 jobs first, then `scoring`.
  - `scoring` is due whenever a re-score request is pending or a scoring job is pending or running.

## `scoring` step (one per invocation, ≤ 8 ms CPU)

1. **Re-score requests come first.** The oldest request without a finished scan gets one scan step
   (research R7):
   - `entrant` (alias, group, declaration, restore): create jobs for the player's contests that
     can have results.
   - `entrant` (deletion): delete the player's contacts, exclusions, imports, credits, scores and
     jobs in non-final contests (bounded: 1,000 contacts per step). The request is done when
     nothing remains.
   - `entrant` (withdrawal): done at once.
   - `list`: up to 500 values per step, then create jobs for the affected entrants.
   - `country`: up to 40 prefixes plus up to 500 exact calls per step, then jobs.
2. **Otherwise, a job step.** The oldest `pending`/`running` job maps up to 1,000 contacts
   (500 under load), as research R6 describes.
3. **Finishing requests.** When a request's scan is finished and all its jobs are done:
   - set `rescore_requests.done_at`;
   - for `country` and `list` requests, update the matching `changelog_entries` row (same contest,
     same version or revision) with `detail_json.entrantsChanged` and a sentence:
     "Country file updated to 2027-03-14: 3 entrants' totals changed."

## Budgets and guards

- A step stops early when its CPU timer passes 6 ms (checked between contacts) and saves its
  cursor.
- Steps pause when `usage_daily.rows_written` passes 90,000 for the UTC day.
- Every step logs one JSON line: job, step kind, contacts mapped, rows written, outcome, and no
  personal data.
