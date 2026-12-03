---
description: "Task list for 002 Contest Rules Engine"
---

# Tasks: Contest Rules Engine

**Input**: Design documents from `specs/002-contest-rules-engine/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first. The constitution (VIII) requires every primitive to be
specified by a failing test before implementation, and every historical scheme to be proven
against golden results.

**Paths**: relative to the Worked All repository root. The engine lives in
`packages/rules-engine/`; presets and fixtures in `contests/`.

**External dependency**: radio-kit **v0.1.0** (`ham`, `dxcc`, including `locatorCentre`/`distanceKm`)
from 001. Until it is tagged, develop against `npm link` to a local `radio-kit/`. The pin check
blocks merging to `main` until the tag exists.

**Story order**: US1 (P1) → US2 (P1) → US3 (P1) → US6 (P2) → US5 (P2) → US7 (P3) → US4 (P2).
**Why US4 is last despite P2**: the presets are integration proofs that use primitives from every
other story. Several historical schemes need US7 primitives (periods, declarations, custom
fields), so US4 is split. **US4a** (Members 2022, Squares 2023, Europe 2025, Europe 2027) needs
only US1–US6. **US4b** (Counties 2015, Postcodes 2017, UK/EI 2018, Prefixes 2019/2020,
Europe 2021) needs US7.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Create `packages/rules-engine/package.json` (`"name": "@worked-all/rules-engine"`, `"type": "module"`, `"main"`/`"types"`/`"exports"` → `./src/index.ts`, dependency `@sdarc/radio-kit` via the root, devDependencies `fast-check`), `packages/rules-engine/tsconfig.json` extending `../../tsconfig.base.json`, and add the package to the root workspaces (root `package.json` from 001 T029)
- [X] T002 [P] Add the root `vitest.config.ts` with project `rules-engine` (Node) and project `rules-engine-workers` (`@cloudflare/vitest-pool-workers`, for tests and benchmarks), and project `rules-engine-browser` (jsdom), and root scripts `"test"`, `"bench"`, `"contest": "tsx scripts/contest.ts"` _(Workers via @cloudflare/vitest-plugin and jsdom; runtime-neutral fixture pipeline in test/helpers/pipeline.ts)_
- [X] T003 [P] Add the root `eslint.config.js` (from radio-kit's config) with `no-restricted-globals`/`no-restricted-properties` banning `eval`, `Function`, `Date.now`, `new Date()` without arguments, `Math.random` and `localeCompare` under `packages/rules-engine/src/**` (constitution IV; research R7)
- [X] T004 [P] Create the directories `packages/rules-engine/src/{registry,schema,validate,compile,enrich,score,explain,rules-text}/`, `packages/rules-engine/test/{unit,property,validator,golden}/`, `packages/rules-engine/bench/`, `contests/schema/`, `contests/presets/__fixtures__/`
- [X] T005 [P] Add `docs/decisions/0002-rules-document-json-registry.md` (research R1), `0003-map-reduce-credits.md` (R2–R4), `0004-closed-vocabulary-named-patterns.md` (R6), `0005-historical-presets-today-conventions.md` (D11); and create `docs/TRACEABILITY.md` (columns Requirement · Spec · Test file(s) · Status) seeded with every FR and SC of 001 and 002 (constitution workflow)

---

## Phase 2: Foundational (blocking)

**Purpose**: types, the registry skeleton and the fixture harness that every story builds on.

- [X] T006 Define the document types in `packages/rules-engine/src/schema/types.ts` exactly as contracts/rules-document.md (Contest, Period, Segment, Entry, Declaration, ContactFilter, Predicate, Classification, Entity, ValidSet, Points, Aggregate, Bonus, CustomField, Leaderboard, Award, TieBreak, `referenceData`), and the engine types in `packages/rules-engine/src/types.ts` per data-model.md (RefData, ListSnapshot, CompiledContest, CompiledBoard, EntrantContext, EnrichedQso, CandidateCredit, Score, Standing, AwardResult, Explanation, Issue, RulesView)
- [X] T007 Implement the registry framework in `packages/rules-engine/src/registry/registry.ts`: a `Descriptor` shape `{ name, kind, valueType, validate(operand, path) → Issue[], compile(operand) → (value) → boolean, describe(operand) → string (en-GB) }`, used by fields, operators, dimensions, functions, aggregates, bonuses, tie-breaks and patterns. Add a coverage test `packages/rules-engine/test/unit/registry-coverage.test.ts` asserting every registered item has non-empty `describe` output (spec FR-061 invariant 5)
- [X] T008 [P] Implement `packages/rules-engine/test/helpers/fixtures.ts`: load a fixture dir (`entrants.json`, `log-*.adi` parsed with kit `adif` + `ham.normalizeQso`, `lists/*.json` → ListSnapshot, a synthetic country table from `@sdarc/radio-kit/testing` or a fixture `cty.dat`), and `scoreFixture(contest, fixture)` → `{ standings, awards, explanations }`
- [X] T009 [P] Implement `packages/rules-engine/test/helpers/golden.ts`: compare against `expected.json` / `rules.expected.md`, with `UPDATE_GOLDEN=1` to rewrite (only for deliberate changes, noted in the PR)
- [X] T010 Create the synthetic country file `contests/presets/__fixtures__/_shared/cty-test.dat` (`cty.dat` format) with the entities the fixtures need: G, GM, GW, GI, EI, DL, F, I, *IT9, EA, EA8, PA, ON, OE, SP, OK, UA (EU), UA9 (AS via override), PY, P2, W, VE, JA, with `=VER20261130` (never the real file, 001 research R6)

**Checkpoint**: `npm test -w @worked-all/rules-engine` runs (registry coverage only).

---

## Phase 3: User Story 1 - Score a contest from its rules document (P1) 🎯 MVP

**Goal**: map/merge/reduce with the core vocabulary; a WAE-style contest scores correctly and incrementally.
**Independent Test**: WAE fixture scores to hand-checked credits; 1,000 random partitions and orders give identical results (quickstart US1).

### Tests (write first, must fail)

- [X] T011 [P] [US1] `packages/rules-engine/test/unit/operators.test.ts`: every operator in contracts/rules-document.md "Predicates" (`eq ne in notIn inList notInList gte lte between mod present absent matches`) over every field type it allows, combinators `all any not`, and the missing-value rule: "A missing value makes every operator false except `absent` (true) and `ne`/`notIn`/`notInList` (false, conservatively)"
- [X] T012 [P] [US1] `packages/rules-engine/test/unit/enrich.test.ts`: each field group in contracts/rules-document.md "Fields" derived correctly (WPX `prefix` and `prefixInitial` from kit (`PA0→P`, `2E0→2`); `continent` with the UA9 override; `country` is the entity id, and `IT9`, `GM/s` and `TA1` give distinct non-null values while `dxcc` is null for them; `grid2/4/6`; UTC time fields including `weekday` and `nthWeekdayOfMonth`; `distanceKm` integer with `distanceApprox` fallback to country centres) and **lazy**: only fields in `needs` are computed (spy test)
- [X] T013 [P] [US1] `packages/rules-engine/test/unit/dimensions.test.ts`: default `modeGroup` (VOICE = `SSB AM FM DIGITALVOICE DMR DSTAR C4FM FREEDV M17`, CW = `CW`, else DATA, decision D10) and default `bandGroup` (LF/MF 2190m–160m, HF 80m–10m, VHF 8m–1.25m, UHF 70cm–23cm, SHF 13cm+; research R5); document overrides; `else` required
- [X] T014 [P] [US1] `packages/rules-engine/test/unit/map.test.ts`: contact filter (period with **inclusive start, exclusive end**, bands, modes, propagation exclude/only, station operatorCredit/excludeStations), credit key canonical form `DL|20m|VOICE` with percent-encoded values (research R3), points value 1, per-board output
- [X] T015 [P] [US1] `packages/rules-engine/test/unit/merge-reduce.test.ts`: `compareCredits` total order (qsoAt, then fingerprint); `winnersOf` keeps the minimum; `reduceBoard` `sum` totals, `breakdown` by modeGroup, `entities` distinct count, `reachedAt` = max qsoAt of winners with points > 0 (research R4); spec US1 AS1 (DL 20m CW + 20m FT8 + 40m SSB + repeat → 3); CQ/WAE-only entities (IT9, GM/s) each earn their own credit; `rulesHash` is equal for documents differing only in key order and differs when any value changes
- [X] T016 [P] [US1] `packages/rules-engine/test/property/partition.test.ts` (fast-check): for generated QSO multisets and the WAE fixture contest, any partition and any ordering gives deep-equal `Score`s (engine-api invariants 1–2; SC-002 with `numRuns: 1000`); and purity: two runs give deep-equal output (invariant 3)
- [X] T017 [P] [US1] `packages/rules-engine/test/property/totality.test.ts`: `mapQso` never throws for arbitrary `NormalizedQso` values (missing grid, unknown call, odd modes) under the WAE contest (invariant 6)

### Implementation

- [X] T018 [P] [US1] Register the operators in `packages/rules-engine/src/registry/operators.ts` and the named patterns in `packages/rules-engine/src/registry/patterns.ts` (`specialEventCall`, `portable`, `mobile`, `maritimeMobile`, `regionalSecondaryLocator`), each with `compile` and `describe` (T011)
- [X] T019 [P] [US1] Register the fields in `packages/rules-engine/src/registry/fields.ts` (all groups in the contract, with value types and labels) and implement `enrichQso` in `packages/rules-engine/src/enrich/enrich.ts` using `@sdarc/radio-kit/ham` and `/dxcc` (T012)
- [X] T020 [P] [US1] Implement the default and document dimensions in `packages/rules-engine/src/registry/dimensions.ts` (T013)
- [X] T021 [US1] Implement `compileContest` in `packages/rules-engine/src/compile/compile.ts`: predicates → closures (no `eval`), `needs` analysis, `cacheKey = rulesHash + countryVersion + list versions`, and `CompiledBoard.contactTest/keyOf/pointsOf`
- [X] T022 [US1] Implement `mapQso` in `packages/rules-engine/src/score/map.ts` (T014)
- [X] T023 [US1] Implement `compareCredits`, `winnersOf` in `packages/rules-engine/src/score/merge.ts` and `reduceBoard` (`sum`, breakdown, entities, reachedAt) in `packages/rules-engine/src/score/reduce.ts` (T015–T017)
- [X] T024 [US1] Implement `rulesHash` in `packages/rules-engine/src/schema/hash.ts` using kit `canonicalJson` + `sha256Hex`, and export the public API in `packages/rules-engine/src/index.ts` per contracts/engine-api.md
- [X] T025 [US1] Create the US1 fixture `contests/presets/__fixtures__/wae-core/` (one entrant, about 25 QSOs covering every US1 acceptance scenario, including a DMR contact counted as Voice) with hand-computed `expected.json`, and the test `packages/rules-engine/test/golden/wae-core.test.ts`
- [X] T026 [US1] Implement `scripts/contest.ts score <rules.json> --log <file.adi> --entrant <CALL> [--cty <file>]` printing the totals, breakdown and credits table

**Checkpoint**: MVP: a WAE-style contest scores deterministically and incrementally.

---

## Phase 4: User Story 2 - Validate a rules document (P1)

**Goal**: located, plain-English errors and warnings; generated JSON Schema.
**Independent Test**: broken-document suite gives the expected codes and paths; all presets valid (quickstart US2).

### Tests

- [X] T027 [P] [US2] `packages/rules-engine/test/validator/` suite: one JSON file per broken document plus `expected.json` of `{code, path, severity}`: unknown property; wrong `schema`; unknown field, operator or pattern (with suggestions from edit distance ≤ 2); award → missing leaderboard ("award \"winner\" refers to leaderboard \"overal\", which doesn't exist (did you mean \"overall\"?)"); `end ≤ start`; `uploadsCloseAt < end`; overlapping segments; segment outside the period; empty valid set; unknown list; dimension without `else`; `countOncePer` with an unknown dimension; limits exceeded (> 256 KB, > 20 leaderboards, > 50 awards, nesting > 8, > 50 list references); `id` not matching `[a-z0-9][a-z0-9-]{1,47}`; `title` > 80; `tagline` > 160; declaration with < 2 or > 12 options; award `places` outside 1–10; multiplier `times` outside 2–10
- [X] T028 [P] [US2] Warnings in the same suite `packages/rules-engine/test/validator/`: `countOncePer` without `entity`; two identical leaderboards; an award that can never be won; segment gaps
- [X] T029 [P] [US2] `packages/rules-engine/test/validator/determinism.test.ts`: validating the same document twice gives identical results, and a document containing strings like `"constructor"`, `"__proto__"` or `"eval(...)"` is treated as data only (spec US2 AS4)

### Implementation

- [X] T030 [US2] Implement structural validation (types, required and unknown properties, limits) in `packages/rules-engine/src/validate/structure.ts`, driven by the registry
- [X] T031 [US2] Implement semantic validation (references, dates, segments, valid sets, dimensions, warnings, suggestions) in `packages/rules-engine/src/validate/semantic.ts`, and `validateContest` in `packages/rules-engine/src/validate/index.ts` returning `{ok, contest|errors, warnings}` with JSON Pointer paths
- [X] T032 [US2] Implement `contestJsonSchema()` in `packages/rules-engine/src/schema/json-schema.ts`, generated from the registry; script `scripts/gen-schema.ts` writes `contests/schema/contest@1.schema.json`; a test fails if the committed file is stale
- [X] T033 [US2] Add `scripts/contest.ts validate <files…>` (exit 1 on any error) and `"$schema"` support so VS Code autocompletes presets

---

## Phase 5: User Story 3 - Rules page generated from the rules (P1)

**Goal**: `renderRules` → RulesView → Markdown; every primitive described.
**Independent Test**: golden rules text for the WAE core fixture; changing a rule changes the text (quickstart US3).

### Tests

- [X] T034 [P] [US3] `packages/rules-engine/test/unit/rules-text.test.ts`: section order *At a glance · Who can enter · When · What counts · How you score · Leaderboards and awards · Aim and notes · Changes* (research R8); the predicate `{"weekday":{"eq":"FRI"},"hour":{"eq":17}}` renders "on a Friday between 17:00 and 17:59 UTC"; the mode-group table lists DMR under Voice; a three-segment document renders a periods table with dates, bands and deadlines; the worked example has two credits and one duplicate (as the home-page mockup); with a two-entry changelog the Changes section lists them in date order, and with no changelog it is absent
- [X] T035 [P] [US3] `packages/rules-engine/test/golden/rules-text.test.ts`: `contests/presets/__fixtures__/wae-core/rules.expected.md`; and a mutation check: changing `countOncePer` changes the "How you score" section

### Implementation

- [X] T036 [US3] Implement `describe()` phrases (en-GB) for every registry item in their registry files, and `packages/rules-engine/src/rules-text/phrases.ts` for dates ("1 January 2027"), lists, and plurals
- [X] T037 [US3] Implement `renderRules` in `packages/rules-engine/src/rules-text/render.ts` (RulesView per data-model) and the worked-example synthesiser in `packages/rules-engine/src/rules-text/example.ts`
- [X] T038 [US3] Implement `rulesViewToMarkdown` in `packages/rules-engine/src/rules-text/markdown.ts`, and `scripts/contest.ts rules <file>`

---

## Phase 6: User Story 6 - Leaderboards, rankings and awards (P2)

**Goal**: multiple boards with entrant and contact filters, ranking with tie-breaks, award allocation.
**Independent Test**: fixture with clubs and ties gives the expected standings and awards.

### Tests

- [X] T039 [P] [US6] `packages/rules-engine/test/unit/boards.test.ts`: entrant predicates (`callsign inList`, `group`, `swl`, `declaration.<id>`); narrowing `contacts` overrides ANDed with the top level; `countOncePer`/`aggregate`/`segment` overrides; `breakdown` ≤ 2 dimensions; `hidden` boards excluded from public output; spec US6 AS2 (Andover board)
- [X] T040 [P] [US6] `packages/rules-engine/test/unit/rank.test.ts`: tie-breaks `score:desc`, `entities:desc`, `reachedAt:asc`, `firstUploadAt:asc`; competition ranking 1, 1, 3; spec US6 AS1
- [X] T041 [P] [US6] `packages/rules-engine/test/unit/awards.test.ts`: places; `minimumScore` default 1 → "not awarded" (US6 AS3); `oneAwardPerEntrant` allocates in document order and passes skipped awards to the next eligible entrant (engine-api invariant 7)

### Implementation

- [X] T042 [US6] Extend `compileContest` and `mapQso` for per-board entrant tests and overrides in `packages/rules-engine/src/compile/boards.ts`
- [X] T043 [US6] Implement `rankBoard` in `packages/rules-engine/src/score/rank.ts` and the tie-break registry in `packages/rules-engine/src/registry/tiebreaks.ts`
- [X] T044 [US6] Implement `allocateAwards` in `packages/rules-engine/src/score/awards.ts`
- [X] T045 [US6] Create the fixture `contests/presets/__fixtures__/boards-awards/` (6 entrants in 2 groups, deliberate ties) with `expected.json`, and a golden test

---

## Phase 7: User Story 5 - Explain any contact (P2)

**Goal**: `explainQso` with stable codes and en-GB messages.
**Independent Test**: fixture with one QSO per reason code (quickstart US5).

### Tests

- [X] T046 [P] [US5] `packages/rules-engine/test/unit/explain.test.ts`: every code in contracts/explanations.md, in the stated precedence order (first failing check wins), with exact messages for the WAE core fixture; `ALREADY_CREDITED` names the earlier QSO's call, date and time (US5 AS1); `ENTITY_UNKNOWN` names the country-file version (US5 AS2)
- [X] T047 [P] [US5] `packages/rules-engine/test/property/explain-consistency.test.ts`: `outcome === "counted"` if and only if the candidate is the winner (engine-api invariant 4)

### Implementation

- [X] T048 [US5] Implement `explainQso` in `packages/rules-engine/src/explain/explain.ts` and the message templates in `packages/rules-engine/src/explain/messages.ts` (reusing rules-text phrases for `FILTER_NOT_MET`)
- [X] T049 [US5] Add `scripts/contest.ts explain <rules> --log <adi> --entrant <CALL>` printing one line per QSO and board

---

## Phase 8: User Story 7 - Richer scoring shapes (P3)

**Goal**: segments, best-N, count, distinct multiplier, function points and multipliers, bonuses, declarations, custom fields, membership at QSO time, reference-data policy and reclassification.
**Independent Test**: one fixture per primitive with expected scores and rules text.

### Tests

- [X] T050 [P] [US7] `packages/rules-engine/test/unit/segments.test.ts`: segment dimension, null outside segments, per-segment contact narrowing (UK/EI 2018 bands), board `segment` scope
- [X] T051 [P] [US7] `packages/rules-engine/test/unit/aggregates.test.ts`: `best {per:[month], take:1}` with `distanceKm` points (US7 AS2), `count {of}`, `times {distinct}`; `reachedAt` per research R4 for each
- [X] T052 [P] [US7] `packages/rules-engine/test/unit/points.test.ts`: `distanceKm`, `distanceBands {km}` (integer division), multipliers (highest wins, or all when `stack`), multiplier labels in the explanation
- [X] T053 [P] [US7] `packages/rules-engine/test/unit/bonuses.test.ts`: `completeSet` once, at the completing QSO, optionally `per` a dimension (US7 AS1, 53 squares → +10); `firstToComplete` applied in rank; `workedList`
- [X] T054 [P] [US7] `packages/rules-engine/test/unit/entry.test.ts`: declarations (`lock: "on-first-upload"`: `checkDeclarationChange` returns `DECLARATION_LOCKED` after the first upload and `DECLARATION_UNKNOWN_OPTION` for a value outside `options`, US7 AS3); custom fields (`custom.<id>` with `validSet`, `required`, `appliesWhen`) producing `FIELD_MISSING` when absent; SWL entrants relax station resolution; `membershipAt: "qso"` uses `validFrom ≤ qsoAt < validTo` versus `"now"`
- [X] T055 [P] [US7] `packages/rules-engine/test/unit/refdata.test.ts`: `referenceData.countryFile` `follow` versus `pinned`; scores carry versions; `reclassify(ccOld, ccNew, qso)` is true exactly for QSOs whose call moves country or continent between two synthetic country files (FR-032)

### Implementation

- [X] T056 [US7] Implement segments in `packages/rules-engine/src/compile/segments.ts`
- [X] T057 [US7] Implement `best`, `count` and `times` aggregates in `packages/rules-engine/src/registry/aggregates.ts` and extend `reduceBoard`
- [X] T058 [US7] Implement point functions and multipliers in `packages/rules-engine/src/registry/functions.ts`
- [X] T059 [US7] Implement bonuses in `packages/rules-engine/src/registry/bonuses.ts` (`completeSet`, `workedList` in reduce; `firstToComplete` in `rank.ts`)
- [X] T060 [US7] Implement declarations, custom fields, SWL handling and membership-at-time and `checkDeclarationChange` in `packages/rules-engine/src/compile/entry.ts` and `enrich.ts`
- [X] T061 [US7] Implement `referenceData` policy and `reclassify` in `packages/rules-engine/src/score/reclassify.ts`
- [X] T062 [US7] Add `describe()` phrases and rules-text sections for every US7 primitive in `packages/rules-engine/src/registry/*.ts` and `packages/rules-engine/src/rules-text/render.ts` (registry coverage test stays green)

---

## Phase 9: User Story 4 - Every past SDARC scheme, expressed and proven (P2)

**Goal**: twelve historical presets (today's conventions, D11) + WAE 2027, each with fixtures, expected results and golden rules text.
**Independent Test**: `npm test -- presets` all green (quickstart US4).
**Reference lists**: fixtures carry the subsets they use. The **full** lists (UK counties 2015
(88), postcode areas (124), UK/EI squares (53), parishes 2023) come from feature 003 and
are required before T081. Europe presets use the country file, not lists (D11).

### US4a: after US6

- [X] T063 [P] [US4] `contests/presets/wae-2027.json` exactly as the example in contracts/rules-document.md (D1, D2, D3, D9, D10; awards Overall + Swindon + Andover, `oneAwardPerEntrant: false`) with fixture `__fixtures__/wae-2027/` (2 clubs, a DMR contact, a WAE-only entity IT9 counting as Europe, a UA9 call not counting), `expected.json` and `rules.expected.md`
- [X] T064 [P] [US4] `contests/presets/wae-2025.json` (1 Jan–1 Dec 2025; same structure as WAE 2027 with 2025 dates; `country` entity with continent EU from the current country file and the current mode groups, D11) with fixture and expected results, plus `interpretations` noting that 2025 itself counted DMR as Data and used a 2025 country file
- [X] T065 [P] [US4] `contests/presets/wam-2022.json` (members only; `entity: baseCall` with `contacts.where isMember`; `countOncePer [entity, modeGroup(SSB/CW/FM/DATA), bandGroup(HF/VHF/UHF/SHF as 2022: 6m/4m/2m VHF, 70cm UHF, other cm SHF, rest HF), day]`; boards overall + every modeGroup × bandGroup; awards overall + top 5 combinations, as 2022) with a fixture proving spec US4 AS1 (3 credits)
- [X] T066 [P] [US4] `contests/presets/was-2023.json` (1 Mar–1 Dec 2023; `entity: grid4`; `countOncePer [entity]`; members + invited; boards overall + per club; awards Club Winner and Overall Winner) with fixture (including a QSO without a locator → `FIELD_MISSING`)

### US4b: after US7

- [X] T067 [P] [US4] `contests/presets/wac-2015.json` (1 Feb–1 Nov 2015; 3 segments Feb–Apr, May–Jul, Aug–Oct; `entity: custom.county` with list `uk-counties-2015`; declaration `power` 10W/50W/100W/400W locked on first upload; propagation excludes RPT, SAT, INTERNET, ECH; boards power × (whole year `countOncePer [entity]` + each segment `[entity, segment]`); `oneAwardPerEntrant: true`) with a fixture proving spec US4 AS4
- [X] T068 [P] [US4] `contests/presets/wapc-2017.json` (as 2015 with `custom.postcodeArea`, list `uk-postcode-areas`, 1 Mar–1 Dec 2017, segments Mar–May, Jun–Aug, Sep–Nov)
- [X] T069 [P] [US4] `contests/presets/ukei-2018.json` (1 Feb–1 Dec 2018; `entity: grid4` with list `uk-ei-squares`; segments P1 Feb–Apr bands 160m/80m/40m/30m, P2 May–Aug bands 6m/4m/2m/70cm/23cm and up, P3 Sep–Nov bands 20m/17m/15m/12m/10m; per-segment boards only, 3 places each; direct only) with a fixture proving spec US4 AS3
- [X] T070 [P] [US4] `contests/presets/wap-2019.json` (1 Mar–1 Dec 2019; `entity: prefixInitial`, `validSet builtin prefixInitials` (33); boards CW/Phone (`modeGroup in [CW, VOICE]`) × power declaration, and MGM (`modeGroup eq DATA`); direct only; 5 awards) with a fixture proving spec US4 AS2 (PA0/PY2/P29 → 1 credit "P")
- [X] T071 [P] [US4] `contests/presets/wap-2020.json` (1 Feb–1 Dec 2020; `entity: prefix` (WPX); families CW/Phone × power, MGM, and Assisted = `propMode in [RPT, SAT, INTERNET, ECH]`; 6 awards; `interpretations`: "prefix" taken as the full WPX prefix, research R10)
- [X] T072 [P] [US4] `contests/presets/wae-2021.json` (1 Apr–1 Dec 2021; `entity: country`, `validSet countryFile continent EU` (D11, replacing the 70-country 2021 checklist); families as 2020; 6 awards) with a fixture proving spec US4 AS5 (a repeater contact counts only for Assisted)
- [X] T073 [US4] Review the three unreviewed archive schemes on sdarc.net (Worked All UK/EI Locators 2016, Worked All Members 2016, Worked All Parishes 2023; decision D7) and record their rules, dates, awards and interpretations as a new section "R14. Archive schemes 2016 and Parishes 2023" in `specs/002-contest-rules-engine/research.md`, flagging anything the vocabulary cannot express
- [X] T074 [P] [US4] `contests/presets/ukei-2016.json` per T073 (`entity: grid4`, list `uk-ei-squares`, today's conventions, D11) with fixture, `expected.json` and `rules.expected.md`
- [X] T075 [P] [US4] `contests/presets/wam-2016.json` per T073 (members-only `baseCall` entity, today's mode and band groups, D11) with fixture, `expected.json` and `rules.expected.md`
- [X] T076 [P] [US4] `contests/presets/wapa-2023.json` per T073 (`entity: custom.parish`, list `parishes-2023` from feature 003; fixture carries a subset) with fixture, `expected.json` and `rules.expected.md`
- [X] T077 [US4] `packages/rules-engine/test/golden/presets.test.ts`: run in all three Vitest projects (Node, Workers, jsdom) with identical results (FR-041): for every file in `contests/presets/*.json`, it validates with no errors, scores its fixture to `expected.json`, and renders `rules.expected.md` _(all 13 presets and 2 fixtures pass identically in Node, workerd and jsdom (test/runtime/presets.runtime.test.ts))_
- [X] T078 [US4] Each preset's `text.interpretations` in `contests/presets/*.json` records every ambiguity resolved from its sdarc.net page (research R10), and each preset links its source page in `text.notes`

---

## Phase 10: Polish & cross-cutting

- [X] T079 [P] Workerd benchmark `packages/rules-engine/bench/map.bench.ts`: 500 QSOs × 3 contests (WAE 2027, WAS 2023, WAM 2022) mapped in < 4 ms; compile < 1 ms cached; reduce of 2,000 winners < 1 ms; fail on > 20% regression against `bench/baseline.json` (SC-003, research R11) _(measured in workerd and Node; map 500x3 cut from 7.3 to 3.3–3.7 ms in workerd; see docs/FREE_TIER_BUDGET.md)_
- [X] T080 [P] Browser preview benchmark harness `packages/rules-engine/bench/preview.html` + `bench/preview.ts` (20,000 QSOs in a Web Worker; target < 5 s on Chrome DevTools "Mid-tier mobile" with 4× CPU throttling, SC-004), run manually and the result recorded in `docs/FREE_TIER_BUDGET.md` _(automated: scripts/bench-preview.ts; 1.7–1.8 s throttled)_
- [X] T081 Replace the list subsets in `contests/presets/__fixtures__/*/lists/` with the full feature-003 lists and re-run the presets (SC-001); blocked on 003 _(done in 003 T059: fixtures load the full `contests/lists/*.json`; the Parishes fixture's "Westlea" became "West Swindon", same totals; five rules pages regenerated and read)_
- [ ] T082 [P] (D4, optional) `scripts/wae2025-reproduce.ts`: score exported 2025 data (in `data/private/`, never committed) with `wae-2025.json` and the 2025 country file, and print per-entrant differences against the published table (SC-008) _(blocked: no historic contest data exists; T087 replays real 2026 club logs instead. Superseded by 014's `scripts/acceptance/wae-2025.ts`, which runs if the data ever appears.)_
- [ ] T083 [P] SC-006 organiser drill: a club member adapts `was-2023.json` into a new scheme using only the docs and CLI; record the time taken and any friction in `docs/organiser-feedback.md`
- [ ] T084 [P] SC-007 review: two club members compare the generated WAE 2027 rules page with the 2025 page; record findings in `docs/rules-page-review.md`
- [X] T085 Create `docs/FREE_TIER_BUDGET.md` (constitution I) with the measured engine budgets from T079, and the Free-plan limits re-verified against the official Cloudflare documentation (record the date checked and source links) _(verified 2026-12-01 against the Workers and D1 limits and pricing pages; all constitution figures hold)_
- [X] T086 Run every scenario in `specs/002-contest-rules-engine/quickstart.md` and update the spec checklist with evidence, and fill 002's rows in `docs/TRACEABILITY.md` _(2026-12-01: all scenarios pass; quickstart commands corrected; SC-003 load-sensitive, SC-006/7 await T083/T084, SC-008 blocked)_
- [X] T087 Real-data replay: `scripts/real-data/import-scrabble.ts` turns the SDARC Scrabble 2026 export (41,859 QSOs, 21 members; `data/private/`, never committed) into logs plus an oracle from the Scrabble system's own resolution; `test/real-data/scrabble-2026.test.ts` (skipped without the data) requires exact per-entrant totals for WAE, Squares, Members and Prefix initials after five documented adjustments. Found and fixed the radio-kit location-designator bug (`/R`, `/SUB`, `/AWARD` read as countries). Club decisions 2026-12-01 (engine 0.3.0): special-event callsigns are valid (rejected QSOs 148 → 18, all junk), an "RR73" locator is no locator, and prefix initial 1 counts (34 initials)

---

## Dependencies & Execution Order

- **Setup (T001–T005)** → **Foundational (T006–T010)** → US1.
- **US1 (T011–T026)** → **US2 (T027–T033)** and **US3 (T034–T038)** (both can run in parallel after US1).
- **US6 (T039–T045)** after US1. **US5 (T046–T049)** after US6 (it explains per board).
- **US7 (T050–T062)** after US6.
- **US4a (T063–T066)** after US2, US3, US5 and US6. **US4b (T067–T076)** after US7 (T073 review before T074–T076). **T077–T078** after both.
- **Polish (T079–T087)**: T081 depends on feature 003.
- **External**: radio-kit v0.1.0 (001 T058) before merging to `main`.

## Parallel Examples

```text
# US1 tests (all different files)
T011 operators ‖ T012 enrich ‖ T013 dimensions ‖ T014 map ‖ T015 merge-reduce ‖ T016 partition ‖ T017 totality

# US1 implementation fan-out
T018 operators+patterns ‖ T019 fields+enrich ‖ T020 dimensions   →   T021 compile → T022 map → T023 merge/reduce

# After US1: US2 and US3 in parallel; US4 presets are all [P] (one file + fixture each)
```

## Implementation Strategy

1. **MVP = US1**: a WAE-style contest scores deterministically. This is the core risk retired early.
2. **US2 + US3** make it publishable (valid documents, a rules page).
3. **US6 → US5 → US4a** gives everything Worked All Europe 2027 needs (D1). At this point
   features 003/005/006 can integrate.
4. **US7 → US4b** completes the historical proof and the engine's full vocabulary.
