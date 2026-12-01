# ADR-0006: Group multiplier

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 002 FR-023 · **Engine version:** 0.2.0

## Context
Worked All Parishes 2023 multiplied a parish's total by 10 once five different contacts had been
made in that parish (research R14). The vocabulary had per-contact multipliers (which depend
only on one QSO) and contest-wide bonuses, but nothing that depends on how many credits a group
of credits has. Constitution III requires such a scheme to be expressed by adding a generic
primitive, never by scheme-specific code.

## Decision
`aggregate.groupMultiplier: { per: dimension[], minCredits, times, label }` on `sum` and `best`
totals. Winning credits are grouped by the values of `per` (e.g. `["entity", "month"]`, meaning one
parish in one month). A group with at least `minCredits` credits has every credit's points
(after per-contact multipliers) multiplied by `times`. It is applied in reduce, before
`times.distinct` and bonuses. It isn't allowed on `count` totals, where points play no part.

## Consequences
- Still order-independent (it depends only on the set of winning credits) and incremental
  (map is unchanged; the extra dimensions are carried on credits).
- The rules page says "{label}: once you have {minCredits} or more credits for the same {per…},
  their points are multiplied by {times}."
- Engine version 0.1.0 → 0.2.0. The engine version is part of the compiled-contest cache key, so
  results from different versions are never mixed. `contest@1` gains an optional property, so
  existing documents are unaffected.
