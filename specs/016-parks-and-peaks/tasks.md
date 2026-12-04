---
description: "Task list for 016 Worked All Parks & Peaks"
---

# Tasks: Worked All Parks & Peaks

**Input**: Design documents from `specs/016-parks-and-peaks/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). Each test task comes before its implementation, and must
fail first.

**Never**:
- push, tag or change the visibility of radio-kit. Kit changes are local commits only (FR-016);
- deploy or touch a real Cloudflare account or GitHub repository (013 FR-010);
- commit a real log or a reference tied to a real person (FR-018). Fixture calls and references
  are synthetic;
- change an existing preset's `expected.json` (FR-013). If one changes, stop: that is a defect,
  not a golden to update. The only `rules.expected.md` files that may change are `parks-2028`'s
  and `summits-2028`'s, and only by the reference-list sentence (T012) and the notes (T030), each
  reviewed line by line;
- format files that weren't Prettier-clean at HEAD.

**Story order**: Setup → Foundational (kit fields, schema shapes, engine fields, version) → US1
the collection → US2 the activation bonus (engine, then storage and privacy) → US3 the preset,
guide and playground → Polish. US4 (nothing existing changes) isn't a phase. It is the guard run at
every checkpoint: the existing goldens and `npm run acceptance`.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Baseline before any change. Record the results in `specs/016-parks-and-peaks/checklists/requirements.md` (Notes):
  - `npx vitest run --project rules-engine packages/rules-engine/test/golden packages/rules-engine/test/unit/scheme-library.test.ts packages/rules-engine/test/property`;
  - `npx vitest run --project admin-node scripts/ops/scheme-library.node.test.ts`;
  - `npm test` in `L:\Projects\Radio\SDARC\radio-kit`;
  - `git -C L:/Projects/Radio/SDARC/radio-kit status --short` (must be clean).

---

## Phase 2: Foundational

### radio-kit: the entrant's own references ([contracts/kit-adif.md](contracts/kit-adif.md))

- [ ] T002 In the kit, write the tests in `src/adif/extended-fields.test.ts` first: every row of the contract's table (lower case upper-cased, a list kept as logged, empty or absent gives no key), and that without `{ extended: true }` none of `myPotaRef`, `mySotaRef` or `myWwffRef` appear.
- [ ] T003 Implement it in the kit:
  - `src/ham/qso.ts`: `QsoInput` and `QsoExtras` gain `myPotaRef`, `mySotaRef` and `myWwffRef`; `QSO_EXTENDED_FIELDS` and `UPPER_FIELDS` gain the three;
  - `src/adif/parse.ts`: `EXTENDED` gains `['myPotaRef', 'MY_POTA_REF']`, `['mySotaRef', 'MY_SOTA_REF']` and `['myWwffRef', 'MY_WWFF_REF']`.

  Kit `npm test`, typecheck and lint pass. Note the change under an "Unreleased" heading in the kit's changelog, if it has one. Make a **local commit only** (`feat(adif): own POTA, SOTA and WWFF references`), with no push or tag.

### Engine: document shapes and version

- [ ] T004 [P] Write `packages/rules-engine/test/unit/schema-016.test.ts` first:
  - **`validateContest` accepts:**
    - a dimension `{ firstOf: ['potaRef', 'wwffRef'] }`;
    - a bonus `{ kind: 'eachValue', of: 'potaRef', points: 5, label: 'X' }`.
  - **Structural errors at the right pointers:**
    - `firstOf` with 1 or 9 names;
    - `firstOf` together with `map`;
    - `eachValue` without `of`;
    - points of 0.
  - **Existing documents:** every document in `contests/presets/` still validates, and `json-schema.test.ts`'s generated schema accepts the two new shapes.
- [ ] T005 Implement the shapes:
  - `packages/rules-engine/src/schema/types.ts`: `Dimension = Classification | { firstOf: string[] }`; `Bonus` gains `{ kind: 'eachValue'; of: string; points: number; label: string }`;
  - `src/schema/spec.ts`: the matching structure;
  - regenerate `contests/schema/contest@1.schema.json` with the existing generator (find it through `json-schema.test.ts`). The change must be additive only: `git diff` shows no removed properties.

  Narrow every existing reader of `contest.dimensions` (compile, render, move, playground) to the classification shape where it needs `map`, so typecheck passes. Behaviour stays unchanged.
- [ ] T006 Engine fields, test first in `packages/rules-engine/test/unit/enrich.test.ts` (extend):
  - `myPotaRef`, `mySotaRef` and `myWwffRef` read `extra.my*Ref`;
  - the six reference fields give the first item of a comma list, trimmed (`'GB-0001, GB-0002'` gives `GB-0001`; `','` gives none; a single value is unchanged);
  - `registry-coverage.test.ts` still passes, with the three new fields listed under group "own".
- [ ] T007 Implement in `packages/rules-engine/src/registry/fields.ts`:
  - a `firstRef(name)` reader used by the six reference fields;
  - the three own fields, with the descriptions of the data model.

  Add the rules-text sentences for the own fields to `render.ts`'s identified-fields table (`MY_POTA_REF` and so on), so they read like `potaRef`'s.
- [ ] T008 Bump `packages/rules-engine/src/version.ts` to `0.8.0`, adding a history line (firstOf dimensions, own-reference fields, reference lists, `eachValue`; ADR-0022). Create `docs/decisions/0022-parks-and-peaks-primitives.md` with its Context and Decision headings. It is completed in T032.

**Checkpoint (US4 guard)**: `npx vitest run --project rules-engine packages/rules-engine/test/golden` passes with **every** existing golden unchanged. Kit tests pass.

---

## Phase 3: User Story 1 — One collection of parks, WWFF areas and summits (P1) 🎯 MVP

**Goal**: A contest can collect the first of several fields as one entity.
**Independent test**: the US1 scenarios through the engine (quickstart §1); the full fixture comes in US3.

- [ ] T009 [P] [US1] Write `packages/rules-engine/test/unit/first-of.test.ts` first, using a small document whose entity is a dimension `ref = firstOf [potaRef, wwffRef, sotaRef]` (contracts/engine.md §1):
  - **Counting:**
    - a park, a summit and a WWFF area give 3 entities;
    - a repeat of the park on another band gives 0 (ALREADY_CREDITED, naming the first contact);
    - a contact with POTA and WWFF counts for the park;
    - a contact with none gives FIELD_MISSING;
    - `gb-0001` equals `GB-0001`;
    - a two-fer counts its first.
  - **Usable everywhere:** the dimension also works in `countOncePer`, a `where` condition and a breakdown.
  - **Validation errors:** an unknown name (with a suggestion), a repeated name, a cycle (`a firstOf [b]`, `b firstOf [a]`), and mixed types (`potaRef` with `cqZone`).
- [ ] T010 [US1] Implement:
  - `src/compile/compile.ts`: `DimensionDescriptor` gains `firstOf?: string[]`, and `need()` needs each listed name;
  - `src/enrich/enrich.ts`: `get()` returns the first defined value of `firstOf`;
  - `src/validate/semantic.ts`: the checks of T009, including the `qsoFieldType` of a `firstOf` dimension, which is its members' common type.
- [ ] T011 [P] [US1] Write the explanation and rules-text tests first.
  - **`explain.test.ts`** (extend):
    - "Counted: new reference GB-0001 (park)." The kind comes from the supplying field: POTA gives park, WWFF gives WWFF area, SOTA gives summit;
    - for a contact with none, the sentence naming all three fields (contracts/engine.md §5).
  - **`rules-text.test.ts`** (extend):
    - the `firstOf` entity sentence and the reference-list sentence (contracts/engine.md §6);
    - for a `firstOf` of other fields, a general form: "its <field>; if it has none, its <field> …".
- [ ] T012 [US1] Implement:
  - in `src/explain/explain.ts`: the supplying-field kind and the FIELD_MISSING wording for `firstOf`;
  - in `src/rules-text/render.ts`: the sentences, with the reference-list sentence added once whenever any of the six reference fields is used.

  Kind nouns come from a small table in the registry, beside each field's description, not from contest ids.

  Update `parks-2028`'s and `summits-2028`'s `rules.expected.md` by exactly that sentence, reviewing the diff. No other golden text may change (spec FR-013).

**Checkpoint**: T009 and T011 pass; the US4 guard (existing goldens) passes.

---

## Phase 4: User Story 2 — A bonus for activating (P2)

**Goal**: The `eachValue` bonus counts each distinct own reference once, stored and merged like any credit, never shown publicly.
**Independent test**: quickstart §1 and §3.

### Engine

- [ ] T013 [P] [US2] Write `packages/rules-engine/test/unit/each-value.test.ts` first (contracts/engine.md §4). The document is as T009's, plus `activated = firstOf [myPotaRef, myWwffRef, mySotaRef]` and `eachValue` on `activated`, 5 points.
  - **`mapQso` emits a bonus credit:**
    - for a contact with an own reference and no worked reference;
    - for a park-to-park contact, alongside the ordinary credit;
    - with a key starting `#`, points 0 and dims `{ activated: … }`.
  - **No bonus credit:**
    - outside the period;
    - for a contact failing `where`;
    - for a band excluded.
  - **Operator credit:** with `operatorCredit: true`, a contact credited to its operator (`stationSource: 'operator'`) gives that entrant the activation, as their ordinary credit does (spec edge case).
  - **`reduceBoard`:**
    - two contacts from GB-0010 on two days and one from G/SP-004 give one award `Places activated: 2`, 10 points;
    - `entities` and `credits` exclude bonus credits;
    - `reachedAt` includes the award's time.
  - **Unchanged documents:** a document without `eachValue` gives byte-identical scores to before. Compare with `wae-2027`'s fixture through `fullResults`.
  - **Validation:**
    - `of: 'entity'` is refused;
    - an unknown `of` is refused;
    - `eachValue` with the `segments` aggregate is refused, and so is it with `bingo`.
  - **`isBonusKey`:** it is exported; `isBonusKey('#0|GB-0002')` is true; an ordinary key containing `#` in a value is encoded `%23`, so it is false.
