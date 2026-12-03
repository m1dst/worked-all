# Contract: engine (011)

All additions are pure and deterministic (constitution IV). `ENGINE_VERSION` 0.6.0.

```ts
// Cards (research R3)
bingoMembers(cc: CompiledContest): string[]           // the valid set, sorted canonically: frozen with the seed
bingoCard(members: readonly string[], cc: CompiledContest, seed: string, callsign: string): string[]   // size² targets, 'FREE' where free
cardLines(card: readonly string[], marked: ReadonlySet<string>, size: number, diagonals: boolean): CardLine[]
type CardLine = { kind: 'row' | 'column' | 'diagonal'; index: number }    // diagonal 0 = ↘, 1 = ↙
CARD_FREE = 'FREE'

// Context
EntrantContext.card?: string[]

// Map: for a Bingo contest the card replaces the valid-set check: an entity on context.card counts
// (even if a later update removed it from the set); otherwise { ok: false, code: 'NOT_ON_CARD' }.
// ENTITY_UNKNOWN still comes first. A leaderboard's own override beats its segment's. Per-segment rules: the contact's segment's rule set applies,
// and credits of a segment with rules carry dims.segment and key on it.

// Reduce
aggregate { kind: 'bingo' }:
  squares  = positions whose target has a winning credit, plus FREE once at least one is marked
             (nothing marked scores 0, like every other aggregate with no credits)
  lines    = cardLines(...)
  total    = squares × square + lines × line + (all marked ? fullHouse : 0)
  breakdown = { squares, lines, fullHouse: 0 | 1 }
  completedAt = time the last square of the full house was first marked (else absent)
aggregate { kind: 'segments', combine: 'sum' | 'entered' }:
  per segment: reduce its credits with that segment's aggregate and bonuses
  total = Σ segment totals | number of segments with total > 0
  breakdown = { <segmentId>: segment total }

// Explain
NOT_ON_CARD message: "<target> isn't on your card."
Bingo counted message adds: "marks Row r, Column c" (and "completes Row r" when it does).

// Rules text (renderRules)
Per-segment contests: one "What counts in <segment title>" section per segment with rules.
Bingo contests: a "Your card" section (size, free centre, lines, points, full house, fairness:
"Cards are made from a secret seed fixed when the contest is published; its fingerprint is shown
below and the seed is revealed when uploads close.").
```

Every existing preset's results and rules text are unchanged (golden tests).
