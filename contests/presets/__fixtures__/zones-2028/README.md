# zones-2028 fixture

Synthetic logs for `contests/presets/zones-2028.json` (012 T005); `expected.json` is worked out by
hand. Zones come from the synthetic country file, which holds only ten CQ zones (5, 11, 14, 15, 16,
17, 19, 25, 28, 33), so no band can be completed here: the 50-point "All 40 zones" bonus is shown
by a test-only document in `packages/rules-engine/test/unit/scheme-library.test.ts`. Each contact
is at 10:00 UTC; a zone counts once per band.

| Entrant | Date | Call | Band | Zone | Counts? |
|---|---|---|---|---|---|
| G0TST | 5 Jan | DL1AAA | 20m | 14 | yes |
| G0TST | 6 Jan | I1AAA | 20m | 15 | yes |
| G0TST | 7 Jan | F5AAA | 20m | 14 | no: zone 14 already on 20m |
| G0TST | 8 Jan | DL2AAA | 40m | 14 | yes: a new band |
| G0TST | 9 Jan | JA1AAA | 20m | 25 | yes |
| G0TST | 10 Jan | K1AAA | 20m | 5 | yes |
| M0KYB | 1 Feb | PY2AAA | 15m | 11 | yes |
| M0KYB | 2 Feb | UA9AAA | 15m | 17 | yes |
| G4AND | 31 Dec 2027 | DL1AAA | 20m | 14 | no: before the contest |

- G0TST: **5** points from 5 credits, 4 different zones (14, 15, 25, 5); reached 10 January.
- M0KYB: **2**, reached 2 February. G4AND: **0**.
- Standings: G0TST, M0KYB, G4AND. Winner: 1st G0TST, 2nd M0KYB; 3rd not awarded (G4AND is below
  the minimum of 1).
