# ADR-0007: One cron trigger; the country file is processed in stages

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 003 FR-001–FR-006, FR-050 · **Research:** R1, R2

## Context
The Free plan allows five cron triggers per Cloudflare **account** (a club running War Machines in
the same account already uses one) and 10 ms of CPU per invocation. Parsing the real AD1C file
takes 4.9 ms and compiling it 1.5 ms (Node, VER20261130); diffing two versions needs both tables
loaded (3.3 ms each in workerd). Doing the whole update in one invocation would not fit.

## Decision
- One trigger, `23 * * * *`. Each run freezes contests whose uploads have closed, then runs at most
  one heavy step: country-file stage, country check (every 6 h), members sync (daily, after
  03:00 UTC), one invited club's sync, or prune (weekly). `job_state` remembers what is due.
- The country update is four persisted stages: check (conditional fetch and marker peek), parse
  (parse, sanity check, compile, store), diff (change summary), apply (changelog entries and
  rescore requests for following open contests). Each stage has a workerd CPU gate of 8 ms; a
  stage that cannot meet it is split with a cursor, never skipped.
- The organiser CLI runs the same stages locally with no CPU limit (`refdata country check` /
  `country import`), which is also the fallback.

## Consequences
- A new AD1C file is in use within a few hours of the next 6-hourly check (SC-001 allows 48 h).
- 24 invocations a day, a negligible share of 100,000 requests.
- Every stage is idempotent and resumable: a crash between stages leaves the staging row, and the
  next run continues from it.
