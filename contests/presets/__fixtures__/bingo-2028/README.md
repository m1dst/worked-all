# bingo-2028 fixture

Synthetic logs for `contests/presets/bingo-2028.json` (011 T018). `expected.json` is worked out by
hand below, never generated from engine output (constitution VIII).

## The cards (`cards.expected.json`)

`seed.txt` is the fixture seed. Each card draws from the 34 prefix initials, sorted (`1`–`9`, then
`A`–`Z` without `Q`). The draw is a Fisher–Yates shuffle of that list by xoshiro128** seeded with
cyrb128 of:

```
worked-all-bingo|bingo-2028|<seed>|<CALLSIGN>|<definition key>
```

The definition key is cyrb53 of the canonical JSON of `{ bingo, entity }`, which is
`1d02fccecfb12d` for this preset. The first 24 drawn targets fill the card row by row, with `FREE`
inserted at the centre (position 13).

The cards were checked twice, independently of the engine:

1. **Python:** a separate implementation of cyrb53, cyrb128, xoshiro128** and the shuffle. It
   reproduces War Machines' pinned vector for `"war-machines"` (3889679457, 1963856781,
   1857022067, 2331524593) and gave the same definition key.
2. **War Machines' own PRNG:** `WarMachines/packages/game-engine/src/prng.ts`, imported read-only,
   gave the same cards.

The engine's `bingoCard` agrees with both, and `test/unit/bingo-card.test.ts` pins it to this file.

```
G0TST              M0KYB              G4AND
A R Z F H          G 2 E N Y          A E S X 3
N W D T 7          V P W K B          7 D P F 5
U 9 · M X          I H · Z D          6 4 · H R
C 2 I J 8          3 6 9 R S          K V L J W
B V E P S          T C J L 7          C 8 I U 1
```

`·` is the free square. Fixture calls are `<initial>A1ABC`, whose CQ WPX prefix `<initial>A1`
starts with the initial.

## Working

Scoring: 1 per marked square, 5 per line (5 rows, 5 columns, 2 diagonals), 25 for a full house.
The free square counts once anything is marked. Every contact is at 10:00 UTC.

- **G0TST (Swindon): a full house.**
  - 1–24 February: one contact per target, in card order. That's 24 credits and 24 entities.
  - 25 February: AA1ABC again, a duplicate with no credit. 26 February: KA1ABC, but K isn't on
    the card.
  - Squares 25 (24 plus the free square), lines 12, full house 1: 25 + 60 + 25 = **110**.
  - Reached 24 February, when the last square was marked.
  - It's the only full house, so the "First full house" bonus (+10) applies on ranking. It changes
    no place.
- **M0KYB (Swindon): Row 3 and one more square.**
  - 1–4 March: I, H, Z and D. With the free square they complete Row 3 (I H · Z D).
  - 5 March: G, the top-left square. Column 1 (G V I 3 T) and Diagonal ↘ (G P · R 7) aren't
    complete.
  - 6 March: AA1ABC, but A isn't on the card.
  - Squares 6 (5 plus the free square), lines 1: 6 + 5 = **11**, from 5 credits and 5 entities.
    Reached 5 March.
- **G4AND (Andover): nothing.**
  - 31 December 2027: AA1ABC, before the contest.
  - 1 April 2028: BA1ABC, but B isn't on the card.
  - No credits, so the free square doesn't count: squares 0, total **0**, no reached time.

## Standings and awards

- **Overall:** G0TST, M0KYB, G4AND.
- **Swindon:** G0TST, M0KYB.
- **Andover:** G4AND.
- **Awards:**
  - Champion: 1st G0TST, 2nd M0KYB. 3rd is vacant, because G4AND's 0 is below the minimum of 1.
  - Swindon winner: G0TST.
  - Andover winner: vacant, for the same reason. Before the free-square rule (it counts only
    alongside a real mark), G4AND would have won it with no contacts at all.