- [ ] T014 [P] [US2] Extend `packages/rules-engine/test/property/partition.test.ts` first. Random logs with random own references, under the T013 document, must score the same for any order and batch split, with bonus credits included in the merge.
- [ ] T015 [US2] Implement:
  - `src/compile/compile.ts`: compile `eachValue` bonuses (index, `of` needed);
  - `src/score/map.ts`: after the station checks, the custom-field check and the `where` check pass, emit bonus credits before the entity, `countOncePer` and valid-set checks. The board's ordinary evaluation then continues unchanged. Keep the hot path free of per-call closures (research R11 of 002), and emit nothing when the contest has no `eachValue`;
  - `src/score/reduce.ts`: split bonus credits off first, run the existing reduction on the rest, then add the `eachValue` awards. `isBonusKey` lives in `src/score/merge.ts` and is exported from `src/index.ts`;
  - `src/validate/semantic.ts`: the checks of T013.
- [ ] T016 [P] [US2] Write the explanation and rules-text tests for `eachValue` first, extending `explain.test.ts` and `rules-text.test.ts`:
  - "Also counts towards Places activated (GB-0002).";
  - "… already counted from <date time>.";
  - the `eachValue` rules sentence (contracts/engine.md §5–6).

  Then implement them in `explain.ts` and `render.ts`.
