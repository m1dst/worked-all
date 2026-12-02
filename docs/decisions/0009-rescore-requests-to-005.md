# ADR-0009: Reference-data changes request re-scoring; feature 005 does it

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 003 FR-004, FR-018 · **Research:** R10

## Context
A country-file or list change must re-score only the affected contacts of open contests that
follow updates. Stored contacts, credits and the scorer belong to feature 005 (uploads and
scoring); duplicating them in 003 would break constitution VI's spirit inside one repository.

## Decision
003 writes `rescore_requests` rows: for the country file `{from, to}` plus the diff's affected
prefixes and exact calls (a cheap pre-filter, `changedCallFilter`, then `resolvesDifferently` to
decide); for a list `{list, revision, values[]}`. 003 also writes the public changelog entry and
records the version applied to each contest. 005 consumes the requests in bounded chunks and marks
them done.

## Consequences
- Until 005 exists, FR-004, FR-018, FR-031 and SC-001 are verified up to the request (traceability
  marks them partial).
- Requests survive crashes and are processed in order; done requests are pruned after 90 days.
