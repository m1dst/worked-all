# summits-2028 fixture

Synthetic logs for `contests/presets/summits-2028.json` (012); `expected.json` is worked out by hand.
Each summit (SOTA_REF) counts once, from stations in the UK and Crown Dependencies (the
synthetic country file has England, Scotland, Wales and Northern Ireland). Every contact is at
10:00 UTC.

| Entrant | Date | Call | SOTA_REF | Counts? |
|---|---|---|---|---|
| G0TST | 1 May | G4AAA | G/LD-001 | yes |
| G0TST | 2 May | GM4AAA | GM/SS-001 | yes |
| G0TST | 3 May | GW4AAA | GW/NW-001 | yes |
| G0TST | 4 May | G4BBB | G/LD-001 | no: already worked |
| G0TST | 5 May | DL1AAA | DM/NS-001 | no: not a UK station |
| G0TST | 6 May | G4CCC | (none) | no: no summit |
| M0KYB | 10 May | GI4AAA | GI/MM-001 | yes |
| G4AND | 11 May | F5AAA | (abroad) | no: not a UK station |

- G0TST **3** (reached 3 May); M0KYB **1**; G4AND **0**.
- Winner: G0TST, M0KYB; 3rd not awarded.