- [ ] T017 [US2] `packages/rules-engine/test/property/explain-consistency.test.ts` and `totality.test.ts` pass with the T013 document added to their contest list (extend them if they take a list).

### Storage and privacy

- [ ] T018 [P] [US2] Write `apps/worker/test/migration-0009.test.ts` first, modelled on `migration-0008.test.ts`:
  - `contacts` has `my_pota_ref`, `my_sota_ref` and `my_wwff_ref`;
  - a value over 32 characters is refused by the CHECK;
  - existing rows read NULL.
- [ ] T019 [US2] Create `migrations/0009_own_refs.sql` (data-model). Its header comment gives the rollback: restore the backup taken before applying it; the columns are unread by earlier code. Add `0009` to `migration.test.ts`'s expectations if that test lists migrations. Run `npm run check:migrations`. The PR's rollback note is an owner item, as for 0007 and 0008.
- [ ] T020 [P] [US2] The upload page sends optional fields (spec FR-019, SC-007; research R12). Write the tests first in `apps/web/src/upload/preview.test.ts`:
  - `previewLog` on an ADIF log with `POTA_REF`, `WWFF_REF`, `SOTA_REF`, `MY_POTA_REF`, `MY_GRIDSQUARE`, `SAT_NAME` and `PROP_MODE` gives `toSend` records carrying each as its `QsoInput` key;
  - a log without them gives records with none of those keys;
  - the requests built from 125 worst-case records (every field at 32 characters) each stay ≤ `MAX_BATCH_BODY_BYTES` when serialised as the upload sends them. Find the batcher through `Upload.tsx`'s use of `toSend` and `RECORDS_PER_BATCH`.
- [ ] T021 [US2] Implement it:
  - `previewLog` calls `recordToQsoInput(r, { extended: true })`;
  - the batcher splits a batch whose JSON would pass `MAX_BATCH_BODY_BYTES` (fixing `batchCount` before the first request, as the import protocol requires).

  The server, its limits and the import protocol are unchanged. `apps/web/src/upload/*.test.ts` and the upload e2e tests still pass.
