# Worked All — Product, Rules-Engine and Delivery Specification

**Status:** Draft for review · **Created:** 2026-12-01 · **Owner:** M1DST
**Governed by:** [constitution](.specify/memory/constitution.md) · **Sister project:**
[War Machines](https://github.com/m1dst/warmachines)

Worked All is a website on which an amateur radio club configures, runs, scores and celebrates
"Worked All …" award schemes. Members upload their ADIF logs, the site scores them automatically
against a declarative rules document, shows live leaderboards and personal progress, and, when the
scheme ends, publishes the winners.

---

## 1. Product vision

SDARC has run a "Worked All" scheme almost every year since 2015: counties, postcodes, UK/EI
locators, prefixes, European countries, members, squares, and Europe again. Every one
needed new code or a new manual process: online per-QSO forms in 2015–2021, then bespoke C# Azure
Functions with commented-out blocks per year (`SdarcFunctions/AdifLogImporter.cs`).

Worked All replaces that with **one engine and many rules documents**. Next year's scheme should
need only a new JSON document, a preview against real logs, and a click to open.

### Goals

1. A **flexible rules engine** able to express every historical SDARC scheme (§5.9) and the new
   ideas in §6 without code changes.
2. **Automatic scoring** from ADIF uploads, incremental, deterministic, and server-authoritative.
3. **Rules pages generated from the rules**, so what entrants read is exactly what gets scored.
4. **Live leaderboards**, per-entrant progress (what you've worked, what you still need), and
   club/category tables.
5. **Results and winners**: judging window, audited adjustments, award allocation (including "no
   one wins more than one award"), podiums, printable certificates, and a hall of fame across years.
6. **Several contests at once** (e.g. a year-long Worked All alongside a monthly challenge); one
   upload feeds every open contest.
7. A **pretty, accessible blue-and-white website** that works well on a phone.
8. **Shared foundations with War Machines** through `@sdarc/radio-kit` (§3).

### Non-goals (first release)

- Real-time contest logging, cluster spotting, or LoTW/QSL confirmation (honour system, judge
  adjudication, as today).
- Cross-checking both sides of a QSO (possible later: §11).
- A web-based admin UI. Organisers use the admin CLI, as in War Machines; a read-only organiser
  dashboard may come later.
- Arbitrary scripting in rules documents (constitution III).

---

## 2. Mandatory GitHub Spec Kit process

Same process as War Machines: constitution → `/speckit-specify` → `/speckit-clarify` →
`/speckit-plan` → `/speckit-checklist` → `/speckit-tasks` → `/speckit-analyze` →
`/speckit-implement` → `/speckit-converge`, one feature at a time, with ADRs in `docs/decisions/`.

### Feature breakdown

| # | Feature | Depends on | Notes |
|---|---|---|---|
| 001 | **radio-kit shared foundations**: new `@sdarc/radio-kit` repo extracted from War Machines; War Machines migrated onto it | — | Cross-repo (§3) |
| 002 | **Contest rules engine**: rules schema, validator, predicates, entity kinds, map/reduce scoring, leaderboards, tie-breaks, awards, rules-text generator, historical presets with golden tests | 001 (normalisation, DXCC) | Heart of the product |
| 003 | **Reference data**: versioned country file (DXCC/continent/zones/WPX), Maidenhead sets, named lists (members, invited clubs, UK/EI squares, EU countries, UK postcode areas, UK counties), membership CSV sync | 001, 002 | |
| 004 | **Entrants and entry**: registration via access keys (kit), entry declarations (power category, club), groups/clubs, aliases; the site frame, theme and entrant pages (register, sign in, recover, account, enter); SWL entry withdrawn (D12) | 001, 003 | |
| 005 | **Log upload and multi-contest imports**: browser ADIF parse, preview per contest, batched idempotent imports, merge/replace, manual QSO entry for fields ADIF lacks | 002, 003, 004 | |
| 006 | **Public site** (in 004's frame and theme): home, contest pages, generated rules, live leaderboards, entrant progress grid/map, hall of fame; blue-and-white theme | 002, 005 | |
| 007 | **Contest lifecycle and results**: draft → published → open → closed (grace) → judging → final; adjustments; award allocation; winners page; certificates | 002, 006 | |
| 008 | **Organiser operations**: admin CLI (create from preset/file, validate, preview against logs, open, amend, adjust, finalise, lists, members, recovery), backup/restore | 002–007 | |
| 009 | **Bootstrap and CI/CD** (from radio-kit tooling): setup, deploy, doctor, GitHub Actions | 001 | |
| 010 | **Rules playground**: score sample/real logs against a draft rules document locally and in the browser before publishing | 002 | |

---

## 3. Sharing code with War Machines: `@sdarc/radio-kit`

### What moves into the kit

Everything in War Machines that is not about battleships:

| Kit module | From War Machines | Notes |
|---|---|---|
| `adif` | `packages/adif-parser` | Extended to keep the extra fields Worked All needs (§7.2) |
| `ham` | `packages/shared/{callsign,bands,locator,time,qso}` | Callsign/base-call, band table and frequency mapping, mode normalisation, Maidenhead, UTC parsing, station resolution and operator credit (ADR-0018), fingerprints |
| `dxcc` | *new*, ported from `SdarcFunctions/PrefixProcessorService.cs` | Parser for AD1C `cty.dat` (D9; `wl_cty.dat` also accepted for parity tests) with exact-call (`=`) and override handling, longest-prefix match, continent, CQ/ITU zones, WPX prefix, version marker, and an updater that fetches and validates the latest file |
| `auth` | `apps/worker/src/auth/*`, `packages/shared/keys.ts` | Access keys, recovery codes, sessions, guards, rate limits; the key/cookie prefix and crypto domain strings become parameters (`wm` → `wa`) |
| `http` | `apps/worker/src/http/*`, error envelope, `errors.ts` | Router, JSON body limits, error responses, security headers |
| `imports` | ADR-0011 batch protocol | Idempotent batches, merge/replace |
| `ops` | `scripts/lib/*`, setup/deploy/doctor/backup/restore | Parameterised by product name, manifest directory, migrations path |
| `web` | `lib/router.tsx`, `lib/api.ts`, `KeyDialog`, `RememberKey`, upload worker plumbing | Unstyled. Each product supplies its own theme |
| `random` | the game engine's PRNG | Seeded random numbers (War Machines' fleets, Worked All's bingo cards) |
| `testing` | *new* | Test helpers (`adif()`, `fakeFetch()`) |

### Distribution

- New repository `m1dst/radio-kit` (MIT), a single package of TypeScript-source modules
  (no build step, matching War Machines' convention), tagged releases (`v0.x`).
- One package with subpath exports (`@sdarc/radio-kit/ham`, `/dxcc`, …), since npm cannot install a sub-folder of a git repo. Consumers depend on a tag: `"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"`
  (decided: D5, GitHub tags; recorded in ADR-0001 and the kit's own decision records).
- Until the owner's first release, both products link the sibling folder (`file:../radio-kit`);
  after it, `check:kit-pin -- --strict` refuses anything but a pinned tag, and `check:kit-link`
  refuses a switch back (018, 009).
- 001 is done when War Machines' full CI passes on the kit with no behaviour change (its own
  tests are the regression suite), and Worked All consumes the same tag.

> **Risk:** War Machines is live. Migration is a separate PR to War Machines, merged only after
> its CI (unit, Workers integration, Playwright) passes unchanged. If the kit slips, Worked All
> can start feature 002 against the kit's `ham`/`adif` packages alone, since they're pure and
> extracted first.

---

## 4. Architecture

Same shape as War Machines (constitution I–II): one Worker serving the SPA and `/api/v1/*`,
one D1 database, a daily cron, browser-side ADIF parsing, and organiser tooling on the
organiser's machine.

```mermaid
flowchart LR
  subgraph browser["Browser: React SPA (blue and white)"]
    parse["radio-kit ADIF parser"]
    preview["rules engine (preview only)"]
  end
  subgraph cf["Club's Cloudflare account, Free plan"]
    assets["Static assets"]
    subgraph worker["Worker"]
      api["/api/v1"]
      cron["cron: lifecycle, member sync"]
      engine["rules engine (authoritative)"]
    end
    d1[("D1")]
  end
  org["Organiser: npm run admin / setup / deploy"]
  browser --> assets
  browser --> api --> engine
  api --> d1
  cron --> d1
  org --> cf
```

### Incremental scoring model (why it fits the Free plan)

A year-long scheme may receive tens of thousands of QSOs from a keen entrant; re-scoring the
whole log on every upload would break the 10 ms CPU budget. The engine is therefore split into
two pure phases whose composition is equivalent to a full replay (constitution IV):

1. **Map** `(qso, rules, refdata) → Credit[]`: for each leaderboard, does this QSO count, under
   what **credit key** (e.g. `DL|20m|CW`), and for how many base points? Per-QSO, stateless,
   O(1). Runs on the uploaded batch only.
2. **Reduce** `(credits for one entrant + leaderboard) → Score`: keep the earliest QSO per credit
   key (ties broken by fingerprint), aggregate (sum, or best-N per bucket), apply multipliers
   and bonuses. Runs over the entrant's **credits**, which are far fewer than QSOs (an
   entrant has at most a few hundred unique keys in most schemes).

D1 stores QSOs (minimal fields), `credits` (one row per entrant/leaderboard/key with the winning
QSO), and a `standings` projection. A full rebuild (rules amended, member list changed,
reference data updated) runs locally in Node via `npm run admin -- contest rebuild`, or per
entrant in the Worker when small.

---

## 5. The rules engine

### 5.1 Concepts

| Concept | Meaning |
|---|---|
| **Contest** | One scheme instance with dates, entry rules, scoring, leaderboards and awards: one rules document |
| **Contact filter** | Which QSOs count at all (dates, bands, modes, propagation, predicates) |
| **Dimension** | A value derived from a QSO: `band`, `modeGroup`, `bandGroup`, `day`, `month`, `segment`, `dxcc`, `continent`, `grid4`, `prefix`… (§5.4) |
| **Entity** | The thing being collected (a dimension plus an optional "valid set", e.g. *DXCC entities on the EU list*, *4-char squares in the UK/EI set*) |
| **Credit key** | The dimensions that must differ for a QSO to score again (`countOncePer`). WAE 2025: `entity × band × modeGroup`. WAM 2022: `entity × modeGroup × bandGroup × day` |
| **Points** | Value of each credit: a constant, or a built-in function (e.g. distance) with conditional multipliers |
| **Aggregation** | How credits become a score: `sum`, or `best` N per bucket (e.g. longest-distance contact each month) |
| **Bonus** | Extra points for achievements, e.g. completing a valid set, or completing a set within a band |
| **Leaderboard** | A (entrant filter × contact filter × optional overrides) view with its own ranking: overall, per club, per power category, CW/Phone vs MGM, per segment… |
| **Award** | A named prize drawn from a leaderboard's top N, with an allocation policy |
| **Segment** | A named sub-period (2015/2017/2018 schemes had three periods, each with its own winners) |

### 5.2 Rules document (schema `worked-all/contest@1`)

JSON, validated by a published JSON Schema plus semantic checks. Shown here with comments.
*Illustrative. The normative vocabulary is
[`specs/002-contest-rules-engine/contracts/rules-document.md`](specs/002-contest-rules-engine/contracts/rules-document.md).*

```jsonc
{
  "schema": "worked-all/contest@1",
  "id": "wae-2027",                          // URL slug, unique per installation
  "title": "Worked All Europe 2027",
  "tagline": "One point per European country, per band, per mode group.",
  "period": {
    "start": "2027-01-01T00:00:00Z",
    "end":   "2027-12-01T00:00:00Z",          // exclusive
    "uploadsCloseAt": "2027-12-05T00:00:00Z", // grace for late logs
    "segments": []                            // optional sub-periods (§5.6)
  },

  "entry": {
    "entrants": { "any": [ { "callsign": { "inList": "members" } }, { "callsign": { "inList": "invited" } } ] }, // or "anyone"
    "groups": { "label": "Club", "from": "list-group" },  // e.g. SWINDON / ANDOVER from the lists
    "declarations": [                                      // entrant-chosen categories
      // { "id": "power", "label": "Power category", "options": ["10W","50W","100W","400W"], "lock": "on-first-upload" }
    ]
  },

  "contacts": {
    "bands": "all",
    "modes": "all",
    "propagation": { "exclude": [] },          // direct-only: ["RPT","SAT","INTERNET","ECH","IRL"]
    "station": { "operatorCredit": true, "excludeStations": ["G8SRC"] },
    "where": { "continent": { "eq": "EU" } }  // predicate (§5.3)
  },

  "dimensions": {                              // named classifications (§5.4)
    "modeGroup": { "map": { "VOICE": ["SSB","USB","LSB","AM","FM","DIGITALVOICE","DMR","DSTAR","C4FM","FREEDV","M17"], "CW": ["CW"] }, "else": "DATA" }
  },

  "entity": { "of": "country", "label": "Country", "validSet": { "countryFile": { "continent": "EU" } } },
  "countOncePer": ["entity", "band", "modeGroup"],
  "points": { "value": 1 },
  "aggregate": { "kind": "sum" },
  "bonuses": [],

  "leaderboards": [
    { "id": "overall", "title": "Overall", "breakdown": ["modeGroup"] },
    { "id": "swindon", "title": "Swindon", "entrants": { "group": { "eq": "SWINDON" } } },
    { "id": "andover", "title": "Andover", "entrants": { "group": { "eq": "ANDOVER" } } }
  ],
  "awards": [
    { "id": "winner",        "title": "Overall Winner",  "leaderboard": "overall", "places": 1 },
    { "id": "swindon-winner","title": "Swindon Winner",  "leaderboard": "swindon", "places": 1 },
    { "id": "andover-winner","title": "Andover Winner",  "leaderboard": "andover", "places": 1 }
  ],
  "awardPolicy": { "oneAwardPerEntrant": false },
  "ranking": { "tieBreak": ["score:desc", "reachedAt:asc"] },

  "text": {                                    // organiser prose (Markdown); everything else is generated
    "aim": "Encourage members to get on the air and work Europe across as many bands and modes as possible.",
    "notes": ["Judges' decisions are final.", "Results announced at the Christmas Dinner."]
  }
}
```

### 5.3 Predicates (closed vocabulary)

A predicate is `{ "<field>": { "<op>": value } }`, or a combinator `{ "all": [...] }`,
`{ "any": [...] }`, `{ "not": {...} }`. Several fields in one object mean *all of them*.

| Ops | Applies to |
|---|---|
| `eq`, `ne`, `in`, `notIn` | any field |
| `inList`, `notInList` | callsign/entity fields (named lists, §8) |
| `gte`, `lte`, `between` | numbers, times |
| `mod: [n, r]` | integers (`minute mod 13 = 0`) |
| `matches` | **only** from a fixed set of named patterns (`specialEventCall`, `portable`, `mobile`, `regionalSecondaryLocator`…), not free regex (constitution III) |
| `present`, `absent` | optional fields (`grid`, `potaRef`…) |

Predicates are used in `contacts.where`, `entry.entrants`, leaderboard filters, multipliers and
bonuses. Every predicate has a deterministic English rendering for the rules page, e.g.
`{"weekday":{"eq":"FRI"},"hour":{"eq":17}}` → "on a Friday between 17:00 and 17:59 UTC".

### 5.4 Fields and dimensions available to predicates and keys

| Group | Fields |
|---|---|
| Worked station | `call` (as logged), `baseCall`, `prefix` (CQ WPX rules), `prefixInitial` (first character, per WAP 2019), `dxcc`, `country`, `continent`, `cqZone`, `ituZone`, `isPortable`, `isMobile`, `isMember` (= `baseCall` in `members` list), `inList:<name>` |
| Location | `grid` (as logged), `grid2` (field), `grid4` (square), `grid6`, `distanceKm` (needs both grids; otherwise country centroids, flagged) |
| References | `potaRef`, `sotaRef`, `wwffRef`, `iota`, `sig`/`sigInfo`, `state`, `cnty`, plus `custom.<name>` from manual entry (§7.3) |
| Radio | `band`, `bandGroup` (HF/VHF/UHF/SHF; overridable), `mode`, `modeGroup` (overridable), `propMode`, `satName`, `txPower` |
| Time (UTC) | `date`, `month`, `day`, `weekday`, `hour`, `minute`, `weekOfYear`, `nthWeekdayOfMonth`, `segment` |
| Own station | `stationCall`, `operator`, `myGrid`, `stationSource` (station/operator/assumed) |

`dimensions` in the rules document defines or overrides named classifications (`modeGroup`,
`bandGroup`, or new ones like `"powerBand"`), each a total mapping with an `else`.

### 5.5 Entities, credit keys, points, aggregation, bonuses

- **`entity.of`** is any field above (or a named dimension). **`validSet`** limits it to a named
  list or a built-in set (`maidenhead:IO,JO` bounding boxes, `dxcc:continent=EU`, `prefixInitials`
  = A–Z without Q plus 2–9). The valid set gives entrants progress as "34 of 53" and enables
  completion bonuses. QSOs whose entity is outside the set don't count (and the upload preview
  says why).
- **`countOncePer`**: list of `entity` plus any dimensions. The earliest QSO per key wins
  (ordering `qsoAt`, then fingerprint).
- **`points.value`**: an integer, or a built-in function: `distanceKm`, `distanceBands` (e.g. 1 pt
  per 100 km). Optional
  `multipliers: [{ "when": predicate, "times": 2, "label": "Double-score minute" }]`, with the
  **highest** matching multiplier applying (not stacking) unless `"stack": true`.
- **`aggregate`**:
  - `{ "kind": "sum" }`: total of credit points.
  - `{ "kind": "best", "per": ["month"], "take": 1 }`: best N credits per bucket, summed
    (e.g. a "Best DX of the month" scheme: the longest contact each month).
  - `{ "kind": "count", "of": "entity" }`: distinct entities, ignoring other key dimensions
    (useful for "whole-year, duplicates removed" leaderboards).
  - Optional `"times": { "distinct": "band" }` for classic contest multipliers (points × number of
    distinct X).
- **`bonuses`**: `completeSet` (`points`, optionally `per: "band"`), `firstToComplete`
  (`points`, contest-wide), `workedList` (bonus for working a named list, e.g. club station
  `G4SDR` on N bands). All are deterministic and computed in reduce.

### 5.6 Segments

`period.segments: [{ "id": "p1", "title": "Period 1 (LF bands)", "start": …, "end": …,
"uploadsCloseAt": …, "contacts": { "bands": ["160m","80m","40m","30m"] } }]`. `segment` becomes a
dimension; leaderboards can be per-segment (`"segment": "p1"`) or whole-contest. Each segment
may narrow the contact filter (the 2018 LF/VHF/HF periods).

### 5.7 Leaderboards and awards

- A leaderboard = `entrants` predicate (list membership, group, declarations) ×
  `contacts` override (e.g. `modeGroup in [CW, VOICE]` for the CW/Phone award) × optional
  `countOncePer`/`aggregate`/`segment` overrides. Each has its own credits and ranking, so one
  upload can rank an entrant on many boards.
- `breakdown: ["modeGroup"]` shows sub-totals as columns (the 2025 CW / DATA / VOICE table).
- **Ranking**: tie-break keys from a fixed set: `score`, `entities` (distinct), `reachedAt` (time
  of the QSO that brought the entrant to the final score; earlier wins), `firstUpload`. Equal on all
  keys gives a shared rank (1, 1, 3).
- **Awards**: `{ leaderboard, places, title }`. Award policy `oneAwardPerEntrant: true` allocates in
  award order; an entrant who already holds an award is skipped and the next eligible entrant gets
  it (2015/2017 schemes). `minimumScore` prevents awarding a zero.

### 5.8 Validation and rules text

The validator rejects unknown fields, unknown lists/dimensions, empty valid sets, overlapping or
gap-filled segments, awards on missing leaderboards, and unbounded keys. It warns for likely
mistakes, such as `countOncePer` lacking `entity`, or a leaderboard identical to another. The
**rules-text generator** renders the whole document as a structured rules page (Who can enter ·
When · What counts · How you score · Categories and awards · Worked examples), with the organiser's
prose inserted. A golden-text test exists for every preset.

### 5.9 Every past SDARC scheme, expressed

These are committed as presets in `contests/presets/` and are the engine's regression suite
(constitution VIII). Each captures its scheme's **intent using today's conventions**: countries and
continents from the current `cty.dat`, current mode groups (decision D11). Reproducing past results
exactly is not a goal.

| Scheme | Key rules expressed as |
|---|---|
| **Worked All Counties 2015** | `entity: custom.county` (manual entry, `validSet: uk-counties-2015`, 88); 3 segments; `countOncePer: [entity, segment]`; declaration `power` locked; propagation excludes RPT/SAT/INTERNET; boards = power × (whole year + each segment); `oneAwardPerEntrant` (16 awards) |
| **Worked All Postcodes 2017** | As 2015 with `entity: custom.postcodeArea` (`uk-postcode-areas`, 124) |
| **UK/EI Locators 2018** | `entity: grid4`, `validSet: uk-ei-squares`; 3 segments, each with its own band list; per-segment boards only; 3 places per segment |
| **Worked All Prefixes 2019** | `entity: prefixInitial` (`validSet: prefixInitials`, 33); boards CW/Phone (power declaration) and MGM via `contacts.where modeGroup`; direct-only |
| **Worked All Prefixes 2020** | `entity: prefix` (WPX); 3 award families incl. "Assisted" = `propMode in [RPT, SAT, INTERNET, ECH]` |
| **Worked All Europe 2021** | `entity: country` + `validSet: countryFile continent EU` (today's CTY data, D11); 3 award families × power as 2020 |
| **Worked All Members 2022** | `entity: baseCall`, `contacts.where isMember`, `countOncePer: [entity, modeGroup(SSB/CW/FM/DATA), bandGroup, day]`; boards: overall + every modeGroup×bandGroup; 6 awards |
| **Worked All Squares 2023** | `entity: grid4`; `countOncePer: [entity]`; members + invited; boards per club |
| **Worked All Europe 2025** | §5.2 example (EU by `continent` from the country file, × band × VOICE/CW/DATA) |
| **UK/EI Locators 2016**, **Members 2016**, **Parishes 2023** | Reviewed from sdarc.net in feature 002 (D7); Parishes uses a custom field with a parish list from feature 003 |

### 5.10 Engine API (sketch)

```ts
validateContest(doc: unknown): { ok: true; contest: Contest; warnings: Issue[] } | { ok: false; errors: Issue[] }
compileContest(contest: Contest, refdata: RefData): CompiledContest   // resolves lists, predicates, dimensions
mapQso(c: CompiledContest, qso: EnrichedQso, entrant: EntrantContext): Credit[]   // pure, per QSO
reduce(c: CompiledContest, board: string, credits: Credit[]): Score               // pure, per entrant
rank(c: CompiledContest, board: string, scores: Score[]): Standing[]
allocateAwards(c: CompiledContest, standings: Record<string, Standing[]>): AwardResult[]
explain(c: CompiledContest, qso: EnrichedQso, entrant): Explanation   // "counted: new country DL on 20m CW" / "not counted: duplicate of 2027-03-04 14:02"
renderRules(c: CompiledContest, locale: 'en-GB'): RulesDocumentView
```

---

## 6. New "Worked All" ideas

All of these are expressible in the §5 vocabulary. Ones marked ★ need one new generic primitive.

| Idea | Rules sketch | Why it's fun |
|---|---|---|
| **Worked All Parks & Peaks** | `entity: any of potaRef / wwffRef / sotaRef`, UK-only valid sets; bonus for activating (own `MY_POTA_REF`) | Gets members outdoors; ADIF 3.1.4 carries the refs. Built in 016 as `parks-peaks-2028` (with the activation bonus); 012's `parks-2028` and `summits-2028` remain as single-programme schemes (see docs/scheme-library.md) |
| **Callsign Bingo** ★ | Each entrant gets a deterministic 5×5 card of targets (prefix initials, countries, squares), seeded and committed like War Machines' fleet; lines and full house earn bonuses | Reuses War Machines' PRNG and commitment; very visual. Built in 011 (ADR-0018; preset `bingo-2028`) |
| **Around the World (Kilometre Club)** | `points: distanceKm`, `countOncePer: [baseCall]`; goal 40,075 km, progress bar circling the globe | Rewards QRP and DX alike; nice progress visual. Built in 012 as `kilometre-2028` |
| **Worked All Fields** | `entity: grid2` (324 fields) with world map progress; bonus per continent's fields completed | Easy to grasp, satisfying map. Built in 012 as `fields-2028` (one bonus for all 324 fields) |
| **Worked All Continents series** | The WAE document with `continent eq AF` / `AS` / `OC`…: Worked All Africa, Asia, Oceania in later years, straight from `cty.dat` (D9) | Zero new engine work; a fresh target each year |
| **Worked All Zones** | `entity: cqZone` × band; complete 40 on one band = bonus | Classic, with a band-by-band grid. Built in 012 as `zones-2028` |
| **Alphabet Soup** | `entity: last letter of suffix` A–Z, `countOncePer: [entity, band]`; bonus per completed alphabet | Beginner-friendly; any QSO helps. Built in 012 as `alphabet-2028` (the `suffixLetter` field, ADR-0019) |
| **Worked All Satellites** | `contacts.where propMode eq SAT`, `entity: satName`, bonus for grids via satellite | For the VHF/UHF crowd. Built in 012 as `satellites-2028` (no squares bonus) |
| **GB Special-Event Hunter** | `contacts.where call matches specialEventCall`, `entity: call` | Busy calendar of UK special events. Built in 012 as `special-events-2028` |
| **Club Net Ladder** | Monthly segments, `entity: baseCall` in members, points for members worked on club nets; per-month winners | Builds club activity month by month. Built in 012 as `net-ladder-2028` |
| **Monthly Mini-Challenges** ★ | A contest with 12 one-month segments, each collecting something different (a new continent focus, a band of the month, club-station hunts) | Fresh goal every month; needs "per-segment rules override". Built in 011 (ADR-0017; preset `monthly-2028`) |

---

## 7. Logs and uploads

### 7.1 Upload flow

1. Entrant signs in (access key) and picks a log file, or drags it onto the page.
2. The browser parses it with the kit parser, normalises and enriches it (DXCC, grids), and runs
   the **preview engine** for every contest open to them: "This log adds **14 new credits** to
   Worked All Europe 2027 (DL 20m CW, …) and **3 new squares** to the club's other open scheme".
   It also lists what doesn't count and why (outside dates, duplicate, not European, no
   locator…).
3. Only QSOs that could count in at least one open contest are sent, in idempotent batches
   (kit import protocol), as **merge** (default) or **replace** ("my log replaces what I uploaded
   before"; old SdarcFunctions semantics).
4. The server re-validates and re-maps every QSO, updates credits and standings, and returns the
   authoritative summary.

### 7.2 Stored QSO fields

Minimal and fixed: worked call, station/operator resolution, time, band (TX; RX kept for
cross-band satellite), mode/submode, grid, prop mode, sat name, POTA/SOTA/WWFF/IOTA/SIG refs,
state/cnty, TX power, my grid. No comments, names, or raw ADIF (constitution VII).

### 7.3 Manual entry and missing fields

Schemes like Counties and Postcodes need values ADIF doesn't carry. A contest can declare
`custom` fields (`{ "id": "county", "label": "County", "list": "uk-counties-2015" }`). The upload
preview then offers a quick table to fill them in for QSOs that need them, and a single-QSO entry
form exists for non-ADIF entrants (replacing the 2015–2021 web forms).

---

## 8. Reference data and lists

- **Country file**: AD1C's `cty.dat` from <https://www.country-files.com/cty/cty.dat> (decision
  D9), parsed by `@sdarc/radio-kit/dxcc`. Its version comes from the file's `=VERnnnnnnnn` marker
  (e.g. `=VER20261130`). Each entity's **continent**, after per-prefix and per-call overrides, is
  what makes a country European, African, Asian and so on, so the same file supports Worked All
  Europe, Africa, Asia or any continent. The file is **updated regularly and automatically**,
  because its overrides correct real callsigns. Open contests follow updates by default (or are
  pinned if their rules say so). Each applied version is recorded, results are rebuilt, and the
  change appears in the contest's public changelog. Versions freeze when uploads close
  (constitution V).
- **Named lists**: `members` (synced daily by cron from a configured CSV URL, callsign column
  only, plus admin overrides), `invited`, and static versioned lists (`uk-ei-squares`,
  `uk-postcode-areas`, `uk-counties-2015`, `parishes-2023`). List entries may carry a `group` (club).
- Membership changes mid-contest do not rewrite history automatically: by default membership is
  evaluated **at QSO time** using the list's change history, so joining in June doesn't
  retro-credit February (configurable per contest: `membershipAt: "qso" | "now"`).

---

## 9. Website (blue and white)

### Look and feel

Clean, airy, confident, in the club's look from new.sdarc.net (feature 021, owner 2026-12-05):
a white sticky header, navy gradient page banners, brand-blue actions and table headings, a red
call to action for Register only, rounded cards, a dark footer; Roboto headings over Inter text,
both served by the site. Gold, silver and bronze are used **only** for podium medals. Light and dark
modes (dark = navy and slate surfaces with light text).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--wa-navy` | `#0B2A4A` | `#0B2A4A` | Page banners (gradient to `--wa-navy-deep`) |
| `--wa-blue` | `#1474C4` | `#6AAEF0` | Primary buttons, links, progress fills |
| `--wa-cta` | `#D7372A` | `#D7372A` | The Register call to action only |
| `--wa-sky` | `#F3F8FD` | `#16233A` | Panels, cards |
| `--wa-line` | `#E2E8F0` | `#24324A` | Decorative dividers and grid lines |
| `--wa-control` | `#6B7280` | `#8193AD` | Input and control borders (≥ 3:1) |
| `--wa-white` | `#FFFFFF` | `#111A2B` | Surfaces (header, cards, tables) |
| `--wa-page` | `#F7F8FA` | `#0B1220` | Page background |
| `--wa-ink` | `#1F2937` | `#E8EDF5` | Body text (≥ 7:1 on the page and panels) |

The full set (muted text, focus, danger, success, warning and "on" colours) is in
`apps/web/src/theme.css` (feature 004). `--wa-line` is too light for a control border
(1.4:1 on white), so controls use `--wa-control`.

All values are checked in both themes by an automated contrast test (`apps/web/src/contrast.test.ts`).

### Views

| View | Contents |
|---|---|
| **Home** | Hero with the current contest(s), countdown to close, top-5 leaderboard teaser, "Upload your log" call to action, recent activity ("G4OED just worked Andorra on 6m") |
| **Contest** | Tabs: Overview · **Rules** (generated) · Leaderboards · Activity · Results (when final) |
| **Leaderboard** | Sortable table with breakdown columns, category/club switcher, entrant search, movement arrows since last week |
| **Entrant page** | Score card per contest, **progress grid** (entities × bands/mode groups, worked ✓ / needed ·), map for geographic entities, "what you need next" suggestions, QSO explanation drawer |
| **Upload** | Drag and drop, per-contest preview, fill-in for missing custom fields, merge/replace |
| **Results** | Podium per award, full final tables, adjustments listed, printable certificates (HTML/CSS print, A4 landscape) |
| **Hall of Fame** | Every scheme by year with winners, including archived pre-2026 results |
| **Help** | How to export ADIF from common loggers, SCC/operator rules, FAQs |

---

## 10. Contest lifecycle

`draft` (organiser editing, validated, previewable) → `published` (rules visible, not yet open) →
`open` → `closed` (after `end`, uploads still accepted for QSOs in the period until
`uploadsCloseAt`) → `judging` (uploads frozen; organiser adjustments) → `final` (results and
awards published, immutable). The cron advances time-based transitions; `judging` → `final` is an
explicit organiser action. Rules amendments are allowed in `published`/`open`/`closed` via the
audited command, with a public changelog (constitution V).

---

## 11. Data model (D1, sketch)

`entrants`, `credentials`, `sessions` (kit) · `lists`, `list_entries` (with `valid_from`/`valid_to`)
· `contests` (id, status, rules_json, rules_hash, refdata_versions, times) · `contest_amendments`
· `entries` (contest × entrant, declarations, group, first upload) · `qsos` (entrant, fingerprint
UNIQUE, minimal fields) · `credits` (contest, board, entrant, key UNIQUE, qso_id, points, qso_at)
· `standings` (projection) · `adjustments` (audited) · `awards` (final allocation) · `imports`,
`import_batches` (kit) · `archive_results` (historical schemes) · `settings`, `audit_log`,
`rate_limits`.

---

## 12. Phased delivery

| Phase | Scope | Outcome |
|---|---|---|
| 0 | 001 radio-kit (pure packages first, then auth/ops), War Machines migrated | Shared code in one place |
| 1 | 002 engine + 003 refdata + presets for all twelve historical schemes with golden tests | The engine can express SDARC's history |
| 2 | 004 entrants, 005 uploads, 006 site, 009 bootstrap | **First live contest: a re-run of a past format** (D1: Worked All Europe 2027) |
| 3 | 007 lifecycle/results/certificates, 008 admin CLI complete | Winners at the Christmas Dinner |
| 4 | 010 playground, §6 ideas needing new primitives (Bingo, per-segment rules) | Next year's scheme designed in an afternoon |

---

## 13. Acceptance criteria (product level)

1. All twelve historical schemes validate and score their fixture logs to golden results.
2. If 2025 data is available (D4), scoring it with the WAE 2025 preset gives a per-entrant
   comparison with the published table (M0KYB 1,077 · G4OED 804 · M1DST 742 · …). Every difference
   is attributed to today's data and conventions (accepted, D11) or to a bug (fixed).
3. A brand-new contest can be created, previewed against a real log, and opened with no code change.
4. Incremental scoring equals a full rebuild for randomized upload orders and batch splits
   (property test).
5. An entrant can upload a 20,000-QSO ADIF on a mid-range phone and see a preview in under 10 s;
   the Worker stays within Free-plan CPU on every batch.
6. The rules page for every preset is generated, readable, and matches scoring (golden text).
7. Awards respect `oneAwardPerEntrant`; certificates print on A4.
8. WCAG 2.2 AA across all views, mobile through desktop; contrast test passes for both themes.
9. A fresh club installation via `npm run setup` works with no source edits.

---

## 14. Product decisions (2026-12-01)

Answered by the product owner ("go with the recommendations"); feature specs build on these.

- **D1. First live contest: Worked All Europe 2027** (1 Jan – 30 Nov 2027, uploads close 5 Dec).
  Fully automatic from callsigns via the country file, no locators or manual entry needed, and
  the 2025 table exists to validate the engine against.
- **D2. Entrants: members plus invited clubs** (Swindon, Andover), as in 2022–2023. Lists come
  from the membership CSV sync plus admin edits (§8). (SWL entry, originally part of D2, is
  withdrawn by D12.)
- **D3. No power categories** for WAE 2027 (dropped since 2022). The engine still supports entry
  declarations so the 2015–2021 presets remain expressible.
- **D4. Historical data:** if the SdarcFunctions Azure Table data (2022–2025) can be exported,
  it seeds golden tests and the hall of fame (kept in `data/private/`, never committed). Not
  blocking: presets get synthetic fixture logs regardless.
- **D5. radio-kit distribution: GitHub tag dependencies** (`github:m1dst/radio-kit#vX.Y.Z`); no
  npm publishing account needed. Revisit if installs become slow.
- **D6. Scrabble is out of scope.** It is a different game (best single contact per month with
  time-window multipliers) and will live in its own repository, consuming `@sdarc/radio-kit`
  like War Machines. Worked All neither runs nor archives it. The generic `best`-per-bucket
  aggregation stays in the engine (useful for e.g. "best DX each month"); the Scrabble points
  function does not.
- **D7. Other archive schemes** (Worked All Parishes 2023, UK/EI Locators 2016, Members 2016) are
  reviewed and added as presets and hall-of-fame entries in feature 003/007.
- **D8. Hosting:** setup supports an optional custom domain; SDARC's installation will use
  `workedall.sdarc.net` if the domain's DNS is on Cloudflare, otherwise the default
  `*.workers.dev` URL. No code depends on the hostname (constitution II).
- **D9. Countries come from AD1C's `cty.dat`** (country-files.com), using each entity's
  continent as shown in the file, including overrides. "European" = continent EU, which gives 73
  entities as of `VER20261130`, including the CQ/WAE-only ones (Sicily, Shetland, European Turkey,
  Bear Island, Vienna UN centre), as in 2025. The file is updated regularly and automatically.
- **D10. Digital voice is Voice.** DMR, D-STAR, C4FM, FreeDV and M17 (ADIF `DIGITALVOICE` and
  its submodes) count in the Voice mode group for WAE 2027 (2025 counted them as Data).
- **D11. Old schemes use today's conventions.** Historical presets capture each scheme's intent,
  but use current data and conventions: countries and continents from the current `cty.dat` (as if
  the old contests had used it too) and current mode groups. Exact reproduction of past results,
  and parity with SdarcFunctions' old lookup, are not goals. Differences are noted in each
  preset's interpretations.

Added 2026-12-02 (feature 004 clarification):

- **D12. No short-wave listener entry.** Every entrant is a licensed amateur identified by a
  callsign. Listener entry is removed from the rules vocabulary, presets and generated rules
  pages; the historical presets keep their scores (D11). Supersedes the SWL part of D2.

---

## 15. Source references

- War Machines: `L:\Projects\Radio\SDARC\WarMachines` ([github.com/m1dst/warmachines](https://github.com/m1dst/warmachines)),
  especially `docs/ARCHITECTURE.md` and ADRs 0003, 0004, 0011, 0014, 0018.
- SdarcFunctions: [github.com/m1dst/SdarcFunctions](https://github.com/m1dst/SdarcFunctions):
  `AdifLogImporter.cs` (WAM 2022, WAS 2023, WAE 2025 scoring), `PrefixProcessorService.cs`,
  `MembershipService.cs`.
- Past schemes on sdarc.net: Worked All Counties (2015), Postcodes (2017), UK/EI Locators (2018),
  Prefixes (2019, 2020), Europe (2021, 2025), Members (2022), Squares (2023).
