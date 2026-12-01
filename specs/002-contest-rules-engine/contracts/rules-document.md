# Contract: Rules document `worked-all/contest@1` (normative)

A contest is one JSON object. Unknown properties are errors. Limits: ≤ 256 KB, ≤ 20 leaderboards,
≤ 50 awards, predicate nesting ≤ 8, ≤ 50 distinct list references. Times are RFC 3339 UTC (`Z`).
The machine-readable schema `contests/schema/contest@1.schema.json` is generated from the
engine's registry and must agree with this page.

## Top level

| Property | Req. | Type / values |
|---|---|---|
| `schema` | ✓ | `"worked-all/contest@1"` |
| `id` | ✓ | slug `[a-z0-9][a-z0-9-]{1,47}` |
| `title`, `tagline` | ✓, – | string ≤ 80 / ≤ 160 |
| `period` | ✓ | [Period](#period) |
| `entry` | ✓ | [Entry](#entry) |
| `contacts` | ✓ | [ContactFilter](#contacts) |
| `dimensions` | – | map name → [Classification](#dimensions) |
| `entity` | ✓ | [Entity](#entity) |
| `countOncePer` | ✓ | array of dimension names; may include `"entity"` |
| `points` | ✓ | [Points](#points) |
| `aggregate` | ✓ | [Aggregate](#aggregate) |
| `bonuses` | – | [Bonus](#bonuses)[] |
| `customFields` | – | [CustomField](#custom-fields)[] |
| `referenceData` | – | `{ countryFile?: "follow"\|"pinned", countryFileVersion?: "YYYY-MM-DD", lists?: { [name]: "follow"\|"pinned" } }`; default country file `follow` (constitution V, FR-032) |
| `leaderboards` | ✓ | [Leaderboard](#leaderboards)[] (≥ 1) |
| `awards` | – | [Award](#awards)[] |
| `awardPolicy` | – | `{ oneAwardPerEntrant: boolean }` (default false) |
| `ranking` | – | `{ tieBreak: TieBreak[] }` (default `["score:desc","reachedAt:asc"]`) |
| `text` | – | `{ aim?: markdown, notes?: markdown[], interpretations?: markdown[] }` |

## Period

`{ start, end, uploadsCloseAt, segments?: Segment[] }` with `start < end ≤ uploadsCloseAt`. `end` is exclusive.
**Segment**: `{ id, title, start, end, uploadsCloseAt?, contacts?: ContactFilterOverride }`.
Segments must lie within the period and must not overlap. Gaps are allowed (a warning). The
`segment` dimension is null outside every segment, and such QSOs fail any board scoped to a segment.

## Entry

`{ entrants: "anyone" | Predicate<EntrantField>, swl: boolean, groups?: { label, from: "list-group" | "declaration:<id>" }, declarations?: Declaration[], membershipAt?: "qso" | "now" }`
**Declaration**: `{ id, label, options: string[] (2–12), lock: "never" | "on-first-upload" }`.
Entrant fields: `callsign` (use with `inList`), `group`, `swl`, `declaration.<id>`.

## Contacts

| Property | Type | Meaning |
|---|---|---|
| `bands` | `"all"` or band[] | kit band names |
| `modes` | `"all"` or mode[] | normalised modes |
| `propagation` | `{ exclude?: PropMode[], only?: PropMode[] }` | ADIF `PROP_MODE` values (`RPT SAT INTERNET ECH EME MS RS TR …`); missing = direct |
| `station` | `{ operatorCredit: boolean, excludeStations?: call[] }` | station resolution (kit ADR-0018) |
| `where` | Predicate | any [field](#fields) |

## Fields

| Group | Fields (type) |
|---|---|
| Worked station | `call`, `baseCall`, `prefix`, `prefixInitial`, `country` (country-file entity id = primary prefix, e.g. `DL`, `IT9`, `GM/s`; use this for country-collecting schemes), `countryName`, `dxcc` (int; null for CQ/WAE-only entities), `continent`, `cqZone` (int), `ituZone` (int), `waeOnly` (bool), `isPortable`, `isMobile` (bool), `isMember` (bool), `inList` (list name) |
| Location | `grid`, `grid2`, `grid4`, `grid6`, `distanceKm` (int), `distanceApprox` (bool) |
| References | `potaRef`, `sotaRef`, `wwffRef`, `iota`, `sig`, `sigInfo`, `state`, `cnty`, `custom.<id>` |
| Radio | `band`, `bandGroup`, `mode`, `modeGroup`, `propMode`, `satName`, `txPower` (number) |
| Time (UTC) | `date` (YYYY-MM-DD), `month` (1–12), `day` (1–31), `weekday` (`MON`…`SUN`), `hour`, `minute`, `weekOfYear`, `nthWeekdayOfMonth` (1–5), `segment` |
| Own station | `stationCall`, `operator`, `myGrid`, `stationSource` |
| Classifications | any name defined in `dimensions` |

## Predicates

`{ "<field>": { "<op>": value } }` (several fields means all of them), `{ "all": [P…] }`, `{ "any": [P…] }`, `{ "not": P }`.

| Op | Operand | Fields |
|---|---|---|
| `eq`, `ne` | scalar | all |
| `in`, `notIn` | scalar[] (≤ 500) | all |
| `inList`, `notInList` | list name | callsign-like, `grid4`, refs, `custom.*` |
| `gte`, `lte` | number or time | numbers, times |
| `between` | `[lo, hi]` inclusive | numbers, times |
| `mod` | `[n, r]` | integers |
| `present`, `absent` | `true` | optional fields |
| `matches` | pattern name: `specialEventCall`, `portable`, `mobile`, `maritimeMobile`, `regionalSecondaryLocator` | callsign fields |

A missing value makes every operator false except `absent` (true) and `ne`/`notIn`/`notInList` (false, conservatively).

## Dimensions

`{ "map": { "<VALUE>": [field values…] }, "of": "<field>", "else": "<VALUE>" }`. `of` defaults to `mode` for `modeGroup` and `band` for `bandGroup`. The mapping must be total (`else` is required).
Built-in defaults: research R5. Built-in dimensions usable in `countOncePer`: `entity`, `band`,
`bandGroup`, `mode`, `modeGroup`, `day` (= `date`), `month`, `segment`, plus any defined here.

## Entity

`{ "of": <field or dimension>, "label": string, "labelPlural"?: string, "validSet"?: ValidSet, "displayAs"?: "code"|"name" }`
**ValidSet**: `{ "list": name }` | `{ "countryFile": { "continent"?: C|C[], "includeWaeOnly"?: bool (default true) } }` | `{ "maidenhead": { "fields": ["IO","JO"], "level": 4 } }` | `{ "builtin": "prefixInitials" }` (A–Z without Q, plus 1–9 = 34; engine 0.3.0) | `{ "values": [...] }`.

## Points

`{ "value": int | { "fn": "distanceKm" } | { "fn": "distanceBands", "km": int }, "multipliers"?: [{ "when": Predicate, "times": int (2–10), "label": string }], "stack"?: bool }`

## Aggregate

`{ "kind": "sum" }` · `{ "kind": "best", "per": dimension[], "take": int ≥ 1 }` · `{ "kind": "count", "of": "entity" | dimension }`, any of them optionally with `"times": { "distinct": dimension }`.

`sum` and `best` may also have `"groupMultiplier": { "per": dimension[] (1–4), "minCredits": int (1–1000), "times": int (2–100), "label": string }`: winning credits are grouped by the `per` values, and every credit in a group with at least `minCredits` credits has its points multiplied by `times` (ADR-0006, engine 0.2.0).

## Bonuses

`{ "kind": "completeSet", "points": int, "per"?: dimension, "label" }` (requires `entity.validSet`) ·
`{ "kind": "firstToComplete", "points": int, "label" }` · `{ "kind": "workedList", "list": name, "points": int, "per"?: dimension, "label" }`.

## Custom fields

`{ "id", "label", "appliesWhen"?: Predicate, "validSet": ValidSet, "required": bool }`. Values are supplied by the entrant (feature 005) and read as `custom.<id>`.

## Leaderboards

`{ "id", "title", "entrants"?: Predicate<EntrantField>, "contacts"?: ContactFilterOverride, "countOncePer"?: dimension[], "aggregate"?: Aggregate, "segment"?: segmentId, "breakdown"?: dimension[] (≤ 2), "hidden"?: bool }`.
Overrides replace the top-level value for this board only. `contacts` overrides are **narrowing**
(ANDed with the top-level filter).

## Awards

`{ "id", "title", "leaderboard", "places": int (1–10), "minimumScore"?: int (default 1) }`. Allocation order is document order.

## Tie-breaks

`score:desc`, `entities:desc`, `reachedAt:asc`, `firstUploadAt:asc`. Equal on all keys gives a shared rank.

## Example: Worked All Europe 2027 (decisions D1, D2, D3, D9, D10)

```json
{
  "schema": "worked-all/contest@1",
  "id": "wae-2027",
  "title": "Worked All Europe 2027",
  "tagline": "One point for every European country, on every band, in every mode group.",
  "period": { "start": "2027-01-01T00:00:00Z", "end": "2027-12-01T00:00:00Z", "uploadsCloseAt": "2027-12-05T00:00:00Z" },
  "entry": { "entrants": { "any": [ { "callsign": { "inList": "members" } }, { "callsign": { "inList": "invited" } } ] }, "swl": true, "groups": { "label": "Club", "from": "list-group" } },
  "contacts": { "bands": "all", "modes": "all", "station": { "operatorCredit": true, "excludeStations": ["G8SRC"] } },
  "entity": { "of": "country", "label": "country", "labelPlural": "countries", "validSet": { "countryFile": { "continent": "EU" } }, "displayAs": "name" },
  "countOncePer": ["entity", "band", "modeGroup"],
  "points": { "value": 1 },
  "aggregate": { "kind": "sum" },
  "referenceData": { "countryFile": "follow" },
  "leaderboards": [
    { "id": "overall", "title": "Overall", "breakdown": ["modeGroup"] },
    { "id": "swindon", "title": "Swindon", "entrants": { "group": { "eq": "SWINDON" } }, "breakdown": ["modeGroup"] },
    { "id": "andover", "title": "Andover", "entrants": { "group": { "eq": "ANDOVER" } }, "breakdown": ["modeGroup"] }
  ],
  "awards": [
    { "id": "winner", "title": "Overall Winner", "leaderboard": "overall", "places": 1 },
    { "id": "swindon-winner", "title": "Swindon Club Winner", "leaderboard": "swindon", "places": 1 },
    { "id": "andover-winner", "title": "Andover Club Winner", "leaderboard": "andover", "places": 1 }
  ],
  "awardPolicy": { "oneAwardPerEntrant": false },
  "ranking": { "tieBreak": ["score:desc", "reachedAt:asc"] },
  "text": { "aim": "Get on the air and work as much of Europe as you can, on as many bands and in as many modes as you like.", "notes": ["You must use RF at your end. Repeaters, satellites, DMR and EchoLink are welcome.", "Judges' decisions are final. Results are announced at the Christmas Dinner."] }
}
```

*(Awards follow the 2023 pattern, Overall plus Club winners, where one person may win both.
Organisers confirm the final list before the contest opens; that is a preset task, and changing
it is a data edit, not code.)*
