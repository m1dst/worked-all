# Requirements traceability

Maps every functional requirement (FR) and success criterion (SC) to the tests that verify it
(constitution, "Development Workflow"). Status: **planned** (no test yet), **partial**, or **covered**.
Updated by each feature's closing task (001 T089, 002 T086).

## 001 radio-kit shared foundations

Kit tests live in the separate `radio-kit` repository (`src/**/*.test.ts`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-005 (repository, modules, releases, pin check, CI) | — | planned |
| FR-010 extended ADIF fields | `radio-kit/src/adif/extended-fields.test.ts` | covered (local) |
| FR-011 normalisation identical to War Machines | `radio-kit/src/ham/ham.test.ts`, `radio-kit/src/adif/adif.test.ts` | covered (local) |
| FR-012 product-specific code stays in War Machines | `radio-kit/src/ham/ham.test.ts` (mode-rule helpers removed) | partial |
| FR-020–FR-024, FR-028 country file parse, lookup, WPX, version, continent | `radio-kit/src/dxcc/dxcc.test.ts` | covered (local) |
| FR-025 reference corpus | — | planned |
| FR-026 lookup performance | — | planned (Node probe: load 4.1 ms, 500 lookups 0.7 ms) |
| FR-027 updater | — | planned |
| FR-030–FR-063 | — | planned |
| SC-001–SC-007 | — | planned |

## 002 contest rules engine

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 schema version | `test/validator/cases.json` (wrong schema version) | covered |
| FR-002 structural and semantic validation with located messages | `test/validator/validator.test.ts`, `test/validator/cases.json` | covered |
| FR-003 warnings | `test/validator/cases.json` (warning cases) | covered |
| FR-004 no executable content; named patterns only | `test/validator/validator.test.ts` (determinism and safety), `test/unit/operators.test.ts` | covered |
| FR-005 rules hash | `test/unit/merge-reduce.test.ts` | covered |
| FR-010 contact filter | `test/unit/map.test.ts` | covered |
| FR-011 fields | `test/unit/enrich.test.ts` | covered |
| FR-012 operators | `test/unit/operators.test.ts` | covered |
| FR-013 classifications | `test/unit/dimensions.test.ts` | covered |
| FR-020 entity and valid set | `test/unit/map.test.ts`, `test/unit/us7.test.ts`, `test/golden/presets.test.ts` | covered |
| FR-021 credit dimensions | `test/unit/map.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-022 points, functions, multipliers | `test/unit/us7.test.ts` | covered |
| FR-023 totals (sum, best, count, × distinct, group multiplier) | `test/unit/merge-reduce.test.ts`, `test/unit/us7.test.ts`, `test/unit/group-multiplier.test.ts` | covered |
| FR-024 bonuses | `test/unit/us7.test.ts` | covered |
| FR-025 periods | `test/unit/us7.test.ts`, `test/golden/presets.test.ts` (2015–2018) | covered |
| FR-026 declarations and custom fields | `test/unit/us7.test.ts`, `test/golden/presets.test.ts` (2015, 2017) | covered |
| FR-027 no Scrabble function | `test/unit/registry-coverage.test.ts` | covered |
| FR-030, FR-031 purity and stable ordering | `test/property/partition.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-032 reference-data policy and reclassify | `test/unit/us7.test.ts` | covered |
| FR-040 incremental = full rebuild | `test/property/partition.test.ts` (1,000 runs) | covered |
| FR-041 same results in every runtime | `test/runtime/presets.runtime.test.ts` (Node, workerd, jsdom) | covered |
| FR-050 leaderboards | `test/unit/boards.test.ts` | covered |
| FR-051 ranking and tie-breaks | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-052 awards and one-award policy | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-060 explanations | `test/unit/explain.test.ts`, `test/property/explain-consistency.test.ts` | covered |
| FR-061 rules text | `test/unit/rules-text.test.ts`, `test/golden/rules-text.test.ts`, `test/unit/registry-coverage.test.ts` | covered (en-GB; golden for wae-core) |
| FR-070 historical presets | `test/golden/presets.test.ts` | covered (12 historical schemes; full reference lists arrive with feature 003) |
| FR-071 WAE 2027 preset | `test/golden/presets.test.ts` (wae-2027) | covered |
| FR-072 fixtures, expected results and rules text per preset | `test/golden/presets.test.ts`, `scripts/make-preset-fixtures.ts` | covered (13 presets) |
| SC-001 every scheme as data, 100% of fixture results | `test/golden/presets.test.ts`, `test/runtime/presets.runtime.test.ts` | covered (12 historical schemes and WAE 2027; no scheme-specific code) |
| SC-002 incremental equality | `test/property/partition.test.ts` | covered (1,000 runs) |
| SC-003 server budget | `bench/engine.bench-test.ts` (`npm run bench`), docs/FREE_TIER_BUDGET.md | covered, load-sensitive: workerd 3.3–4.0 ms < 4 ms on a quiet workstation; 4.0–5.5 ms while other programs load the CPU (2026-12-01, same code). Run on a quiet machine or a dedicated CI runner |
| SC-004 browser preview | `scripts/bench-preview.ts` (`npm run bench:preview`) | covered (1.7–2.3 s < 5 s at 4× throttling) |
| SC-005 every outcome explained | `test/unit/explain.test.ts`, `test/property/explain-consistency.test.ts` | covered |
| SC-006 organiser builds a scheme in under an hour | — | planned (T083, organiser drill) |
| SC-007 club review of the WAE 2027 rules page | — | planned (T084) |
| SC-008 reproduce the 2025 table | — | blocked: no historic contest data exists (T082). Substitute evidence: `test/real-data/scrabble-2026.test.ts` (T087) replays 41,859 real 2026 club QSOs with every difference attributed to a cause |
