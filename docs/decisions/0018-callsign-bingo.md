# ADR-0018: Callsign Bingo cards come from a secret seed, frozen at publish and revealed when uploads close

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 011 FR-007–FR-019 · **Research:** 011 R3–R8, R11

## Context
WORKED_ALL_SPEC §6 lists "Callsign Bingo": every entrant has their own card of targets. Cards
must be fair and checkable. Nobody, the organisers included, may choose or predict a card. Anyone
must be able to recompute every card afterwards. And no card may change once the contest is
running. Constitution IV allows randomness only from an injected, deterministic seed.

## Decision
- **The card** is a pure function. `bingoCard(members, contest, seed, callsign)` shuffles the
  sorted draw set with radio-kit's PRNG, seeded by:

  ```
  worked-all-bingo|<id>|<seed>|<CALLSIGN>|<definition key>
  ```

  - The PRNG is cyrb128 → xoshiro128**, re-derived from War Machines with its pinned vector.
  - The first size² targets (size² − 1 with a free centre) fill the card row by row.
  - The definition key is a hash of the `bingo` block and the entity. A title or text change
    keeps every card.
- **The seed** is created once, when the contest is first published, in the publish batch:
  - it is 32 hex characters from the platform's secure random source;
  - it is stored with the frozen draw set and a fingerprint,
    `SHA-256("worked-all-bingo-seed|<id>|<seed>|<members JSON>")`, in `contest_seeds`;
  - the table refuses updates.

  The fingerprint is public from publication. The seed is public once uploads close. Cached
  public responses carry a "revealed" flag in their version, so the first request after the close
  shows it.
- **Cards** are stored once per entrant on first need (`bingo_cards`). This is a cache for display
  and verification: a card can always be recomputed from the frozen members, whatever the country
  file or a list holds later.
- **Scoring:** the card replaces the valid-set check (`NOT_ON_CARD`).
  - Score: squares × points + lines × points + a full-house bonus. Lines are rows, columns and
    optionally both diagonals.
  - The free square counts only alongside a real mark, so an entrant with no contacts scores
    nothing (found while hand-computing the `bingo-2028` fixture).
  - `firstToComplete` rewards the earliest full house.
- **Privacy:** a public card shows each target and, when marked, only the band. The entrant's own
  card (`/me/contests/:id/card`) adds the call and time.
- **Amendments** that change the card definition or the entity, or add or remove Bingo, are
  refused: they would change every card.
- **Previews and the playground** draw with `PREVIEW-SEED`, never stored, and say the real cards
  will differ.
- **Verification:** `/contests/:id/cards` lets anyone check the fingerprint and draw any card in
  their browser. `npm run admin -- contest cards <id> --verify` recomputes every stored card.

## Alternatives rejected
- **The organiser chooses or uploads cards:** they can't be checked, and they invite favouritism.
- **A seed from the contest id or the date:** it's predictable, and anyone could compute cards
  before the start.
- **A fresh draw per request:** a country-file or list change would change cards mid-contest.
- **Revealing the seed at publication:** the cards would be known before the contest, and cards
  are public anyway. Keeping the seed secret until the close stops anyone computing a rival's card
  and planning around it.

## Consequences
- **Migration 0007** adds `contest_seeds` and `bingo_cards`. Account deletion deletes the
  entrant's cards itself.
- **A Bingo contest with no seed** (BINGO_SEED_MISSING) can't draw cards. `admin status` says so,
  and registering it again with its status creates the seed.
- **`bingo-2028`** is a preset whose fixture cards were checked twice, independently of the engine:
  a separate Python implementation, and War Machines' own PRNG.
