# parks-peaks-2028 fixture

Synthetic logs for `contests/presets/parks-peaks-2028.json` (016). `expected.json` is worked out
by hand (specs/016-parks-and-peaks/contracts/preset.md). Callsigns are synthetic, and the
references are made up in the right formats. A reference counts once, as the first of park
(POTA_REF), WWFF area (WWFF_REF) and summit (SOTA_REF), from stations in the UK and Crown
Dependencies. Each place the entrant activates (MY_POTA_REF, MY_WWFF_REF, MY_SOTA_REF, in that
order) earns 5 points, from one contact that meets the contact rules. Times are 10:00 UTC unless
stated.

**G4AND, a hunter: 6 references, score 6** (reached 9 Feb).

| # | Date | Call | References | Counts? |
|---|---|---|---|---|
| 1 | 1 Feb | GM4AAA | POTA GB-0001 | +1, GB-0001 (park) |
| 2 | 2 Feb | GW4BBB | SOTA GW/NW-001 | +1 (summit) |
| 3 | 3 Feb | GI4CCC | WWFF GIFF-0001 | +1 (WWFF area) |
| 4 | 4 Feb | GM4AAA | POTA gb-0001 | no: already worked (#1) |
| 5 | 5 Feb | G4DDD | POTA GB-0002, WWFF GFF-0002 | +1, GB-0002 (the park comes first) |
| 6 | 6 Feb | G4EEE | WWFF GFF-0002 | +1, GFF-0002 |
| 7 | 7 Feb | DL1ABC | POTA DE-0001 | no: not a UK station |
| 8 | 8 Feb | G4FFF | (none) | no: no reference |
| 9 | 9 Feb | G4GGG | POTA "GB-0003,GB-0004" | +1, GB-0003 (the first of a list) |

**M0KYB, an activator who also hunts: 1 reference and 2 places, score 1 + 10 = 11** (reached 9 Mar).

| # | Date | Own reference | Call | Worked reference | Counts? |
|---|---|---|---|---|---|
| 1 | 1 Mar | MY_POTA_REF GB-0010 | G4AAA | (none) | activation GB-0010 |
| 2 | 1 Mar 11:00 | GB-0010 | G4BBB | POTA GB-0011 | +1, GB-0011; GB-0010 already counted |
| 3 | 8 Mar | GB-0010 | GW4CCC | (none) | GB-0010 already counted |
| 4 | 9 Mar | MY_SOTA_REF G/SP-004 | GM4DDD | (none) | activation G/SP-004 |
| 5 | 10 Mar | GB-0012 | DL1ABC | (none) | nothing: not a UK station |
| 6 | 2 Jan 2029 | GB-0013 | G4EEE | (none) | nothing: after the contest |

Bonus: `Places activated: 2`, 10 points.

**G0TST, an activator only: 3 places, score 15** (reached 3 Apr).

| # | Date | Own references | Call | Counts? |
|---|---|---|---|---|
| 1 | 1 Apr | MY_WWFF_REF GFF-0020 | G4AAA | activation GFF-0020 |
| 2 | 2 Apr | MY_POTA_REF "GB-0030, GB-0031" | G4BBB | activation GB-0030 (the first of a list) |
| 3 | 3 Apr | MY_POTA_REF GB-0040, MY_WWFF_REF GFF-0040 | G4CCC | activation GB-0040 (the park comes first) |

Bonus: `Places activated: 3`, 15 points.

- **Standings:** G0TST 15, M0KYB 11, G4AND 6.
- **Winner award:** G0TST, M0KYB, G4AND.
- `credits` and `entities` count ordinary credits only: activations are bonus credits.
