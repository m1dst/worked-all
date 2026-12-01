# Research: Contest Rules Engine

**Feature**: [spec.md](spec.md) · **Date**: 2026-12-01 · Depends on: [001 plan](../001-radio-kit-foundations/plan.md)

---

## R1. Rules document format and validation

**Decision**: Rules documents are **JSON** with `"schema": "worked-all/contest@1"`. The vocabulary
is defined once in TypeScript as a **descriptor registry** (fields, operators, dimensions,
functions, aggregates, bonuses, tie-breaks). That one registry drives (a) a hand-written validator
producing located, plain-English issues, (b) a generated **JSON Schema** (`contest@1.schema.json`,
draft 2020-12) committed for editor autocomplete, (c) the evaluator, and (d) the rules-text
renderer.

**Rationale**: One registry makes scoring and the generated rules text structurally unable to
disagree (spec US3, constitution III). A hand-written validator gives far better messages
("award `andover-winner` refers to leaderboard `andovr`; did you mean `andover`?") and adds no
runtime dependency (War Machines' minimal-dependency rule, ADR-0009).

**Alternatives considered**: Ajv plus a hand-maintained schema (two sources of truth; generic
errors; ~120 KB in the Worker bundle); Zod (runtime dependency, and errors are still generic);
YAML (friendlier, but needs a parser dependency, and JSON with a schema gives autocomplete in
VS Code. YAML can be added later as an authoring format that converts to JSON).

## R2. Engine pipeline: compile → enrich → map → merge → reduce → rank → award

```text
validate(doc) ─► compile(contest, refdata) ─► CompiledContest (closures, cached by rulesHash+refdata versions)
QSO ─► enrich(qso, refdata, needs) ─► EnrichedQso ─► mapQso(cc, eq, entrant) ─► Credit[] (one per board it counts on)
Credits ─► mergeCredit (keep min by (qsoAt, fingerprint) per (board, key)) ─► winning credits
winning credits ─► reduce(cc, board) ─► Score ─► rank(cc, board, scores) ─► Standing[] ─► allocateAwards
```

- **compile** turns predicates into closures over a fixed operator table (no `eval`, no `Function`)
  and computes the set of enrichment fields the contest needs (FR-041 performance: a Worked All
  Europe contest never computes distance or WPX).
- **mapQso** depends only on (QSO, compiled rules, reference data, entrant attributes). This is
  the incremental unit (FR-040).
- **mergeCredit** is commutative and associative (a minimum under a total order), so any partition
  or ordering of uploads converges to the same winners (SC-002, a property test).
- **reduce** reads only an entrant's winning credits for a board.

**Replace-mode uploads and deletions** (feature 005): deleting a QSO may promote the next-earliest
QSO for a key, so storage must keep **all** candidate credits, not just winners. The engine exposes
`winnersOf(candidates)`. Storage layout is decided in 005.

## R3. Credit keys

**Decision**: A credit key is the canonical string of the `countOncePer` dimension values in
document order, joined by `|` with each value percent-encoded (`DL|20m|VOICE`). The board id is
stored alongside it, not inside it.
**Rationale**: Stable, readable in explanations, and cheap to index in D1.

## R4. Reduce semantics

| Aggregate | Score | `reachedAt` (tie-break) |
|---|---|---|
| `sum` | Σ points of winning credits (+ bonuses) | max `qsoAt` over winning credits with points > 0, and bonus completions |
| `best { per, take }` | per bucket, top `take` credits by (points ↓, qsoAt ↑, fingerprint ↑); sum | max `qsoAt` over selected credits |
| `count { of }` | number of distinct values of `of` among winning credits | `qsoAt` of the credit that first introduced the last new distinct value |
| `× distinct(d)` | total × number of distinct values of `d` | max of both contributors |
| `groupMultiplier` (ADR-0006) | credits in a group of `per` values with ≥ `minCredits` credits score `points × times`; applied before `× distinct` and bonuses | unchanged |

Multipliers on credit points (FR-022) are applied in **map** (they depend only on the QSO), so
reduce stays simple. **Bonuses** are applied in reduce: `completeSet` (optionally per dimension)
needs the set of collected values, plus the completion time for `reachedAt`. `firstToComplete` is
contest-wide, so it is applied in **rank**, using each entrant's completion time.

## R5. Enrichment fields and their sources

| Field(s) | Source |
|---|---|
| `call`, `baseCall`, `isPortable`, `isMobile` | kit `ham` |
| `country` (entity id = primary prefix, e.g. `DL`, `IT9`, `GM/s`), `countryName`, `dxcc` (ARRL number or null), `continent`, `cqZone`, `ituZone`, `waeOnly` | kit `dxcc` over the contest's country-table version. Country-collecting schemes use `country`, because CQ/WAE-only entities have no DXCC number |
| `prefix` (WPX), `prefixInitial` | kit `dxcc.wpxPrefix`; initial = first character of the WPX prefix (`PA0` → `P`, `2E0` → `2`) |
| `grid2/4/6`, `distanceKm`, `distanceApprox` | kit `ham.parseLocator`, `locatorCentre`, `distanceKm`; fallback: country centroids with `distanceApprox = true` |
| `band`, `mode` | kit `ham` (normalised) |
| `bandGroup`, `modeGroup`, custom classifications | document `dimensions` (defaults below) |
| `propMode`, `satName`, refs, `state`, `cnty`, `txPower`, `myGrid` | kit `adif` extended fields (001 FR-010) |
| `date`, `month`, `day`, `weekday`, `hour`, `minute`, `weekOfYear`, `nthWeekdayOfMonth` | UTC from `qsoAt` |
| `segment` | the document's periods |
| `isMember`, `inList:<name>` | named lists with history (feature 003); evaluated at QSO time unless `membershipAt: "now"` |
| `custom.<id>` | entrant-supplied values (feature 005) |

**Default classifications** (a document may override them):
- `modeGroup`: VOICE = `SSB AM FM DIGITALVOICE DMR DSTAR C4FM FREEDV M17` (D10); CW = `CW`; else DATA.
- `bandGroup` (ITU ranges): LF/MF = 2190m–160m; HF = 80m–10m; VHF = 8m–1.25m; UHF = 70cm–23cm;
  SHF = 13cm and up. Presets that used other groupings (Members 2022 put 23cm in SHF and 160m in
  HF) override this.

## R6. Predicate vocabulary is closed and total

Operators: `eq ne in notIn inList notInList gte lte between mod present absent matches`;
combinators `all any not`. `matches` takes a **named pattern** from a fixed registry:
`specialEventCall` (UK `GB` plus digit, and other administrations' special-event prefixes listed in the
registry), `portable`, `mobile`, `maritimeMobile`, `regionalSecondaryLocator` (e.g. `MW`, `2W`).
Every operator is defined for every field type or rejected by the validator, so evaluation can
never throw at scoring time. A missing value makes comparison operators false (and `absent` true),
and the explanation reports the missing field.

## R7. Determinism hazards

- **Time**: all derived time fields from UTC epoch arithmetic; no `Date` locale methods; weekday via `getUTCDay`.
- **Ordering**: never depend on object or Map iteration order; sort explicitly with documented comparators.
- **Numbers**: distance rounded to integer km before use in points; `distanceBands` uses integer division.
- **Strings**: comparisons use code-unit order (`<`), never `localeCompare`.
- **Reference data**: the compiled contest is keyed by `rulesHash + countryTableVersion + listVersions`.

## R8. Rules text generation

**Decision**: `renderRules(cc)` returns a **structured view model**:
`{ title, tagline, sections: [{ id, heading, blocks: Paragraph|List|Table|Example|Callout }] }`
with fixed sections: *At a glance · Who can enter · When · What counts · How you score (with a worked
example) · Leaderboards and awards · Aim and notes · Changes*. The Changes section appears only
when the caller passes a non-empty changelog (amendments and reference-data updates, supplied by
feature 007). The website (006) renders it
to HTML, and tests render it to Markdown for golden files. Phrases come from each registry
descriptor's `describe()` (en-GB). The worked example is synthesised from the document: the first
valid-set member (or a fixed illustrative call), two credits plus one duplicate, as on the mockup.
**Alternatives considered**: Markdown templates per preset (drift, which is the 2020 problem);
free-form organiser text (not generated, so not trustworthy).

## R9. Explanations

`explain(cc, eq, entrant)` returns one result per board: `{ board, outcome: "counted"|"not-counted",
code, message, credit?, points?, supersededBy? }`. Codes are a stable enum:
`OUTSIDE_PERIOD, BAND_EXCLUDED, MODE_EXCLUDED, PROPAGATION_EXCLUDED, STATION_EXCLUDED,
FILTER_NOT_MET, ENTITY_UNKNOWN, ENTITY_NOT_IN_SET, FIELD_MISSING, ENTRANT_NOT_ELIGIBLE,
ALREADY_CREDITED, COUNTED`. `ALREADY_CREDITED` needs the winning credit, so `explain` takes an
optional winners lookup. FIELD_MISSING names the field, e.g. "no locator in the log".

## R10. Presets and fixtures

**Location** (this repo): `contests/presets/<id>.json` plus
`contests/presets/__fixtures__/<id>/{entrants.json, log-*.adi, lists/*.json, expected.json, rules.expected.md}`.
Fixture logs are **small and hand-designed** (20–80 QSOs each) so that every expected credit can be
checked by hand, with one QSO per edge case. A generator also produces large randomised logs for
property tests (SC-002) and benchmarks.

**Reference lists for presets** (UK counties 2015, postcode areas, UK/EI squares, parishes 2023)
are sourced and reviewed in feature 003. Europe schemes (2021, 2025, 2027) use the current
country file's continent instead of any historical checklist (decision D11). In 002, fixtures carry the subsets they use.
The full lists must be committed before the presets are marked complete (SC-001).

**Interpretations recorded in each preset's `notes`**: 2020 "prefix" = WPX prefix;
2018 band periods use the bands named on the page; 2015/2017 "duplicates removed from the
whole-year award" = whole-year board with `countOncePer: [entity]` while period boards use
`[entity, segment]`; 2021/2020 "Assisted" = propagation `RPT SAT INTERNET ECH` (ADIF `PROP_MODE`).

## R11. Performance budget

Target (SC-003): map 500 QSOs × 3 contests in < 4 ms of CPU in workerd, leaving room for D1 and
JSON within 10 ms. Approach: compiled closures; enrichment computes only needed fields; the country
table is loaded once per isolate (001 R7); compiled contests are cached per isolate by key (R7).
A benchmark suite in `packages/rules-engine/bench` runs under workerd in CI and fails on regression
greater than 20%. Browser preview of 20,000 QSOs (SC-004) runs in a Web Worker.

## R12. Where the code lives

**Decision**: `packages/rules-engine` in this repository (npm workspace, TypeScript source),
depending only on `@sdarc/radio-kit/{ham,dxcc}`. Presets and fixtures live at repository root
`contests/` because organisers edit them. A thin CLI, `npm run contest -- validate|score|rules|explain <file>`,
in `scripts/contest.ts` (feature 010 later grows this into the playground).

## R13. Testing approach

- **Unit, test-first** (constitution VIII): every operator, field, dimension, aggregate, bonus,
  tie-break and award policy, each with a failing test before code.
- **Property tests** with `fast-check` (dev dependency): partition and order invariance; compiled
  ≡ interpreted; rank stability.
- **Golden tests**: every preset's `expected.json` and `rules.expected.md`.
- **Validator suite**: broken documents with expected issue codes and paths.
- **Historical check** (SC-008): if D4 data arrives, `scripts/wae2025-reproduce.ts` compares
  against the published table (kept in `data/private/`).

## R14. Archive schemes 2016 and Parishes 2023 (T073, decision D7)

Reviewed from sdarc.net on 2026-12-01.

**Worked All UK/EI Locators 2016** (https://sdarc.net/worked-all-ukei-locators/). Members only.
1 Feb – 31 Oct 2016 in three periods (Feb–Apr, May–Jul, Aug–Oct); progress forms within 28 days
of each period's end. Every UK and Irish square counts, including GJ and GU ("~45 possibles").
1 point per square per period; duplicates removed for the whole-year award. Power category
10/50/100/400 W fixed by the first progress form. Direct contacts only. Operate within 25 miles
of the licensed address. Awards: per power category, whole year plus each period; nobody wins
twice (16 winners). **Expressible as is** (preset `ukei-2016`). The page also asks for "your total
counties worked", evidently copied from 2015; ignored and recorded as an interpretation.

**Worked All Members 2016** (https://sdarc.net/worked-all-members-award-2016/). Members only, own
callsign (no SCCs). 1 Jun – 31 Aug 2016; upload by 12:00 GMT on 14 Sep 2016. Bands 70cm, 2m, 4m,
6m. Categories: phone simplex; phone via repeater or EchoLink (incl. DMR repeaters); CW; data
(RTTY or PSK). Each member counts once per category; G8SRC counts two points. Four awards, one
per category, nobody wins twice. **Expressible with one generic addition:** the field `propPath`
(DIRECT unless the log gives a propagation mode) so that "via repeater" can be a classification
(`route`) as well as a board filter (preset `wam-2016`).

**Worked All Parishes 2023** (https://sdarc.net/worked-all-parishes-2023/). March – end of November
2023; score sheets to the organiser, final by 4 Dec 2023. Collect Swindon parishes (examples: West
Swindon, Highworth, Stratton, Westlea; a map image, no list). Any mode. Points per contact:
repeater 1, direct 3, during an announced "parish activation" 10. The same callsign scores once per
parish per month. **Once five different contacts are made in a parish, that parish's total is
multiplied by 10.** Expressed with the new generic `aggregate.groupMultiplier` (ADR-0006, engine
0.2.0) as preset `wapa-2023`; the full parish list comes from feature 003 (the fixture uses four
parishes named on the page). Defaults chosen and recorded as interpretations (the owner may
revise them): ×10 applies per parish per month (the score sheet has monthly boxes); activation
contacts are marked by the entrant ("Parish activation: yes"); members and invited clubs may enter.
