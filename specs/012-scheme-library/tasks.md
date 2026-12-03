---
description: "Task list for 012 Scheme Library"
---

# Tasks: Scheme Library

**Input**: Design documents from `specs/012-scheme-library/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Every `expected.json` is worked out by
hand, with the working in the fixture's README, never generated from engine output. Each
`rules.expected.md` is generated with `UPDATE_GOLDEN=1` and read before committing.

**Never**:
- change an existing preset's results or rules text;
- commit real logs, a real cty.dat, or anything under `data/private/`;
- add engine behaviour beyond `suffixLetter` (FR-009).

**Story order**: Foundation (the field) → US2 presets with no engine change → US3 Alphabet Soup →
US1 tool reach → US4 guide → Polish.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Re-run `packages/rules-engine/test/golden/presets.test.ts` and `packages/rules-engine/test/runtime/presets.runtime.test.ts` unchanged, before any change: green. Record it in `specs/012-scheme-library/checklists/requirements.md`.

---

## Phase 2: Foundational (the `suffixLetter` field)

- [ ] T002 Write `packages/rules-engine/test/unit/suffix-letter.test.ts`. It must fail first.
  - At least 20 callsign forms (SC-005), with the expected value or `undefined`, per research R1:

    | Callsign | Value |
    |---|---|
    | G4ABC | C |
    | M0KYB/P | B |
    | F/G4ABC | C |
    | GB2RS | S |
    | 2E0LMI | I |
    | 9A1AA | A |
    | VK2IO/MM | O |
    | GB60ATG | G |
    | GB1900 | undefined |
    | the empty or unparseable | undefined |

    Plus EA8/DL1ABC/P, MM0ZET, K1A, W1AW/4 and others.
  - It also checks that `validateContest` accepts `entity.of: 'suffixLetter'` with a `values` set
    A–Z and gives no warning.
  - The rules text says "Each contact counts for the last letter of the worked callsign's suffix:
    G4ABC counts as C, and M0KYB/P counts as B."
  - A contact with no value fails as other absent entity fields do (contracts/engine.md).
- [ ] T003 Implement `suffixLetter` in `packages/rules-engine/src/registry/fields.ts` (group `worked`, type `string`, "the last letter of the worked callsign's suffix") using `baseCallsign` from `@sdarc/radio-kit/ham`. Add its sentence and example to `packages/rules-engine/src/rules-text/render.ts` (`identified`) and `packages/rules-engine/src/rules-text/example.ts`. Set `packages/rules-engine/src/version.ts` to 0.7.0, with a history line. Regenerate `contests/schema/contest@1.schema.json` (`npm run gen:schema`) if the field list appears in it. T002 green; every existing golden unchanged.

- [ ] T004 Write `docs/decisions/0019-suffix-letter-field.md` (constitution III: a new primitive is documented in an ADR), in the format of ADR-0017 and ADR-0018:
  - **Context:** Alphabet Soup, which 011 deferred;
  - **Decision:** research R1's definition and examples table;
  - **Alternatives rejected:** a named pattern, which is a predicate, not a value; a radio-kit
    `suffix()` helper, which is unnecessary;
  - **Consequences:** engine 0.7.0; no schema change; earlier goldens unchanged.

  Link it from ADR-0004's list of fields, if that ADR lists them.

**Checkpoint**: the field exists and is documented; the engine suites are green and the earlier
goldens unchanged.

---

## Phase 3: User Story 2 - Every preset scores as its sketch intends (Priority: P1)

**Goal**: eight presets that need no engine change, each proven by a hand-computed fixture.

**Independent Test**: `presets.test.ts` and `presets.runtime.test.ts` pass for each new preset.

Each task below writes:
- `contests/presets/<id>.json`, which must validate with no warnings;
- `contests/presets/__fixtures__/<id>/`:
  - `entrants.json`;
  - 2–3 `log-<CALL>.adi` files: synthetic, using the synthetic country file, at 10:00 UTC unless
    the scheme needs another time;
  - `lists/members.json` (version `fixture-1`);
  - `expected.json`, hand-computed: boards, standings and awards, with vacant places as `null`;
  - `README.md`, with a table of every contact, whether it counts and why;
  - `rules.expected.md`, generated and read.

Each preset is dated 2028: 1 January 2028 to 1 January 2029, with uploads closing on
5 January 2029. Its `text.notes` states its sketch differences (research R2), and the rules are as
in data-model.md.

- [ ] T005 [P] [US2] Worked All Zones, `zones-2028`:
  - the entity is `cqZone`, valid set `values` 1–40;
  - `countOncePer: ['entity','band']`;
  - `completeSet` per `band`, "All 40 zones", 50 points.

  Fixture: one entrant reaches all zones the synthetic file holds on one band. The README says the
  synthetic file has fewer than 40 zones, so the bonus is shown by a test-only document in
  `packages/rules-engine/test/unit/scheme-library.test.ts`, with `values` set to the synthetic
  zones.
- [ ] T006 [P] [US2] Worked All Fields, `fields-2028`:
  - the entity is `grid2`, valid set `values` of the 324 fields AA–RR (research R2, an enumerable
    set);
  - a `completeSet` "All 324 fields" bonus of 100.

  Fixture: contacts with GRIDSQUARE from 2 to 6 characters, a duplicate field, and a contact
  without a locator, which counts nowhere. Also add to
  `packages/rules-engine/test/unit/scheme-library.test.ts`:
  - the 324 values are exactly AA..RR;
  - a test-only document with the preset's rule shape and a small `values` set (4 fields) shows
    the completion bonus firing when all four are worked, and not before.
- [ ] T007 [P] [US2] Worked All Satellites, `satellites-2028`:
  - `contacts.propagation.only: ['SAT']`;
  - the entity is `satName`, with no valid set.

  Fixture: contacts by satellite with SAT_NAME, one by satellite without SAT_NAME (counts nowhere,
  the field missing), and one terrestrial contact (counts nowhere).
- [ ] T008 [P] [US2] GB Special-Event Hunter, `special-events-2028`:
  - `contacts.where`: `call matches specialEventCall` and `country in [G,GM,GW,GI,GD,GU,GJ]`;
  - the entity is `call`.

  Fixture: GB-prefix special-event calls, a repeat, an ordinary G call, and a non-UK special call.
- [ ] T009 [P] [US2] Worked All Parks, `parks-2028`:
  - the entity is `potaRef`;
  - UK and Crown Dependencies by country (research R3).

  Fixture: POTA_REF contacts in G, GM and GW, a repeat park, a non-UK park, and a contact without
  POTA_REF.
- [ ] T010 [P] [US2] Worked All Summits, `summits-2028`: as T009 with `sotaRef` and SOTA_REF.
- [ ] T011 [P] [US2] Club Net Ladder, `net-ladder-2028` (research R5):
  - twelve monthly segments;
  - `contacts.where`: `isMember`, `weekday eq 'TUE'` (the registry's weekday names: SUN…SAT) and `hour`
    between 19 and 20;
  - the entity is `baseCall`, with `countOncePer: ['entity','segment']`;
  - boards: "Ladder" (sum) and twelve month boards;
  - awards: the Ladder top 3 and a winner per month.

  Fixture: members worked on and off the net, the same member in two months, and a non-member.
- [ ] T012 [P] [US2] Kilometre Club, `kilometre-2028` (research R4):
  - the entity is `baseCall`, with `points.value: { fn: 'distanceKm' }`;
  - `contacts.where`: GRIDSQUARE and MY_GRIDSQUARE both present;
  - awards: "Round the World", 10 places with `minimumScore: 40075`, and Winner, 3 places.

  Work out the distances in a scratchpad script that is independent of the engine (haversine on
  locator centres, with the engine's Earth radius and rounding, confirmed by reading
  `registry/fields.ts`). Put the working in the README. One entrant passes 40,075 km. The fixture
  also has a contact without MY_GRIDSQUARE, which counts nowhere.
- [ ] T013 [US2] Run the golden and runtime tests for T005–T012. Read and approve every
  `rules.expected.md`, fixing wording where a preset reads badly, by its document or its notes. No
  existing golden may change.

  Then add to `packages/rules-engine/test/unit/scheme-library.test.ts`: for each preset that drops
  contacts for missing data (Kilometre Club, Fields, Satellites, Parks, Summits), the explanation of
  such a contact names the missing field, such as "locator" or "satellite". If the condition path
  can't name the field in words, the spec's edge case is narrowed to "says why", with a note in
  the checklist. No engine change for it (FR-009).

**Checkpoint**: eight presets proven in three runtimes.

---

## Phase 4: User Story 3 - Alphabet Soup (Priority: P2)

**Goal**: the field in use.

**Independent Test**: `alphabet-2028` scores its fixture; T002 stays green.

- [ ] T014 [US3] Alphabet Soup, `alphabet-2028`:
  - the entity is `suffixLetter`, valid set `values` A–Z;
  - `countOncePer: ['entity','band']`;
  - `completeSet` per `band`, "Full alphabet", 26.

  Fixture:
  - one entrant completes all 26 letters on 20m (the bonus);
  - one works portable and foreign-prefixed calls (/P, F/), with the same letters as plain calls;
  - one works GB1900 (no letter, counts nowhere);
  - the hand-computed expectations, the README and the approved rules text.

---

## Phase 5: User Story 1 - Start next year's scheme from a preset (Priority: P1)

**Goal**: every new preset is reachable from the tools.

**Independent Test**: the playground lists the presets with sample logs; `contest new` copies
each.

- [ ] T015 [P] [US1] Update the preset counts in `packages/rules-engine/test/runtime/presets.runtime.test.ts` (15 → 24), `packages/rules-engine/test/unit/entry-eligibility-presets.test.ts` (15 → 24) and `apps/web/src/playground/sources.test.ts` (15 → 24; "newest first", with every 2028 preset before `wae-2027`). Also assert that each new preset's title and year (2028) appear in the playground list. The playground goldens in `apps/web/src/playground/score.test.ts` cover the nine new fixtures with no change: confirm them green.
- [ ] T016 [P] [US1] Extend `scripts/admin/contest-new.test.ts` (and `scripts/admin/test-helpers.ts` `PRESETS`): `contest new --from <id> --id <id-2029>` for each of the nine presets gives a document that validates with no warnings, with segment dates moved for `net-ladder-2028` (SC-004).

---

## Phase 6: User Story 4 - The scheme-library guide (Priority: P2)

- [ ] T017 [US4] Write `docs/scheme-library.md` (contracts/presets.md). One entry per preset:
  - what it rewards;
  - the ADIF fields entrants need, and what happens without them;
  - caveats;
  - how it differs from its sketch;
  - `contest new` and playground usage.

  Then:
  - link it from `docs/OPERATIONS.md`, at step 2 of "Before the contest opens", and from
    `docs/playground.md`;
  - point each WORKED_ALL_SPEC.md §6 row to its preset, or presets for Parks & Peaks;
  - add a test to `scripts/ops/guides.node.test.ts` or a new `scripts/ops/scheme-library.node.test.ts`:
    every preset in `contests/presets/` dated 2028 from 012 has a guide entry naming its log
    fields (SC-007).

---

## Phase 7: Polish & cross-cutting

- [ ] T018 [P] Write `apps/worker/bench/kilometre.bench-test.ts` (as `bingo-segments.bench-test.ts`): upload batches, cold and warm, and a finish against `kilometre-2028` plus WAE 2027, within ≤ 8 ms CPU and ≤ 20 D1 queries per batch (SC-006). Record it in `docs/FREE_TIER_BUDGET.md` (a 012 section and a history line).
- [ ] T019 [P] Add the 012 rows to `docs/TRACEABILITY.md`; update the README status; give `docs/decisions/0004-closed-vocabulary-named-patterns.md` a one-line note that `suffixLetter` was added in 012, if the ADR lists fields.
- [ ] T020 Run the quickstart scenarios: the playground with Zones (SC-003), `contest new` and `contest check` for Alphabet Soup, and the guide check. Time SC-003 with a stopwatch from opening `/playground` to the standings showing, on the local playground (`npm run playground`) on this computer. Record the method, the machine and the time with the evidence in `specs/012-scheme-library/checklists/requirements.md`.
- [ ] T021 Run the full gate:
  - lint, typecheck and `npm test`;
  - build (bundle budget) and `deploy --dry-run`;
  - every `check:*` and `npm audit`;
  - Prettier on new files, and on files that were clean at HEAD;
  - `git status` free of forbidden files.

---

## Dependencies & execution order

- **Phases:** T001 → T002 → T003 → T004. Then T005–T012 can run in parallel → T013. T014 needs T003.
  T015 and T016 need T005–T014. T017 needs the presets. Polish comes last; T021 is the final task.
- **Within a preset task:** document → fixture logs → hand-computed `expected.json` and README →
  golden run → rules text read.

## Parallel examples

- **US2:** T005 ‖ T006 ‖ T007 ‖ T008 ‖ T009 ‖ T010 ‖ T011 ‖ T012 (separate files).
- **US1:** T015 ‖ T016.
- **Polish:** T018 ‖ T019.

## Implementation strategy

1. **MVP:** the field (T002–T003) and one preset end to end (Zones, T005), reachable in the
   playground (T015).
2. **Then:** the remaining presets, Alphabet Soup, `contest new`, the guide, the bench and the
   gate.
3. Commit at the end when the user asks.
