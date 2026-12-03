---
description: "Task list for 011 Callsign Bingo and Per-Segment Rules"
---

# Tasks: Callsign Bingo and Per-Segment Rules

**Input**: Design documents from `specs/011-bingo-and-segment-rules/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green. Golden expectations (`expected.json`, `cards.expected.json`) are worked out
by hand, never generated from engine output (002's golden rule).

**Paths**:
- Paths are relative to the Worked All repository root, except `radio-kit:` paths
  (`L:\Projects\Radio\SDARC\radio-kit`).
- radio-kit is committed locally only.
- War Machines is read only: its `packages/game-engine/src/prng.ts` and its tests are the reference
  for the PRNG.

**Never**:
- reveal a seed before uploads close;
- let an organiser choose or replace a seed;
- change an existing preset's results or rules text;
- commit anything under `data/private/`.

**Story order**: Foundation → US1 engine → US2 engine → US4 presets → US3 Worker → web → tools →
US5 docs → Polish.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Add the `./random` export to `radio-kit:package.json` and an empty `radio-kit:src/random/index.ts`; add `random` to the kit's `pure` test project include. In Worked All, confirm `@sdarc/radio-kit/random` resolves (typecheck). The migration is written in T026.

---

## Phase 2: Foundational (blocks every story)

- [X] T002 [P] radio-kit: write `radio-kit:src/random/prng.test.ts` with War Machines' PRNG test vectors (read from its `packages/game-engine/test`):
  - `cyrb128` of fixed strings;
  - the first 10 `next()` values for fixed seeds;
  - `int(n)` stays in range;
  - the shuffle is the same on every run.

  Then implement `radio-kit:src/random/prng.ts` (`cyrb128`, `Prng` with `next`, `int`, `shuffle`) and export it (T002 green). Add a CHANGELOG entry.
- [X] T003 [P] Write `packages/rules-engine/test/unit/schema-011.test.ts`:
  - **The schema:** `CONTEST_SCHEMA` stays `worked-all/contest@1`; the generated JSON Schema accepts `period.segments[].rules`, `bingo` and the aggregates `segments` and `bingo`.
  - **Existing documents:** every preset still validates with no warnings.
  - **The version:** `ENGINE_VERSION` is `0.6.0`.

  Then extend `packages/rules-engine/src/schema/{types,spec,json-schema}.ts` and `version.ts` (with its changelog comment) (T003 green).
- [X] T004 Re-run `packages/rules-engine/test/golden/presets.test.ts` and `apps/worker/test/scoring/property.test.ts` unchanged: green before any behaviour changes. Record it in `specs/011-bingo-and-segment-rules/checklists/requirements.md`.

---

## Phase 3: User Story 1 - Monthly mini-challenges (P1, engine)

**Goal**: segments that change what counts; a whole-contest board combining them.

**Independent test**: a twelve-month synthetic contest scores each month on its own rules; existing presets unchanged.

- [X] T005 [P] [US1] Write `packages/rules-engine/test/validator/segment-rules.test.ts`. Errors at `/period/segments/n/rules/...` for:
  - an unknown field;
  - an unknown entity field;
  - an empty valid set;
  - `aggregate.kind: segments` inside a segment;
  - `firstToComplete` in a segment's bonuses;
  - a whole-contest board without `segments` when a segment has rules (`SEGMENT_RULES_NEED_SEGMENTS_AGGREGATE`);
  - `segments` with no segment rules, or on a per-segment board (`SEGMENTS_AGGREGATE_MISPLACED`).

  A valid twelve-segment document passes.
- [X] T006 [P] [US1] Write `packages/rules-engine/test/unit/segment-rules.test.ts` (`q()` helpers):
  - **Map:** a contact is mapped with its segment's entity, valid set, `countOncePer` and points; its credit carries `dims.segment` and keys on it; a contact in a gap gets no per-segment credit.
  - **Overrides:** a segment overriding only points keeps the contest's entity.
  - **Reduce:** `reduceBoard` on a per-segment board uses that segment's aggregate and bonuses; on a `segments` board `combine: 'sum'` adds segment totals and `combine: 'entered'` counts segments above zero; `breakdown` has one key per segment.
  - **Order-independence:** shuffled credits give byte-identical scores.
  - **Explanations** name the segment's rule ("in March, only club members count").
  - **Precedence:** a leaderboard's own `countOncePer` beats its segment's on that leaderboard (spec edge case).
- [X] T007 [P] [US1] Extend `packages/rules-engine/test/property/partition.test.ts`: a per-segment contest's results are the same for any partition of contacts into batches (constitution IV).
- [X] T008 [P] [US1] Extend `packages/rules-engine/test/unit/rules-text.test.ts`: a per-segment contest renders a "What counts in <segment>" section per segment with rules (including the line saying a leaderboard's own rule wins where it sets one), and its Markdown matches a small golden in the test.
- [X] T009 [US1] Implement per-segment rules:
  - validation in `validate/semantic.ts`;
  - compiled rule sets per segment in `compile/compile.ts` (the `needs` union);
  - map in `score/map.ts`;
  - the `segments` aggregate in `score/reduce.ts`;
  - explanations in `explain/explain.ts`;
  - rules text in `rules-text/render.ts`.

  T005–T008 green, and existing goldens unchanged.

---

## Phase 4: User Story 2 - Callsign Bingo (P1, engine)

**Goal**: cards from a seed; squares, lines and a full house scored order-independently.

**Independent test**: golden cards for fixed seeds; hand-computed Bingo results; cards identical across runtimes.

- [X] T010 [P] [US2] Write `packages/rules-engine/test/validator/bingo.test.ts`. The data-model codes:
  - `BINGO_SIZE` (2 and 6 refused);
  - `BINGO_FREE_CENTRE_EVEN` (4×4 with a free centre);
  - `BINGO_SET_TOO_SMALL` (naming the shortfall), for a 5×5 from a 20-member list and a free-centre 5×5 from 23;
  - the warning `BINGO_SET_BARELY_BIGGER`;
  - `BINGO_AGGREGATE`;
  - `BINGO_AGGREGATE_WITHOUT_CARD`;
  - `BINGO_WITH_SEGMENT_RULES`;
  - an unbounded valid set refused.
- [X] T011 [P] [US2] Write `packages/rules-engine/test/unit/bingo-card.test.ts`:
  - **The draw set:** `bingoMembers(cc)` is the valid set sorted canonically.
  - **The card:** `bingoCard(members, cc, seed, call)` gives size² distinct members of the frozen set, `FREE` at the centre when asked, and the same card for the same inputs.
  - **Frozen set:** compiling the contest with a newer country file (an entity added or removed) doesn't change a card made from the frozen members.
  - **Inputs that change it:** a different callsign or seed gives a different card; a title change doesn't, but a `bingo.size` change does.
  - **Golden cards:** the hand-checked cards in `contests/presets/__fixtures__/bingo-2028/cards.expected.json` match, for the fixture seed and its entrants.
  - **Lines:** `cardLines` finds rows, columns and both diagonals, and diagonals only when enabled.
- [X] T012 [P] [US2] Write `packages/rules-engine/test/unit/bingo-score.test.ts`:
  - **Marking:** the card replaces the valid-set check: a target on the card counts even when the current set no longer holds it (a country-file update), and anything else fails with `NOT_ON_CARD` (`ENTITY_UNKNOWN` still first); the earliest contact marks a square; a duplicate changes nothing; with no card in the context every contact fails `NOT_ON_CARD` and says the card is missing.
  - **Scoring:** squares × square points + lines × line + full house; `breakdown` `{ squares, lines, fullHouse }`; `completedAt` is the full house's time.
  - **Tie-breaks:** `firstToComplete` goes to the earliest full house.
  - **Order-independence:** credits in any order give byte-identical scores.
  - **Explanations:** "marks Row r, Column c" and "completes Row r".
- [X] T013 [P] [US2] Write `packages/rules-engine/test/runtime/bingo-cards.runtime.test.ts`: 1,000 synthetic callsigns' cards for one seed hash to the same value in Node (`rules-engine`), workerd (`rules-engine-workers`) and jsdom (`rules-engine-browser`) (SC-002).
- [X] T014 [P] [US2] Extend `packages/rules-engine/test/property/partition.test.ts` and `apps/worker/test/scoring/property.test.ts`: a Bingo contest's results equal a rebuild for random upload orders and batch splits (SC-003).
- [X] T015 [P] [US2] Extend `rules-text.test.ts`: a Bingo contest's "Your card" section (size, free centre, lines, points, the fairness sentence).
- [X] T016 [US2] Implement Bingo:
  - `bingo/{card,lines}.ts` (using `@sdarc/radio-kit/random`);
  - `EntrantContext.card`, `NOT_ON_CARD`;
  - validation, compile (`CompiledBingo`), map, the `bingo` aggregate, explanations, rules text;
  - exports from the package index.

  T010–T015 green; existing goldens unchanged.

---

## Phase 5: User Story 4 - Presets and golden results (P2)

- [X] T017 [P] [US4] Write `contests/presets/monthly-2028.json` (research R9: twelve months, per-month boards, "Year" `segments`/`sum`, per-month and year awards) and `contests/presets/__fixtures__/monthly-2028/`:
  - `entrants.json`;
  - three synthetic logs spread over the year;
  - `lists/`;
  - `expected.json` worked out by hand, with a table in `README.md` showing each month's working and the fixture data each month needs (a members list for March; county values in the logs for November). The year scores with the synthetic country file.
- [X] T018 [P] [US4] Write `contests/presets/bingo-2028.json` (research R9) and `contests/presets/__fixtures__/bingo-2028/`:
  - `seed.txt`;
  - `entrants.json`;
  - `cards.expected.json` (each card derived by hand from the PRNG vectors and checked twice);
  - synthetic logs giving one entrant a row, one a full house, and one nothing;
  - `lists/`;
  - `expected.json` worked out by hand;
  - `README.md` with the working.
- [X] T019 [US4] Make the golden harness pass the fixture seed: `packages/rules-engine/test/helpers/pipeline.ts` builds `entrant.card` with `bingoCard` when the contest has `bingo` and the fixture has `seed.txt`. Then:
  - generate and read the two `rules.expected.md` files (`UPDATE_GOLDEN=1`, read before committing);
  - `presets.test.ts` passes for both new presets and every old one, unchanged (SC-001).

---

## Phase 6: User Story 3 - Fair, verifiable cards on the site (P2, Worker)

- [X] T020 [P] [US3] Write `apps/worker/test/migration-0007.test.ts`:
  - the tables and checks exist (the seed is 32 hex, the fingerprint 64 hex, `members` present);
  - 004's `deleteAccount` deletes the entrant's `bingo_cards` rows in its batch (the `players` row is kept, so a cascade wouldn't fire);
  - `check:migrations` passes (forward only; no destructive statement).
- [X] T021 [P] [US3] Write `apps/worker/test/contests/seed.test.ts`:
  - **Creation:** publishing a Bingo contest (008's `contestPublish`, and 003's register with `--status published|open`) creates exactly one seed (CSPRNG, 32 hex), the frozen sorted members, and the fingerprint (SHA-256 of `worked-all-bingo-seed|<id>|<seed>|<members JSON>`) in the same batch; a draft has none; publishing again or reopening never replaces it; a non-Bingo contest gets none.
  - **The reveal:** `revealedSeed(db, id, now)` is null before `uploads_close_at` and the seed after.
- [X] T022 [P] [US3] Write `apps/worker/test/entries/card.test.ts`:
  - the entrant context of a Bingo contest carries the card, written to `bingo_cards` once and read after (a second build makes no write);
  - the card equals `bingoCard(members, cc, seed, callsign)` from the stored members;
  - an entrant who joins after a country-file update gets a card from the same frozen members;
  - aliases don't change it;
  - scoring and rebuilds use the stored card;
  - a contest with `bingo` and no seed raises `BINGO_SEED_MISSING`, and admin `status` reports it.
- [X] T023 [P] [US3] Write `apps/worker/test/public/bingo-pages.test.ts`:
  - **Endpoints:**
    - `GET /contests/:id/cards` (before and after the close, `404` for non-Bingo and draft contests);
    - `/rules` gains `bingo` with the fingerprint and the seed only after close;
    - **the reveal through the cache:** the same contest, with no other change, before and after the close: `/rules` and `/cards` show the seed after (their version includes the "revealed" flag);
    - the entrant view gains `card` (squares with the target and, when marked, only the band; lines; full house), never a worked callsign or time;
    - `GET /me/contests/:id/card` gives the signed-in entrant their own marks with call, time and band, and `401` signed out;
    - per-segment contests gain `segments` on the entrant view and `currentSegment` on the contest view.
  - **Cost:** query counts within 006's bounds.
- [X] T024 [P] [US3] Write `apps/worker/test/privacy-011.test.ts` (SC-004): with the clock before uploads close, request every public route for a seeded Bingo contest (contest, rules, boards, entrants, cards, activity, home, changelog, playground, document) and the signed-in routes (`/me`, `/me/contests/:id/card`, `/scoring/bootstrap`, `/contacts`), and assert no body contains the seed. Also assert the public entrant view's card holds no worked callsign or contact time (006 FR-014).
- [X] T025 [P] [US3] Write `apps/worker/test/contests/amend-bingo.test.ts`: amending `bingo` or the entity of a published Bingo contest is refused ("would change every card"); amending its text or awards is allowed and cards are unchanged.
- [X] T026 [US3] Implement:
  - `migrations/0007_bingo.sql`;
  - `apps/worker/src/contests/seed.ts`, with seed creation in the publish paths;
  - `apps/worker/src/entries/card.ts` and `entries/context.ts`;
  - `GET /me/contests/:id/card`;
  - the `bingo_cards` deletion in `entrants/deletion.ts`;
  - `public/{contest,entrant}.ts` additions;
  - `http/routes/cards.ts`;
  - the `contests/amend.ts` guard;
  - status reporting.

  The migration is new and forward only; no earlier one changes. T020–T025 green.
- [X] T027 [US3] Write and pass `scripts/admin/backup-bingo.node.test.ts`: back up a local database with a seeded Bingo contest and cards, restore it into a fresh one, and seeds and cards are identical.

---

## Phase 7: Web views (US2, US3)

- [X] T028 [P] [US2] Write `apps/web/src/public/bingo-card.test.tsx` and extend `apps/web/src/pages/entrant.test.tsx` and `home-contest.test.tsx`:
  - **The card:** a `<table>` with "Row n" and "Column n" headers; on a public page marked squares show "✓ <target>, <band>" only; on the signed-in entrant's own card "✓ <target>: <call>, <time> UTC, <band>" (from `/me`); others "needed"; the free square "Free".
  - **Lines:** listed in words; "Full house!" when complete.
  - **Phone width:** the card is in a labelled scrollable region.
  - **Months:** a per-segment entrant page shows its months list, and the contest overview shows "This month: …".
- [X] T029 [P] [US3] Write `apps/web/src/pages/cards.test.tsx` (the verifier, `/contests/:id/cards`, lazy):
  - before the reveal: the fingerprint and "revealed when uploads close on …";
  - after: "Check the fingerprint" gives "✓ The seed matches the fingerprint published on <date>", and a wrong seed (a fake API) gives "✗ …";
  - "Show a card" for a callsign renders the card with the engine's `bingoCard`.
- [X] T030 [US2] Implement `apps/web/src/public/BingoCard.tsx`, the entrant page and contest overview additions, and `apps/web/src/pages/Cards.tsx` (lazy route; links from the Bingo rules page and Help) (T028, T029 green).

---

## Phase 8: Tools (US3, US4)

- [X] T031 [P] [US3] Write `scripts/admin/cards.test.ts` (worker project):
  - **Before close:** `contest cards <id>` prints the fingerprint and the reveal time, and no seed.
  - **After:** the seed and "✓ fingerprint matches"; `--callsign` prints the grid; `--verify` recomputes every stored card (exit 0; a tampered card gives exit 1, naming it).
  - **Not a Bingo contest:** a non-Bingo or draft contest gives a clear refusal.
  - **Frozen set:** after a country-file update, `--verify` still passes (cards come from the stored members).
  - **`contest publish`:** prints the fingerprint for a Bingo contest.
- [X] T032 [P] [US4] Extend `scripts/admin/preview.test.ts` and `apps/web/src/playground/score.test.ts`:
  - **Preview:** of a published Bingo contest uses the stored seed; of a file it uses `PREVIEW-SEED` and says so.
  - **Playground:** results include each entrant's card from `PREVIEW-SEED`.
  - **Both:** the per-segment preset previews and scores.
  - **Next year (SC-006):** `contest new --from bingo-2028` and `--from monthly-2028` give documents that validate; the Bingo copy has no seed until published.
- [X] T033 [US3] Implement `scripts/admin/cards.ts` (with dispatch and help), the preview seeds, the playground `PREVIEW-SEED` cards, and `Results.tsx` showing cards with "Playground cards: the real contest's cards will differ." (T031, T032 green).

---

## Phase 9: User Story 5 - Explained (P3)

- [X] T034 [US5] Docs:
  - `docs/decisions/0017-per-segment-rules.md`, `0018-callsign-bingo.md`;
  - Help: "Bingo" and "Monthly challenges" questions, linking the verifier;
  - `docs/playground.md` and `docs/OPERATIONS.md` (publishing a Bingo contest; `contest cards`);
  - the WORKED_ALL_SPEC §6 ★ notes point to 011;
  - `scripts/admin/runbook.test.ts` and `scripts/ops/guides.node.test.ts` stay green with the new commands.

---

## Phase 10: Polish & cross-cutting

- [X] T035 [P] Benches: `apps/worker/bench/bingo-segments.bench-test.ts`, a 500-contact batch against `bingo-2028` and `monthly-2028` in workerd, within the WAE 2027 batch budget. Record it in `docs/FREE_TIER_BUDGET.md` (SC-005).
- [X] T036 [P] e2e: `tests/e2e/bingo.spec.ts` (desktop and phone):
  - register a Bingo contest open and upload two fixture logs;
  - the card and lines on the entrant page;
  - axe in both themes;
  - keyboard to the card region;
  - the verifier before the reveal, then after (test clock): ✓ (SC-007).
- [X] T037 [P] `docs/TRACEABILITY.md` 011 rows; README status; `docs/FREE_TIER_BUDGET.md` (cards stored once; reveal route cost).
- [X] T038 Run the quickstart scenarios (monthly preview, Bingo publish and reveal, amend refusal, restore) and record the evidence in `specs/011-bingo-and-segment-rules/checklists/requirements.md`.
- [X] T039 Run the full gate:
  - lint, typecheck, `npm test`, e2e, build budget;
  - every `check:*` (including `check:migrations` with 0007);
  - `npm audit`, `deploy --dry-run`;
  - the radio-kit typecheck and tests, then commit radio-kit locally ("feat(random): seeded PRNG for card draws");
  - `git status` clean of forbidden files.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → US1 engine → US2 engine → US4 → US3 Worker → Web → Tools → US5 → Polish.
- **Within phases:** T002 ‖ T003 → T004. T005–T008 ‖ → T009. T010–T015 ‖ → T016 (needs T002). T017 ‖ T018 → T019 (needs T009, T016). T020–T025 ‖ → T026 → T027. T028 ‖ T029 → T030 (needs T026). T031 ‖ T032 → T033.
- **Polish:** last; T039 at the end.

## Parallel examples

- **Engine tests:** T005 ‖ T006 ‖ T007 ‖ T008; T010 ‖ T011 ‖ T012 ‖ T013 ‖ T014 ‖ T015.
- **Worker tests:** T020 ‖ T021 ‖ T022 ‖ T023 ‖ T024 ‖ T025.

## Implementation strategy

1. **MVP = US1 + US4's monthly preset:** a monthly contest works end to end with the existing site
   (boards, results).
2. **+ US2 + US4's Bingo preset:** Bingo in the engine, previews and the playground.
3. **+ US3:** Bingo live on the site, with a fair, verifiable seed.
4. **+ US5:** explained.
5. Commit at the end of each phase when the user asks.
