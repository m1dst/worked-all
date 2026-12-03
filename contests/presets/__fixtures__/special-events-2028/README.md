# special-events-2028 fixture

Synthetic logs for `contests/presets/special-events-2028.json` (012 T008); `expected.json` is
worked out by hand. A contact counts when the worked call is a UK special-event call (GB followed
by a digit) and the station is in the UK or Crown Dependencies (the synthetic country file has
England, Scotland, Wales and Northern Ireland); each callsign counts once, as logged.

| Entrant | Date | Call | Counts? |
|---|---|---|---|
| G0TST | 1 Aug | GB2RS | yes |
| G0TST | 2 Aug | GB1ABC | yes |
| G0TST | 3 Aug | GB2RS | no: already worked |
| G0TST | 4 Aug | G4AAA | no: not a special-event call |
| G0TST | 5 Aug | GB60ATG | yes |
| M0KYB | 10 Aug | GB3XYZ/P | yes (the call as logged) |
| G4AND | 11 Aug | TM0ABC | no: not a GB special-event call |

- G0TST **3** (reached 5 August); M0KYB **1**; G4AND **0**.
- Winner: G0TST, M0KYB; 3rd not awarded.
