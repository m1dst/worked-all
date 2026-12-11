# ADR-0027: Unofficial fun awards outside the rules document

**Status:** Accepted · **Date:** 2026-12-11 · **Spec:** 026 · **Research:** 026 R1–R12

## Context

The owner wants light-hearted, unofficial awards: the most contacts, the longest contact, the most
days on air, and so on. They go alongside each contest's official results and certificates. The
first use is Scrabble 2026, re-run from members' logs (025).

Constitution III says a contest's awards derive from its rules document, and Constitution V freezes
that document when the contest opens. Scrabble 2026's rules were frozen long before the request,
so fun awards declared in rules documents could never apply to it, or to any contest already
published.

## Decision

- **Outside the rules:** fun awards are an organiser's per-contest choice, recorded in
  `fun_award_settings` with a reason and audited as `results.fun`. They are not in the rules
  document and change no score, place or official award. Constitution 1.1.2 clarifies Principle
  III to allow this (owner decision 2026-12-11, spec 026 Q1 = A).
- **A closed list of 17 kinds** lives in the engine (`packages/rules-engine/src/fun/kinds.ts`).
  - Each kind has a measure, a data rule and a figure template.
  - A kind applies wherever its data rule holds. For example, Wordsmith needs a letter-value
    board, Island Hopper needs IOTA references and Club Spirit needs a members list.
  - There are no contest-specific code paths.
- **Computed by the engine:** `funAwards()` is pure.
  - It measures the contacts that count, meaning those in the window, not excluded and giving at
    least one candidate credit, and their credits.
  - It uses the existing field registry, through the new `enrichFields`, for the fields a
    contest's own rules don't need.
  - Its output is deterministic, with ties listed by callsign.
- **Ties** are compared on the rounded value the figure line shows, and give joint winners. There
  is no tie-break.
- **Fixed with the results:**
  - `buildRevision` works them out when finalising and correcting;
  - they are stored per revision in `fun_award_results`;
  - after that they are never updated, and once a contest is final its settings can't change.
- **Certificates** share the `certificates` table as `kind = 'fun'`, with `award_id` set to the
  kind and place 1. One verification route, one reference space and the existing supersession
  rules cover them.
- **Only on the organiser's computer:** working fun awards out reads every contact in the contest,
  which can't fit in a free-plan request. The preview and finalising run in the `results` commands.

## Consequences

- Any contest, past or future, can have fun awards without touching its frozen rules.
- Fun awards can't be declared in a rules document. A future "declared" form would need a schema
  change and a new ADR.
- Adding a kind is an engine change: the closed list, tests, and a note in `docs/results.md`.
- The `certificates` CHECK is rebuilt in migration 0013.
