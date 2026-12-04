---
description: "Task list for 020 DXCC reference corpus"
---

# Tasks: DXCC reference corpus

**Input**: Design documents from `specs/020-dxcc-reference-corpus/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/corpus.md](contracts/corpus.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). The corpus is the test; each kit fix gets its own test with a synthetic call.

**Repositories**: `KIT` = `L:\Projects\Radio\SDARC\radio-kit`; `WA` = `L:\Projects\Radio\SDARC\WorkedAll`.

**Never**: commit the real `cty.dat` or any callsign taken from it; download a file; push or tag;
change a published Worked All contest's results without the owner.

**Windows**: run Vitest from PowerShell with the upper-case `L:` path.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Baseline, recorded in `WA/specs/020-dxcc-reference-corpus/checklists/requirements.md` (Notes): `KIT` clean, `npm test` and typecheck; `.cache/cty.dat` present (size, version marker via `peekVersionMarker`); `git ls-files | grep -i cty` in both repositories (only `KIT/fixtures/cty/*` expected).

---

## Phase 2: User Story 1 - Every entry resolves to itself (P1) 🎯 MVP

**Goal**: FR-001–FR-003, FR-005; SC-001.

- [X] T002 [US1] Test first, `KIT/src/dxcc/corpus.test.ts` (project `pure`): against `fixtures/cty/basic.dat`, `buildCorpus` gives one alias call per alias prefix (or lists it as covered by longer aliases) and one exact call per exact entry, each with the file's expected entity, continent and zones after overrides; `runCorpus` agrees 100%; a self-check changes one alias's entity in memory after building and sees `runCorpus` name that call with expected and actual; the real file (`.cache/cty.dat`, read with `fs`, skipped with a logged notice when absent) agrees 100% with at least 2,000 calls.
- [X] T003 [US1] Implement `KIT/src/dxcc/corpus.ts` per research R2 and contracts/corpus.md: `buildCorpus` (suffix order `1ZZ, 0ZZ, 9ZZ, ZZ, 1QQ, 0QQ, 9QQ, QQ, 2XX, XX`; valid by `baseCallsign`; no longer alias is a prefix and it isn't an exact call; never calls `lookup`) and `runCorpus`; export both and the types from `src/dxcc/index.ts`. Make T002 pass on the synthetic fixture.

---

## Phase 3: User Story 2 - The awkward calls (P1)

**Goal**: FR-004; SC-002.

- [X] T004 [US2] Create `KIT/src/dxcc/corpus/special-cases.json` per research R3 (synthetic calls; each `{ call, expect, reason }`) and `SPECIAL_CASES` in `corpus.ts`; `buildCorpus` includes them (counting "not applicable" when the expected entity isn't in the file). Extend T002's test: every applicable special case agrees on the synthetic fixture and on the real file; the version marker is never resolved as an exact call; `RAEM` is `unknown:invalid-callsign` (analysis I1).

---

## Phase 4: Run the real file and fix (P1)

**Goal**: FR-007; SC-003.

- [X] T005 Run T002's real-file test. For each disagreement: decide whether it is the kit's or the file's. A kit bug: before fixing, run WA's golden and real-data tests (WA links the kit folder with `file:`, so its tests see the uncommitted kit change) (`npx vitest run test/golden packages/rules-engine/test/real-data` and AC1/AC6 through `npm run acceptance -- --no-browser`) against the fix; if a published contest's results change, stop and put it to the owner. Otherwise fix it in `KIT/src/dxcc/` or `KIT/src/ham/` with a synthetic-call test, as a local kit commit. A file inconsistency: list it in the summary (T008) as the file's, not fixed. Repeat until 100%.

---

## Phase 5: User Story 4 - Repeatable (P3)

**Goal**: FR-006, FR-008; SC-005.

- [X] T006 [P] [US4] `KIT/scripts/corpus.ts` and `"corpus": "tsx scripts/corpus.ts"` in `KIT/package.json` per contracts/corpus.md (`--cty`, `--extra`, `--json`; exit 0/1/2; writes nothing). A test in `KIT/test/corpus-command.test.ts` runs it on the synthetic fixture (exit 0, counts printed), on a corrupted copy written to a temporary folder (exit 2), and with an extra list of synthetic calls (reported, not counted as disagreements).
- [X] T007 [US4] Run `npm run corpus -- --cty .cache/cty.dat`; `git status` shows no new file.
- [X] T008 [US4] Write `KIT/docs/corpus/cty-VER20261130.md` per research R5 (counts only; no callsign from the file; fixes with commits; file inconsistencies). Commit.

---

## Phase 6: User Story 3 - Speed (P2)

**Goal**: FR-009–FR-011; SC-004.

- [X] T009 [US3] Add a `bench` project to `KIT/vitest.config.ts` (Workers pool, `include: ['bench/**/*.bench-test.ts']`, not run by `npm test`) and `"bench": "vitest run --project bench"`. Write `KIT/bench/dxcc.bench-test.ts` per research R6: the real file via `import.meta.glob('../.cache/cty.dat', { query: '?raw' })`, skipping with a notice when absent; medians of 20 runs after a warm-up for the compiled-table load and for 500 lookups over corpus calls; 500 raw calls in mixed case with spaces (normalisation included); assert 500 lookups < 1 ms and load ≤ 4 ms on the medians, rerunning once on a miss; print both against 001's targets.
- [X] T010 [US3] Run `npm run bench`. If load ≥ 2 ms: try a faster load with identical results (research R6), proving it by the full real-file corpus agreeing before and after and the compiled-table tests; commit it if it reaches 2 ms. If not, put the target to the owner with the numbers (AskUserQuestion), and record the decision.
- [X] T011 [US3] Record the numbers in `KIT/docs/corpus/cty-VER20261130.md` and, if they differ from its recorded ones, in `WA/docs/FREE_TIER_BUDGET.md` (the country-table rows), with machine and date.

---

## Phase 7: Polish

- [X] T012 `KIT/CHANGELOG.md` Unreleased: the corpus, the command, the benchmark, any fixes (with consumer impact). Commit.
- [X] T013 In `WA`: tick 001 T045–T047 in `specs/001-radio-kit-foundations/tasks.md` with evidence; update 001's FR-025, FR-026 and SC-003/SC-004 rows and add a 020 section in `docs/TRACEABILITY.md`.
- [X] T014 Gates: `KIT` `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run release:check -- --skip-tests` (clean tree); `WA` `npm run typecheck`, `lint`, `test`, `build`, `check:kit-link`, `check:kit-pin`, `check:no-duplicates`, `npm run acceptance -- --no-browser` (AC2, AC8 gaps only). `git ls-files` in both shows no real `cty.dat`.
- [X] T015 Final check, recorded in the checklist Notes: every task `[X]`; disagreements all fixed or listed as the file's; owner decisions recorded; nothing pushed.

---

## Dependencies & Execution Order

- T001 → T002 → T003 → T004 → T005 (the real-file run needs the special cases).
- T006 can be written alongside T004–T005; T007–T008 after T005.
- T009–T011 after T003 (the benchmark uses corpus calls); T010 may need the owner.
- T012–T015 last.

## Implementation Strategy

1. **MVP**: Phases 1–2: the corpus proves the lookup against every entry of the real file.
2. Then the special cases and fixes, the command and summary, the benchmark.
