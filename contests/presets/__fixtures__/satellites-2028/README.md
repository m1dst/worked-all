# satellites-2028 fixture

Synthetic logs for `contests/presets/satellites-2028.json` (012 T007); `expected.json` is worked
out by hand. Only satellite contacts (PROP_MODE SAT) count, each satellite (SAT_NAME) once. Every
contact is at 10:00 UTC.

| Entrant | Date | Call | PROP_MODE | SAT_NAME | Counts? |
|---|---|---|---|---|---|
| G0TST | 1 Apr | DL1AAA | SAT | SO-50 | yes |
| G0TST | 2 Apr | F5AAA | SAT | RS-44 | yes |
| G0TST | 3 Apr | EA1AAA | SAT | SO-50 | no: SO-50 already worked |
| G0TST | 4 Apr | I1AAA | SAT | (none) | no: no satellite name |
| G0TST | 5 Apr | G4AAA | (none) | | no: not via satellite |
| M0KYB | 10 Apr | PA1AAA | SAT | AO-91 | yes |
| G4AND | 11 Apr | G4ZZZ | (none) | | no: not via satellite |

- G0TST **2** (reached 2 April); M0KYB **1**; G4AND **0**.
- Winner: G0TST, M0KYB; 3rd not awarded.