- [ ] T022 [P] [US2] Write `apps/worker/test/own-refs.test.ts` first, using the scoring helpers (`apps/worker/test/scoring-helpers.ts`) and a contest built from the T013 document:
  - **Storage, through the real request:**
    - an upload posted to `POST /imports` (as the upload page sends it, records with `potaRef` and `myPotaRef`) stores `pota_ref` and `my_pota_ref` upper-cased;
    - the entrant's score includes the activation award.
  - **Replacing a log:** a replace upload that leaves out the only contact from GB-0010 removes that activation from the score. If another contact from GB-0010 remains, the activation stays, taken by the next-earliest contact (spec edge case).
  - **Repeat uploads:**
    - uploading the same contact again with `MY_POTA_REF` added fills the empty column and rescores to include it;
    - uploading again with a different `MY_POTA_REF` doesn't overwrite it.
  - **Old contacts:** a contact stored before (inserted without the columns) scores exactly as before.
  - **Over-long values:** a value over 32 characters is handled as an over-long `POTA_REF` is today. Find that behaviour in `contacts.ts` and pin it.
  - **Rebuild:** a full rebuild (`scoring/rebuild.ts`) equals the incremental result, bonus credits included.
- [ ] T023 [US2] Implement:
  - `apps/worker/src/scoring/contacts.ts`: `EXTRA_COLUMNS` and `CONTACT_COLUMNS` gain the three columns;
  - `apps/worker/src/scoring/store.ts`: the conflict update sets each `my_*_ref = COALESCE(contacts.my_*_ref, excluded.my_*_ref)`, and a filled contact is included in the contacts the upload rescores;
  - confirm that `contacts.ts`'s row-to-QSO mapping (driven by `EXTRA_COLUMNS`) brings the stored columns back into `extra` when contacts are read for rescoring and rebuilds.
- [ ] T024 [P] [US2] Write the privacy test first, in `apps/worker/test/privacy-016.test.ts` modelled on `privacy-007.test.ts`. With an entrant whose contacts carry own references, crawl every public endpoint, results and certificate. No response contains the own references (GB-0010, G/SP-004), and public entity lists and counts are unchanged by bonus credits.
- [ ] T025 [US2] Exclude bonus credits (`key NOT LIKE '#%'`, or `isBonusKey` in code) in:
  - `apps/worker/src/public/entrant.ts` (both queries);
  - `apps/worker/src/public/activity.ts`;
  - `apps/worker/src/scoring/store.ts` (the two counted-credit queries).

  Leave `contacts.ts:158` (counted contacts), `winners.ts`, `rebuild.ts` and `routes/scoring.ts` unchanged, as in research R5's table. `apps/worker/test/scoring/property.test.ts` still passes.
- [ ] T026 [US2] On the entrant's own page (`apps/web`), the bonus list shows `Places activated: 2 · 10 points`. If bonuses already render generically, add a `apps/web/src/…` test asserting it; otherwise render bonuses generically, with the test first. No colour-only state (constitution IX).

**Checkpoint**: T013–T026 pass; the US4 guard passes; `npx vitest run --project worker apps/worker/test/privacy-006.test.ts apps/worker/test/privacy-007.test.ts` passes.

---

## Phase 5: User Story 3 — The organiser can use it and build on it (P2)

**Goal**: `parks-peaks-2028` in the scheme library, the playground, `contest new` and the guide.
**Independent test**: quickstart §2 and §4.

- [ ] T027 [US3] Write the fixture first: `contests/presets/__fixtures__/parks-peaks-2028/`. It follows `parks-2028`'s layout: `README.md`, `entrants.json` (G0TST, M0KYB, G4AND) and `log-G4AND.adi`, `log-M0KYB.adi`, `log-G0TST.adi`, holding exactly the contacts of [contracts/preset.md](contracts/preset.md).
  - **`expected.json`, worked by hand:**
    - G0TST 15 (3 places);
    - M0KYB 11 (1 reference, 2 places);
    - G4AND 6;
    - standings in that order;
    - the winner award to all three.

    Write `credits` and `entities` as ordinary credits only.
  - **`rules.expected.md`:** written from contracts/engine.md §6 before rendering, and reviewed, not just captured.
