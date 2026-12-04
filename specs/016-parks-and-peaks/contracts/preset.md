# Contract: `parks-peaks-2028`

## The document (key parts)

```json
{
  "id": "parks-peaks-2028",
  "title": "Worked All Parks & Peaks 2028",
  "tagline": "Every UK park, WWFF area and summit you work counts once, with a bonus for each place you activate.",
  "period": { "start": "2028-01-01T00:00:00Z", "end": "2029-01-01T00:00:00Z", "uploadsCloseAt": "2029-01-05T00:00:00Z" },
  "entry": "as parks-2028",
  "contacts": "as parks-2028 (all bands and modes; operator credit; worked station's country in G, GM, GW, GI, GD, GU, GJ)",
  "dimensions": {
    "ref": { "firstOf": ["potaRef", "wwffRef", "sotaRef"] },
    "activated": { "firstOf": ["myPotaRef", "myWwffRef", "mySotaRef"] }
  },
  "entity": { "of": "ref", "label": "reference" },
  "countOncePer": ["entity"],
  "points": { "value": 1 },
  "aggregate": { "kind": "sum" },
  "bonuses": [{ "kind": "eachValue", "of": "activated", "points": 5, "label": "Places activated" }],
  "leaderboards": [{ "id": "overall", "title": "Overall" }],
  "awards": [{ "id": "winner", "title": "Worked All Parks & Peaks 2028 Winner", "leaderboard": "overall", "places": 3 }],
  "awardPolicy": { "oneAwardPerEntrant": false },
  "ranking": { "tieBreak": ["score:desc", "reachedAt:asc"] }
}
```

`text.aim` and `text.notes` explain the order, the one-contact activation, and the UK-stations
condition, which applies to activations too.

## Fixture (`contests/presets/__fixtures__/parks-peaks-2028/`)

Synthetic calls; references made up in the right formats. All times 2028 UTC unless stated.

**Hunter (G4AND): 6 references, no activation. Score 6.**

| # | Worked | Refs | Result |
|---|---|---|---|
| 1 | GM4AAA, 1 Feb | POTA GB-0001 | +1, GB-0001 (park) |
| 2 | GW4BBB, 2 Feb | SOTA GW/NW-001 | +1 (summit) |
| 3 | GI4CCC, 3 Feb | WWFF GIFF-0001 | +1 (WWFF area) |
| 4 | GM4AAA, 4 Feb, 40m | POTA gb-0001 | duplicate of #1 |
| 5 | G4DDD, 5 Feb | POTA GB-0002 and WWFF GFF-0002 | +1, GB-0002 (park first) |
| 6 | G4EEE, 6 Feb | WWFF GFF-0002 | +1, GFF-0002 |
| 7 | DL1ABC, 7 Feb | POTA DE-0001 | not counted: country |
| 8 | G4FFF, 8 Feb | none | not counted: no reference |
| 9 | G4GGG, 9 Feb | POTA "GB-0003,GB-0004" | +1, GB-0003 |

**Activator (M0KYB): 1 reference plus 2 places. Score 1 + 10 = 11.**

| # | From (own) | Worked | Result |
|---|---|---|---|
| 1 | MY_POTA_REF GB-0010, 1 Mar | G4AAA, no ref | activation GB-0010 |
| 2 | GB-0010, 1 Mar | G4BBB, POTA GB-0011 | +1, GB-0011; activation already counted |
| 3 | GB-0010, 8 Mar | GW4CCC, no ref | activation already counted |
| 4 | MY_SOTA_REF G/SP-004, 9 Mar | GM4DDD, no ref | activation G/SP-004 |
| 5 | GB-0012, 10 Mar | DL1ABC | nothing: conditions |
| 6 | GB-0013, 2 Jan 2029 | G4EEE | nothing: outside the period |

**Activator only (G0TST): 3 places. Score 15.**

| # | From (own) | Worked | Result |
|---|---|---|---|
| 1 | MY_WWFF_REF GFF-0020, 1 Apr | G4AAA | activation GFF-0020 |
| 2 | MY_POTA_REF "GB-0030, GB-0031", 2 Apr | G4BBB | activation GB-0030 |
| 3 | MY_POTA_REF GB-0040 and MY_WWFF_REF GFF-0040, 3 Apr | G4CCC | activation GB-0040 (park first) |

**Standings:** G0TST 15, M0KYB 11, G4AND 6. The winner award goes to the top three in that order.

- The expected scores, bonuses (`Places activated: 2` for 10 points; `Places activated: 3` for 15
  points) and explanations are in `expected.json`.
- The same results are expected in Node, workerd and jsdom.
- They are also expected for the logs uploaded in any order and split into any batches.

## The guide entry (`docs/scheme-library.md`)

- **Rewards:** every UK park, WWFF area and summit worked, each once; 5 points for each place
  activated.
- **Log fields:**
  - hunting needs `POTA_REF`, `WWFF_REF` or `SOTA_REF`;
  - activating needs `MY_POTA_REF`, `MY_WWFF_REF` or `MY_SOTA_REF`.
- **Caveats:**
  - one contact makes an activation, which is not the programmes' own thresholds;
  - activations count only with stations in the UK and Crown Dependencies;
  - a two-fer counts its first reference;
  - logs uploaded before the site's update need uploading again to count activations.
- **Differs from the idea:** a contact carrying two references counts once, for the first in the
  order park, WWFF, summit.
- **The `parks-2028` and `summits-2028` entries** point to this scheme instead of saying the full
  idea can't be expressed.
