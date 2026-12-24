# ADR-0043: An account's approved callsigns are one identity

**Status:** Accepted · **Date:** 2026-12-24 · **Spec:** 040 · **Research:** 040 R1–R14

## Context

An account has one primary callsign and any number of approved aliases (spec 004). Until 040
the primary was fixed at registration, and only the primary signed in or counted on club lists.
Licence upgrades break that: someone registers as 2E0WHQ, gets M9WHQ approved as an alias, and
then wants M9WHQ shown on the boards. The only way round it was a new account, which loses their
entries, contacts and history.

The owner decided on 2026-12-24 that any approved callsign signs in with the account's one key,
and that a list entry under any approved callsign counts for eligibility and group.

## Decision

- **The person is the account; the callsigns are theirs.** Every approved callsign, primary or
  alias, signs in with the account's one key (radio-kit v0.12.0, `AuthPolicy.signInWithAliases`)
  and counts on club lists and shipped lists (`entries/context.ts`, research R5). A revoked,
  requested or rejected callsign counts for nothing.
- **The primary is the one shown.** The entrant, or an organiser with a reason, makes an approved
  alias the primary; the old primary becomes an approved alias in the same guarded batch
  (`entrants/primary.ts`). The boards, entrant page and Year on the Air show the new primary
  within a minute. An entrant may switch once a day; an organiser is not limited.
- **The group follows the primary.** When an entrant's callsigns are on lists with different
  groups, the primary's entry decides, then the aliases alphabetically, before the order of the
  lists in the rule. The group stored on an entry is not re-derived by a switch.
- **Published results keep their callsign.** A final or published contest shows the callsign it
  was published with, adjustments included. Old entrant links redirect to the new primary.
- **What stays fixed.** The callsign registered with is kept in `player_identity` and never
  changes. It is the fingerprint base for records with no station callsign, so re-uploading a log
  after a switch does not count contacts twice, and the device's QRZ keys are kept under it.
- **The change is public.** The first scheduled run after the deploy re-scores every open, closed
  or judging contest once, and each contest's changelog says lists now count other callsigns,
  with how many entrants' totals changed (research R6).

## Consequences

- One additive migration (0026): `player_identity` and `account_notices`. It adds no rows to
  existing tables, so restoring a pre-040 backup still verifies.
- The rules engine is unchanged and keeps its version: membership reaches it through
  `EntrantContext.lists`, filled from every held callsign. A full rebuild still equals incremental
  scoring.
- A worked station's membership (`isMember` on the worked call) still checks the call as logged.
  Clubs list the callsigns they mean.
- An organiser can find an account under any of its callsigns, on the site and in the CLI.

## Alternatives considered

- **Primary-only lists**: an upgraded member would drop off the club list until the club updated
  it, and could lose their group mid-contest.
- **A new account for the new callsign**: loses entries, contacts and history, and splits one
  person across two places on the boards.
- **Teaching the engine about aliases**: needs an alias map in reference data and an engine
  version bump, which would show every stored score, including final contests, as different.
- **Rewriting stored list values to the primary**: loses which callsign the club actually listed.
