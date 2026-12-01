# wae-core fixture (002 T025)

Worked All Europe rules (one point per European country, per band, per mode group) against
hand-designed logs. Expected results in `expected.json` were **computed by hand** from the table
below, not produced by the engine.

## G0TST: 15 credits, 13 countries (CW 5 · Data 4 · Voice 6)

| # | Contact | Outcome |
|---|---|---|
| 1 | DL1ABC 2027-03-04 14:02 20m CW | Already credited by #25 |
| 2 | DK2XY 20m FT8 | **DL · 20m · Data** |
| 3 | DF9QR 40m SSB | **DL · 40m · Voice** |
| 4 | DJ5MN 20m CW | Already credited by #25 |
| 5 | IT9ABC 20m CW | **Sicily (CQ/WAE-only, D9) · 20m · CW** |
| 6 | I2XYZ 20m CW | **Italy · 20m · CW** |
| 7 | GM3ZET 2m FM | **Shetland (exact-call entry) · 2m · Voice** |
| 8 | MW0ABC 2m DIGITALVOICE/DMR | **Wales · 2m · Voice** (digital voice is Voice, D10) |
| 9 | UA9ABC 20m CW | Not counted: Asiatic Russia is not in Europe |
| 10 | ZZ9ZZ 20m CW | Not counted: unknown country |
| 11 | EA8ABC 15m SSB | Not counted: Canary Islands are in Africa |
| 12 | F5VKT 2026-12-31 23:59:59 | Not counted: before the start |
| 13 | F5VKT 2027-12-01 00:00 | Not counted: the end is exclusive |
| 14 | F5VKT 2027-01-01 00:00 40m CW | **France · 40m · CW** (start is inclusive) |
| 15 | ON4ABC 6m FT8 | **Belgium · 6m · Data** |
| 16 | OE1ABC 6m FT8 | **Austria · 6m · Data** |
| 17 | SP2XYZ as G8SRC (operator G0TST) | Not counted: G8SRC is an excluded station |
| 18 | PA0ABC 2m FM via repeater | **Netherlands · 2m · Voice** (repeaters allowed) |
| 19 | OK1ABC as M1T (operator G0TST) | **Czech Republic · 10m · Voice** (operator credit) |
| 20 | EI2ABC 20m FT8 | **Ireland · 20m · Data** |
| 21 | G4OED 2m FM | **England · 2m · Voice** |
| 22 | 2E0ABC 2m FM | Already credited by #21 |
| 23 | GM4ABC 2027-07-01 10:00 20m CW | **Scotland · 20m · CW**, the last credit, so `reachedAt` |
| 24 | GM4XYZ 20m CW | Already credited by #23 |
| 25 | DL1ABC 2027-02-01 10:00 20m CW | **DL · 20m · CW** (earliest, wins over #1 and #4) |

## M0KYB: 1 credit

DL1ABC 20m CW (credit), DL2XYZ 20m CW (already credited).