- [ ] T028 [US3] Create `contests/presets/parks-peaks-2028.json` (contracts/preset.md), with `text.aim` and `text.notes` (the order, one contact per activation, the UK-stations condition, re-uploading old logs). `presets.test.ts` and `presets.runtime.test.ts` (Node, workerd, jsdom) pass. No golden is updated except the new preset's, and `parks-2028`'s and `summits-2028`'s reviewed text changes (T012, T030).
- [ ] T029 [P] [US3] Write the tests first for the playground and `contest new`, then make them pass:
  - `apps/web/src/playground/sources.test.ts`: add `parks-peaks` to the 2028 ids, and the title `Worked All Parks & Peaks 2028`;
  - an `admin-node` test (beside 012's `contest new --from` tests): `contest new --from parks-peaks-2028 --id parks-peaks-2029` gives a document that validates, with dates moved and the bonus kept;
  - a building-block test in `each-value.test.ts`: `parks-2028` with its entity changed to `wwffRef` and an `eachValue` on `myWwffRef` validates and scores a two-contact log as worked by hand (SC-004).
- [ ] T030 [US3] Guide and spec, test first:
  - add `'parks-peaks-2028'` to `LIBRARY` in `scripts/ops/scheme-library.node.test.ts`, asserting its section names `POTA_REF`, `WWFF_REF`, `SOTA_REF` and `MY_POTA_REF`;
  - write its entry in `docs/scheme-library.md` (contracts/preset.md, "The guide entry");
  - change the `parks-2028` and `summits-2028` entries' "Differs from the idea" to point to it;
  - change those two presets' `text.notes` the same way: the note saying the full idea "can't be expressed" now points to `parks-peaks-2028` (spec FR-011). Update their `rules.expected.md` by exactly those lines, reviewing the diff;
  - update WORKED_ALL_SPEC §6's Parks & Peaks row ("Built in 016 as `parks-peaks-2028`").

**Checkpoint**: quickstart §2 and §4 work, and `npm run playground` lists the preset.

---

## Phase 6: Polish & Cross-Cutting

- [ ] T031 [P] Budget (SC-005): extend AC5's synthetic 20,000-contact log (find its generator through `scripts/acceptance/criteria.ts` AC5) so a share of its contacts carry `MY_POTA_REF` from a few parks. Run the measurement under a document with `eachValue`, and confirm every batch is within the CPU budget. Record the numbers in `docs/FREE_TIER_BUDGET.md` (a 016 section: 3 columns; bonus winners at most one per place per entrant per leaderboard).
- [ ] T032 Complete ADR-0022:
  - the decision (firstOf, own fields, reference lists, `eachValue` with bonus credits and the `#` key);
  - the alternatives rejected (research R1, R4);
  - the scope limits (no segments or Bingo, no programme thresholds);
  - the additive contest@1 change;
  - the two-fer correction for `parks-2028` and `summits-2028`, and their reviewed text changes;
  - the refinement of ADR-0003: one ordinary credit per contact per leaderboard, with bonus credits separate. Add a "Refined by ADR-0022" line to `docs/decisions/0003-map-reduce-credits.md`;
  - the upload page's missing optional fields: a 005 defect found in 016 (research R12);
  - engine 0.8.0.

  Add a 016 section to `docs/TRACEABILITY.md` (FR → tests).
- [ ] T033 The full gate:
  - `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`;
  - `npm run check:migrations`, `check:portability` (new files intent-added) and `check:kit-link`;
  - `npm run acceptance -- --no-browser`, which must give the same status as T001's baseline: AC2 and AC8 owner gaps, nothing new;
  - the e2e suite;
  - the kit: `npm test`, with `git status` clean after its one local commit.

  Run quickstart §2 by hand and note the time it took (SC-001). Mark the tasks `[X]`, and add implementation notes and results to `checklists/requirements.md`.

---

## Dependencies & Execution Order

- **Setup (T001)** comes first.
- **Foundational:**
  - the kit (T002–T003) blocks every ADIF fixture (T022, T027) and the worker tests;
  - T004–T008 block all engine work.
- **US1 (T009–T012)** comes before US2, because `eachValue`'s document uses a `firstOf` dimension.
- **US2:**
  - engine T013–T017 come before storage T018–T026;
  - T018 → T019; T020 → T021; T022 → T023; T024 → T025;
  - T021 (the upload page sends the fields) comes before T022, whose upload case goes through the real request.
- **US3 (T027–T030)** needs US1 and the US2 engine and storage work. The fixture (T027) is written before the preset (T028).
- **Polish (T031–T033)** comes last.

## Parallel examples

- T004 with T002 (different repositories).
- T009 and T011 (different test files), then T010 before T012.
- T013, T014 and T016 (tests in different files); T018, T020, T022 and T024 (separate test files).
- T029 with T030 once T028 exists.

## Implementation Strategy

- **MVP:** Setup, Foundational and US1 give a contest that collects parks, WWFF areas and summits
  together. A `parks-peaks` document without the bonus would already work.
- **Next:** US2 adds activation, engine first, then storage and privacy.
- **Last:** US3 packages it for organisers.
- **After each phase:** the US4 guard (existing goldens unchanged).
