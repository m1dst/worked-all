# ADR-0013: One cron trigger, every five minutes

**Status:** Accepted · **Date:** 2026-12-02 · **Spec:** 005 FR-018, FR-021, SC-005 · **Research:** 005 R8
**Supersedes:** the cadence part of ADR-0007 (hourly, `23 * * * *`). The rest of ADR-0007 stands:
one trigger, at most one heavy step per invocation, each job's own cadence in `job_state`.
**Amended by:** ADR-0041 (2026-12-23): once its scoring runner ships, a Durable Object runs scoring
steps and the cron only kicks it, stepping itself as the fallback. The rest of this ADR stands.

## Context
Feature 005 re-scores contests in bounded steps when reference data or entries change. Each step
gets 10 ms of CPU, of which a cold country-table load can take up to 4.75 ms, leaving about 1,700
contact-contest re-maps. Hourly invocations give about 41,000 re-maps a day: a country-file update
touching a few busy entrants would take days.

## Decision
The single cron becomes `*/5 * * * *` (288 invocations a day). `job_state` keeps 003's cadences
(country check every 6 hours, syncs daily, prune weekly). When no 003 job is due, an invocation runs
one `scoring` step.

## Consequences
- About 500,000 re-maps a day; 005 SC-005 is set to 300,000 within 24 hours. Larger re-scores are
  shown to the organiser, whose local rebuild applies them at once.
- 288 scheduled requests a day are negligible against the Free plan's 100,000.
- Still one of the account's five cron triggers (War Machines uses another).
