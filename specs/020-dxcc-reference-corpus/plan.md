# Implementation Plan: DXCC reference corpus

**Branch**: `020-dxcc-reference-corpus` (records on Worked All's working branch, as for 016–019) | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/020-dxcc-reference-corpus/spec.md`

## Summary

Prove radio-kit's DXCC lookup against the country file itself and measure its speed. A kit library
function builds a corpus from a parsed file: one call per alias prefix (with a suffix no longer
alias matches), one per exact call, plus committed special cases. Expected results come from the
file alone. A test runs it on the synthetic fixture always and on the local real file when
present. A command reports on any file. A Workers-runtime benchmark measures table load and 500
lookups against 001's targets and Worked All's budget. Kit bugs found are fixed with tests; a
summary of counts (never the file) is committed.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22.12

**Primary Dependencies**: the kit's own `dxcc` and `ham` modules; Vitest 4 with
`@cloudflare/vitest-plugin` (Workers pool) for the benchmark, as the kit's `workers` project

**Storage**: none; the real file stays in the kit's git-ignored `.cache/`

**Testing**: Vitest projects `pure` (corpus test) and a new opt-in `bench` project (Workers pool)

**Target Platform**: Node (test, command) and workerd (benchmark)

**Project Type**: library (radio-kit), plus records in Worked All

**Performance Goals**: 001's targets: table load < 2 ms, 500 lookups < 1 ms; Worked All's budget:
load ≤ 4 ms per cold start

**Constraints**: the real file is never committed (ADR-0005); no download; synthetic calls in
committed files; kit commits local only

**Scale/Scope**: real file of 346 entities and about 2,800 exact calls plus several thousand alias
prefixes; synthetic fixture of 16 entities

## Constitution Check

| Principle | Check | Status |
|---|---|---|
| I Free-tier first | The benchmark checks the lookup fits the per-request budget | ✅ |
| II Portable | No installation data; the command takes any file | ✅ |
| III Contests are data | Untouched | ✅ |
| IV Deterministic scoring | The corpus proves the lookup is a pure function of the file; fixes keep it pure | ✅ |
| V Reproducible results | A fix that would change a published contest's results goes to the owner first | ✅ |
| VI One copy | The corpus lives in the kit, usable by both products | ✅ |
| VII Privacy | Only counts committed; private extra calls never committed | ✅ |
| VIII Test-first, proven against history | The corpus is the proof; each fix has a test | ✅ |
| IX Accessible | No interface change | ✅ |

Re-check after design: unchanged.

## Project Structure

```text
specs/020-dxcc-reference-corpus/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/corpus.md
└── checklists/requirements.md

radio-kit/
├── src/dxcc/corpus.ts                  new: buildCorpus, runCorpus, SPECIAL_CASES
├── src/dxcc/corpus/special-cases.json  new: hand-verified cases (synthetic calls)
├── src/dxcc/corpus.test.ts             new (project pure)
├── src/dxcc/index.ts                   exports
├── scripts/corpus.ts                   new: npm run corpus
├── bench/dxcc.bench-test.ts            new (project bench, Workers pool)
├── vitest.config.ts                    + project bench (excluded from npm test)
├── package.json                        + corpus, bench scripts
├── docs/corpus/cty-VER20261130.md      new: the run's summary (counts only)
└── CHANGELOG.md                        Unreleased

WorkedAll/
├── specs/001-radio-kit-foundations/tasks.md   T045–T047 ticked
├── docs/TRACEABILITY.md                       001 FR-025, FR-026 rows; 020 section
└── docs/FREE_TIER_BUDGET.md                   kit benchmark numbers (if they change)
```

## Order

1. Corpus library and special cases, test first on the synthetic fixture (with its self-check).
2. Run on the real file; fix kit bugs found (each with a test), checking Worked All's golden and
   real-data tests before any fix.
3. Command; summary file.
4. Benchmark project and test; if load misses 2 ms, try a faster load with identical results, else
   put the target to the owner.
5. Records and gates.

## Risks

- **Disagreements that are the file's, not the kit's** (for example an alias whose overrides
  conflict with its entity): reported and listed in the summary, not "fixed" in the kit.
- **Callsign rules rejecting real exact calls** (unusual formats): reported as "not callsigns";
  a change to the callsign rules would affect both products and goes to the owner.
- **Load time**: likely above 2 ms (001 probe 4.1 ms; Worked All 3.3–4.75 ms); research R6.
