# kilometre-2028 fixture

Synthetic logs for `contests/presets/kilometre-2028.json` (012 T012); `expected.json` is worked
out by hand. Each station (base call) counts once, for the distance between the centres of the two
locators; contacts without both GRIDSQUARE and MY_GRIDSQUARE don't count. Distances were computed
by a separate script, independent of the engine: great-circle (haversine) between square centres,
Earth radius 6,371 km, rounded to the nearest kilometre.

| Entrant | Date | Call | From → to | km | Counts? |
|---|---|---|---|---|---|
| G0TST | 1 Sep | ZL1AAA | IO91 → RF64 | 18,173 | yes |
| G0TST | 2 Sep | VK2AAA | IO91 → QF56 | 17,003 | yes |
| G0TST | 3 Sep | P29AA | IO91 → QI30 | 14,514 | yes |
| G0TST | 4 Sep | ZL1AAA/P | IO91 → RF64 | | no: ZL1AAA already counted |
| G0TST | 5 Sep | JA1AAA | ? → PM95 | | no: no MY_GRIDSQUARE |
| M0KYB | 10 Sep | DL1AAA | IO91 → JO31 | 553 | yes |
| M0KYB | 11 Sep | F5AAA | IO91 → JN18 | 439 | yes |
| G4AND | 12 Sep | K1AAA | IO80 → FN42 | 5,094 | yes |
| G4AND | 13 Sep | W1AAA | ? → FN31 | | no: no MY_GRIDSQUARE |

- G0TST **49,690 km** (past 40,075 km on 3 September); G4AND **5,094**; M0KYB **992**.
- Round the World: 1st G0TST; places 2–10 not awarded (nobody else reached 40,075 km).
- Winner: G0TST, G4AND, M0KYB.
