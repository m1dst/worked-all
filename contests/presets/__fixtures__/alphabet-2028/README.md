# alphabet-2028 fixture

Synthetic logs for `contests/presets/alphabet-2028.json` (012 T014); `expected.json` is worked out
by hand. The letter is the last letter of the worked callsign's suffix (ADR-0019); each letter
counts once per band, and completing A–Z on a band earns 26 bonus points. Every contact is at
10:00 UTC. (A call whose suffix has no letter, such as GB1900, can't be in a fixture log: radio-kit
refuses calls ending in a digit at upload. The engine's own test covers it.)

| Entrant | Dates | Calls | Band | Letters | Counts? |
|---|---|---|---|---|---|
| G0TST | 1–26 Jun | G4AAA … G4AAZ | 20m | A … Z | yes: 26 credits; the alphabet is complete on 26 June |
| G0TST | 27 Jun | G4AAA | 40m | A | yes: a new band |
| G0TST | 28 Jun | G4ABA | 20m | A | no: A already on 20m |
| M0KYB | 1 Jul | G4XYZ/P | 20m | Z | yes (/P ignored) |
| M0KYB | 2 Jul | F/G4XYQ | 20m | Q | yes (F/ ignored) |
| M0KYB | 3 Jul | G4XYQ | 20m | Q | no: Q already on 20m |
| G4AND | 31 Dec 2027 | G4AAA | 20m | A | no: before the contest |

- G0TST: 27 credits + the "Full alphabet (20m)" bonus of 26 = **53**; 26 different letters;
  reached 27 June (the last credit, after the bonus on 26 June).
- M0KYB: **2**, reached 2 July. G4AND: **0**.
- Winner: G0TST, M0KYB; 3rd not awarded.
