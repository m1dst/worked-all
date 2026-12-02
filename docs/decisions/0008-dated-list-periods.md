# ADR-0008: Lists are dated membership periods

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 003 FR-010–FR-018, FR-031 · **Research:** R7, R8, R9

## Context
Contests judge membership at the time of each contact (default) or now. The engine (002) already
evaluates `ListEntry { value, group, validFrom, validTo }`. Lists change daily (the members
sheet) and by organiser overrides, and every result must be reproducible from recorded versions.

## Decision
- `list_periods` rows hold one membership period each: a callsign (and group) from `valid_from`
  to `valid_to` (open while null), with the list revisions that opened and closed it.
- Each applied change bumps `lists.revision`; the engine sees `<name>@<revision>`. Any past
  revision is reconstructed from the periods' `opened_rev`/`closed_rev`.
- Syncs are planned by a pure, idempotent function: desired = (sheet ∪ active additions) − active
  removals; open what is missing, close what is no longer desired. Overrides win over the sheet
  until withdrawn.
- A sync that would close more than 20% of the open periods in the scope it replaces (the whole
  members list; one invited club) is held until the organiser confirms it.

## Consequences
- A normal day writes a handful of rows, not a copy of the list (SC-006).
- Shipped lists are files with their earlier versions in a hash-checked `history`, not rows.
