# ADR-0014: Keep winning credits only; rebuild with chunked scoring jobs

**Status:** Accepted · **Date:** 2026-12-02 · **Spec:** 005 FR-011, FR-012, FR-018, FR-020 · **Research:** 005 R5, R6, R7

## Context
Scores must equal a full rebuild whatever the upload order (constitution IV), within 10 ms of CPU
and ~100,000 rows written a day. Storing every candidate credit would write thousands of rows per
upload batch. Some changes remove credits (a replaced log, a country-file change, a revoked alias),
which can't be done incrementally without every candidate.

## Decision
- `credits` keeps, per contest, leaderboard, entrant and key, only the winning contact (earliest,
  then fingerprint). An upload batch upserts winners with one `json_each` statement per contest
  whose update only takes an earlier candidate. Merging is commutative, so any order or split gives
  the rebuild's result.
- Totals are reduced in a separate, idempotent `finish` call per contest; ranks are computed when
  read (`rankBoard`).
- Anything that can remove a credit becomes a **scoring job** that rebuilds one entrant's contest
  from their stored contacts in steps of up to 1,000 contacts. The winners so far are kept in the
  job's one row, so each step writes one row; the last step applies only the differences.
- Re-score requests from 003/004 are turned into jobs by bounded SQL scans (prefixes, exact calls,
  list values), over-matching rather than missing.
- The organiser's `npm run scoring -- rebuild` recomputes a contest in Node and compares it byte
  for byte.

## Consequences
- Upload batches write only new or improved winners.
- A rebuild's rows written are about one per changed credit, plus one per step.
- Results during a job show the previous total until its last step.
