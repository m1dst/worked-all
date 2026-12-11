# scrabble-2026 fixture

Synthetic logs for `contests/presets/scrabble-2026.json` (023 T018). `expected.json` is worked out
by hand from the tables below, never generated from engine output (constitution VIII). Every call
is synthetic.

Entrants: G0TST and M0KYB are on `lists/members.json` (SWINDON); G4AND is on `lists/invited.json`
(ANDOVER). 1 January 2026 was a Thursday.

## Letter values used

| Call | Letters | Value |
|---|---|---|
| K1ABC | K 5 + 1 + A 1 + B 3 + C 3 | 13 |
| W1AW | W 4 + 1 + A 1 + W 4 | 10 |
| G4ABC/P | G 2 + 4 + A 1 + B 3 + C 3 + P 3 (the / scores nothing) | 16 |
| DL1ABC | D 2 + L 1 + 1 + A 1 + B 3 + C 3 | 11 |
| VK2XX | V 4 + K 5 + 2 + X 8 + X 8 | 27 |
| F5XYZ | F 4 + 5 + X 8 + Y 4 + Z 10 | 31 |
| QZ1X | Q 10 + Z 10 + 1 + X 8 | 29 |
| JA1QZ | J 8 + A 1 + 1 + Q 10 + Z 10 | 30 |
| AA1A | A 1 + A 1 + 1 + A 1 | 4 |

## G0TST: the bonuses, the earliest-wins trap, /P, a month with nothing, the boundary

| Month | Contact (UTC) | Bonus | Value | Month's best |
|---|---|---|---|---|
| Jan | K1ABC, Mon 5th 12:00 | none | 13 | |
| Jan | K1ABC again, Fri 9th 17:10 | ×3 (Friday at five) | 39 | **39**: the same call, later and bonused, still counts (the slot is the minute) |
| Jan | W1AW, Tue 20th 09:00 | ×2 (09:00) | 20 | |
| Feb | G4ABC/P, 3rd 10:00 | none | 16 | |
| Feb | DL1ABC, 14th 10:00 | ×2 (the 14th) | 22 | **22** |
| Mar | nothing | | | no score |
| Apr | VK2XX, Sun 5th 08:00 | ×2 (the first Sunday) | 54 | **54** |
| Oct | F5XYZ, 31st 00:00 | ×2 (the 31st) and ×3 (midnight): only the largest | 93 | **93** (not ×6) |
| Nov | QZ1X, 30th 23:59 | ×3 (the 30th) | 87 | **87** |
| — | JA1QZ, 1 December 00:00 | | | outside the contest (the end is exclusive) |

The year: 39 + 22 + 54 + 93 + 87 = **295**, from 8 credits (JA1QZ doesn't count) and 7 different
callsigns (K1ABC twice is one).

## G4AND: ties G0TST in January

| Month | Contact (UTC) | Bonus | Value | Month's best |
|---|---|---|---|---|
| Jan | QZ1X, Sat 10th 10:00 | none | 29 | |
| Jan | K1ABC, Fri 16th 17:30 | ×3 (Friday at five) | 39 | **39**, level with G0TST: both are January winners |
| Feb | JA1QZ, 28th 10:00 | ×3 (the 28th) | 90 | **90** |

The year: 39 + 90 = **129**, from 3 credits and 3 callsigns.

## M0KYB: ties G4AND on the year

| Month | Contact (UTC) | Bonus | Value | Month's best |
|---|---|---|---|---|
| May | QZ1X, 13th 10:13 | ×3 (minute 13 is divisible by 13) | 87 | **87** |
| Jun | AA1A, 10th 12:00 | ×3 (noon) | 12 | |
| Jun | DL1ABC, 21st 10:00 | ×2 (the 21st) | 22 | **22** |
| Jul | W1AW, 7th 07:07 | ×2 (a 7 in the hour; not the 4th) | 20 | **20** |

The year: 87 + 22 + 20 = **129**, from 4 credits and 4 callsigns.

## Standings and awards

- **The year:** G0TST 295 (1st); G4AND and M0KYB 129, joint 2nd (`tieBreak: ["score:desc"]`).
- **Each month:** the highest month's best wins; equal scores share the place, so January has two
  winners. March, August and September have no score, so no winner.
- **Reached at:** a month's time is its best credit's; the year's is the latest month's.
- **Breakdown:** the year board's breakdown is each month's score.
