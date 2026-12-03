# fields-2028 fixture

Synthetic logs for `contests/presets/fields-2028.json` (012 T006); `expected.json` is worked out
by hand. The field is the first two characters of GRIDSQUARE; each field counts once. The
"All 324 fields" bonus can't be reached in a fixture; a test-only document with four fields shows
it firing (`scheme-library.test.ts`). Every contact is at 10:00 UTC.

| Entrant | Date | Call | GRIDSQUARE | Field | Counts? |
|---|---|---|---|---|---|
| G0TST | 1 Mar | G4AAA | IO91 | IO | yes |
| G0TST | 2 Mar | F5AAA | JN18 | JN | yes |
| G0TST | 3 Mar | DL1AAA | JO31WM | JO | yes |
| G0TST | 4 Mar | G4BBB | IO92 | IO | no: IO already worked |
| G0TST | 5 Mar | PY2AAA | (none) | | no: no locator |
| M0KYB | 10 Mar | K1AAA | FN42 | FN | yes |
| G4AND | 12 Mar | JA1AAA | PM95 | PM | yes |

- G0TST **3** (reached 3 March); M0KYB **1** (10 March); G4AND **1** (12 March).
- M0KYB and G4AND tie on 1; M0KYB reached it first, so M0KYB is 2nd and G4AND 3rd.
- Winner: G0TST, M0KYB, G4AND.
