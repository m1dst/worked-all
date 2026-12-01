# ADR-0003: Scoring is map (per QSO) then reduce (per entrant) over credits

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 002 (research R2–R4)

## Context
Year-long contests can receive tens of thousands of QSOs per entrant. The Free plan allows 10 ms
of CPU per request (constitution I), so re-scoring whole logs on each upload is not possible.

## Decision
`mapQso` turns one QSO into at most one candidate credit per leaderboard, using only that QSO, the
compiled rules and reference data. Candidates merge with a commutative "earliest wins" rule
(`qsoAt`, then fingerprint). `reduceBoard` combines an entrant's winning credits into a score.
Storage keeps every candidate, so a replace-mode deletion can promote the next-earliest one.

## Consequences
Incremental scoring equals a full rebuild for any partition or order of uploads, which is proven
by property tests. Multipliers live in map; bonuses in reduce; contest-wide bonuses in rank.
