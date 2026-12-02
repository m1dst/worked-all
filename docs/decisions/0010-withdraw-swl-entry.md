# ADR-0010: Short-wave listener entry is withdrawn

**Status:** Accepted · **Date:** 2026-12-02 · **Spec:** 004 FR-024, FR-025, SC-012 · **Research:** R9
**Decision:** product decision D12 (WORKED_ALL_SPEC.md §14), superseding the SWL part of D2

## Context
The rules vocabulary (002) let a contest welcome short-wave listeners (`entry.swl`) and let
predicates test an `swl` entrant field; the engine skipped the station check for listeners. Lists
(003) hold valid callsigns only, so a listener could never satisfy a list-based entry rule such as
WAE 2027's "members or invited". The product owner decided that Worked All no longer supports
listener entry (2026-12-02).

## Decision
- Remove `entry.swl` and the `swl` entrant field from the schema, the validator, the compiler, the
  scorer (`map.ts`'s listener exemption), `EntrantContext` and the rules text.
- A document that still uses either fails validation with `ENTRY_SWL_REMOVED`, whose message names
  D12, rather than the generic unknown-field error.
- Bump `ENGINE_VERSION` to 0.4.0 (constitution III). The schema name stays `worked-all/contest@1`:
  nothing has been published or deployed, so there are no stored documents to migrate.
- Remove the field from every preset and fixture; regenerate the JSON Schema and golden rules text.

## Consequences
- Golden scores are unchanged (the fixture logs have no listener entrants; D11 already re-expresses
  old schemes in today's conventions).
- Registration refuses listener identifiers such as SWL1066 as "not a callsign" (004).
- Reintroducing listeners later would be a new, generic primitive with its own ADR.
