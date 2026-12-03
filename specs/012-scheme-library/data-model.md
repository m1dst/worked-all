# Data Model: Scheme Library (012)

No database change. One engine field, and nine documents.

## Engine field

| Field | Group | Type | From | Absent when |
|---|---|---|---|---|
| `suffixLetter` | worked | string (A–Z) | the last letter after the last digit of `baseCallsign(worked call)` | no base call, or no letter after its last digit |

- **Usable:** as `entity.of`, in predicates (`where`), and as a dimension (like every string field).
- **Rules text:** "Each contact counts for the last letter of the worked callsign's suffix: G4ABC
  counts as C, and M0KYB/P counts as B."
- **`ENGINE_VERSION`:** 0.7.0.

## Presets

Every preset is dated 2028. Each has:
- **Period:** 1 January 2028 to 1 January 2029, with uploads closing on 5 January 2029, unless
  stated otherwise.
- **Entry:** the `members` list, with club groups from the list.
- **Contacts:** `operatorCredit`.

| Id | Title | Entity | Count once per | Points | Filters | Bonuses and awards |
|---|---|---|---|---|---|---|
| `parks-2028` | Worked All Parks 2028 | `potaRef` | entity | 1 | UK + CDs (R3) | Winner (3 places) |
| `summits-2028` | Worked All Summits 2028 | `sotaRef` | entity | 1 | UK + CDs | Winner (3) |
| `kilometre-2028` | Kilometre Club 2028 | `baseCall` | entity | `distanceKm` | `grid` and `myGrid` present (R4) | "Round the World" (10 places, minimum 40,075); Winner (3) |
| `fields-2028` | Worked All Fields 2028 | `grid2` in 324 `values` | entity | 1 | none | `completeSet` "All 324 fields" (100); Winner (3) |
| `zones-2028` | Worked All Zones 2028 | `cqZone` in `values` 1–40 | entity, band | 1 | none | `completeSet` per band "All 40 zones" (50); Winner (3) |
| `satellites-2028` | Worked All Satellites 2028 | `satName` | entity | 1 | `propagation.only: [SAT]` | Winner (3) |
| `special-events-2028` | GB Special-Event Hunter 2028 | `call` | entity | 1 | `call matches specialEventCall`; UK + CDs | Winner (3) |
| `net-ladder-2028` | Club Net Ladder 2028 | `baseCall` | entity, segment | 1 | `isMember`; on the net (weekday and hour) | 12 month boards and winners; Ladder (sum) top 3 |
| `alphabet-2028` | Alphabet Soup 2028 | `suffixLetter` in `values` A–Z | entity, band | 1 | none | `completeSet` per band "Full alphabet" (26); Winner (3) |

Every preset's `text.notes` states its sketch differences (research R2).

## Fixtures

One per preset, under `contests/presets/__fixtures__/<id>/`:
- `entrants.json`;
- `log-<CALL>.adi` for 2–3 entrants;
- `lists/members.json`;
- `expected.json`, hand-computed: boards, standings and awards, with vacant places as `null`;
- `README.md`: a table of every contact, whether it counts, and why;
- `rules.expected.md`, generated and read.

Synthetic data only. The fixtures use the synthetic country file.
