# ADR-0011: Shared sign-in from radio-kit, with a per-product policy

**Status:** Accepted · **Date:** 2026-12-02 · **Spec:** 004 FR-001–FR-011, FR-031–FR-033 · **Research:** R1, R2, R3, R6

## Context
Constitution VI requires access-key sign-in and HTTP plumbing to live once, in `@sdarc/radio-kit`.
001 planned the extraction from War Machines (US3/US4) but it had not happened when Worked All
needed entrants. War Machines and Worked All legitimately differ in registration modes, rate
limits, where the human check applies, and their audit tables.

## Decision
- Pull 001's `auth`, `http` and `web` extraction forward into the **local** kit (as 003 did for the
  country-file updater). War Machines' adoption stays in 001 behind the owner's approval.
- `createAuth(identity, policy)`: the `ProductIdentity` (001 contract) fixes key prefix, crypto
  domains, cookie name and salts; the `AuthPolicy` supplies rate limits, `mayRegister`, which
  actions need Turnstile, callsign validation, and an `audit` statement builder that receives facts
  (player id, callsign, action) so each product formats its own audit row.
- Formats are War Machines' (130-bit Crockford keys and codes, `sha256:` domain-separated verifiers,
  `__Host-` cookie, 30-day absolute sessions), pinned by golden tests against War Machines' code.
- `audit_log` is no longer a kit-required table; `credentials.created_by` keeps the kit's values.
- Worked All keeps a deleted entrant's callsign reserved (status `deleted`), unlike War Machines'
  rename; restoring is the organiser's `recovery issue`.

## Consequences
- War Machines' behaviour is unchanged when it adopts the kit with its own policy.
- Worked All: `lists` registration mode by default, 20 failed sign-ins per callsign per hour,
  Turnstile on registration and recovery when configured.
