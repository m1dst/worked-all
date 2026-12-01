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
| FR-020 entity and valid set | `test/unit/map.test.ts`, `test/golden/wae-core.test.ts` | partial (country file; lists and builtins in US7/US4) |
| FR-021 credit dimensions | `test/unit/map.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-022 points | `test/unit/map.test.ts` | partial (fixed points; functions and multipliers in US7) |
| FR-023 totals | `test/unit/merge-reduce.test.ts` | partial (`sum`; `best`, `count`, `times` in US7) |
| FR-024–FR-026 bonuses, periods, declarations, custom fields | — | planned (US7) |
| FR-027 no Scrabble function | `test/unit/registry-coverage.test.ts` | covered |
| FR-030, FR-031 purity and stable ordering | `test/property/partition.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-032 reference-data policy | — | planned (US7) |
| FR-040 incremental = full rebuild | `test/property/partition.test.ts` (1,000 runs) | covered |
| FR-041 same results in every runtime | — | planned (T002, T077) |
| FR-050 leaderboards | `test/unit/boards.test.ts` | covered |
| FR-051 ranking and tie-breaks | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-052 awards and one-award policy | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-060 explanations | `test/unit/explain.test.ts`, `test/property/explain-consistency.test.ts` | covered |
| FR-061 rules text | `test/unit/rules-text.test.ts`, `test/golden/rules-text.test.ts`, `test/unit/registry-coverage.test.ts` | covered (en-GB; golden for wae-core) |
| FR-070 historical presets | `test/golden/presets.test.ts` | partial (Europe 2025, Members 2022, Squares 2023 done; 9 to go) |
| FR-071 WAE 2027 preset | `test/golden/presets.test.ts` (wae-2027) | covered |
| FR-072 fixtures, expected results and rules text per preset | `test/golden/presets.test.ts`, `scripts/make-preset-fixtures.ts` | partial (4 presets) |
| SC-002 incremental equality | `test/property/partition.test.ts` | covered |
| SC-001, SC-003–SC-008 | — | planned |
