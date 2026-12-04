# ADR-0001: Worked All depends on radio-kit

**Status:** Accepted · **Date:** 2026-12-01 (recorded 2026-12-04 by 018) · **Spec:** 001; WORKED_ALL_SPEC §3 · **Kit ADRs:** radio-kit `docs/decisions/0001`–`0005`

## Context
Worked All and War Machines need the same foundations: ADIF parsing, ham radio rules, DXCC
lookups, access keys and sessions, HTTP plumbing, the upload protocol, web plumbing and the
organiser's tools. Constitution VI requires one shared copy, released with a version and adopted
deliberately.

## Decision
- Worked All uses `@sdarc/radio-kit` for every foundation the kit holds, and keeps only
  product-specific code (the rules engine, contests, the site).
- It depends on a release tag, `github:<owner>/radio-kit#vX.Y.Z`, read with a read-only token in
  CI (ADR-0020). Until the owner releases the kit, it links the sibling folder
  (`file:../radio-kit`), a recorded exception; CI checks the kit out beside the repository.
- Three checks hold this in place:
  - `check:kit-link`: no switch back to a folder link once a tag is adopted (009);
  - `check:kit-pin`: the dependency is an exact tag the lock file pins to a full commit (018;
    local mode until the tag, then strict);
  - `check:no-duplicates`: no second copy of the kit's code (018).

## Consequences
- A kit fix reaches Worked All only through a tag, a lock-file change and review.
- Worked All's tools refuse an installation record or a database that belongs to another product
  (the kit's installation guards, 018).

## Alternatives
- Copying the foundations: two copies drift, and every fix is made twice.
- A registry package: needs an npm organisation and token; tags were chosen (D5).
