# ADR-0026: Sign-in limits never lock out the owner; rate limits count atomically

**Status:** Accepted · **Date:** 2026-12-08 · **Spec:** 004 SC-008 (amended) · **Kit:** radio-kit, after 0.2.0

## Context
A security review on 2026-12-08 tested a production-mode Worker locally and found two weaknesses
in radio-kit's limits.

- **Lockout.** The kit checked the per-callsign failure limit (20 an hour) before looking at the
  key. After 20 wrong keys for a callsign, sent from any address, its owner's correct key got
  `RATE_LIMITED` for the rest of the hour, and a stranger could repeat this every hour. Recovery
  codes had the same problem.
- **Race.** `consumeLimit` read the count, then increased it. All 60 of a parallel burst of
  sign-in attempts were checked; none was refused.

SC-008 promised "at most 20 keys per callsign per hour, so guessing a key is infeasible". Keys and
recovery codes have 130 random bits, so the cap was never what made guessing infeasible; it is
the entropy.

## Decision
- **Failures only, after the check (radio-kit).** The per-callsign limit counts wrong keys after
  they are checked, so a correct key always signs in. Past the limit, a wrong key gets
  `RATE_LIMITED` with `Retry-After` instead of `INVALID_CREDENTIALS`. The same rule applies to
  recovery codes.
- **Per address, up front (radio-kit).** Every sign-in attempt from a client address is counted
  before its key is checked (30 an hour). It is given back when the key is right, so a club
  sharing one address isn't penalised for correct sign-ins.
- **Atomic (radio-kit).** `consumeLimit` counts and checks in one statement
  (`INSERT … ON CONFLICT … RETURNING count`), for every limit that uses it: registration,
  uploads, entrant and organiser writes.
- **SC-008 is reworded:** past 20 wrong keys an hour for a callsign, wrong keys are refused with a
  retry time; the right key still signs in; one address can make at most 30 attempts an hour.

## Consequences
- An attacker using many addresses can now have more than 20 keys an hour checked for one
  callsign. That is acceptable: with 130-bit keys, any rate the platform could serve leaves
  guessing infeasible.
- Refused attempts now count within their window, where the old check-then-increment skipped
  them. The windows are one hour, so this has no lasting effect.
- War Machines takes the same kit change when it moves to the new tag; its limits keep their
  values.
