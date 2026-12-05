# scrabble-template fixture

Synthetic log for `contests/presets/scrabble-template.json` (023 T050), the Scrabble game for future
years. Its secret bonuses are still to be drawn (`commitments` is empty), so this fixture scores the
letter values and the best contact per month only. `expected.json` is worked out by hand from the
table below, never generated from engine output (constitution VIII).

| Month | Contact (UTC) | Value | Month's best |
|---|---|---|---|
| Jan | K1ABC, 5th 12:00 | K 5 + 1 + A 1 + B 3 + C 3 = 13 | |
| Jan | QZ1X, 6th 12:00 | Q 10 + Z 10 + 1 + X 8 = 29 | **29** |
| Mar | G4ABC/P, 3rd 12:00 | G 2 + 4 + A 1 + B 3 + C 3 + P 3 = 16 | **16** |

The year: 29 + 16 = **45**, from 3 credits and 3 callsigns. G0TST is the only entrant, so they win
the year, January and March; the other months have no winner. A month's time is its best
credit's; the year's is the latest month's; the year board's breakdown is each month's score.
