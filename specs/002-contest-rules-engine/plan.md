# Implementation Plan: Contest Rules Engine

**Branch**: `002-contest-rules-engine` (specs on `specs/001-002-foundations`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-contest-rules-engine/spec.md`

## Summary

A pure TypeScript package, `packages/rules-engine`, that validates, compiles, explains, scores,
ranks and renders contests described by JSON rules documents (`worked-all/contest@1`). One
descriptor registry defines the whole vocabulary (fields, operators, dimensions, functions,
aggregates, bonuses, tie-breaks) and drives the validator, the generated JSON Schema, the
evaluator and the en-GB rules-text renderer, so the rules page cannot disagree with the scoring.
Scoring is split into a per-QSO **map** (QSO → credits) and a per-entrant **reduce** over winning
credits, merged by a commutative "earliest wins" rule. That makes incremental scoring equal a full
rebuild and keeps each upload within the Free-plan CPU budget. The package ships with presets for
twelve historical SDARC schemes (expressed with today's conventions, D11) and Worked All Europe 2027, each with hand-checked fixtures and
golden rules text.

## Technical Context

**Language/Version**: TypeScript 5.9 strict (same flags as radio-kit, research 001 R2), ES2023

**Primary Dependencies**: `@sdarc/radio-kit/ham`, `@sdarc/radio-kit/dxcc` (v0.1). No other runtime dependencies. Dev: Vitest 4, `fast-check`, `tsx`

**Storage**: none (pure). Interfaces defined for feature 005's storage: candidate credits, winners, scores

**Testing**: Vitest unit (test-first), fast-check property tests, golden files per preset, validator suite, workerd benchmarks

**Target Platform**: Cloudflare Workers (authoritative), browsers in a Web Worker (preview), Node via `tsx` (organiser CLI, rebuilds)

**Project Type**: library plus a small CLI

**Performance Goals**: map 500 QSOs × 3 contests < 4 ms CPU on workerd; compile < 1 ms (cached per isolate); browser preview of 20,000 QSOs < 5 s on a mid-range phone (Chrome DevTools "Mid-tier mobile": 4× CPU throttling); reduce for one entrant and board < 1 ms for 2,000 winning credits

**Constraints**: no clock, randomness, I/O or `eval` (constitution IV, III); deterministic ordering (R7); every operator total; British English output

**Scale/Scope**: about 40 fields, 14 operators, 4 aggregates, 3 bonus kinds, 4 tie-break keys, up to 20 leaderboards per contest; 10 presets

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Map/reduce split, per-isolate caching, lazy enrichment, workerd benchmark gate (R2, R11) | Pass |
| II. Portable | No club-specific values in the engine. Presets are data, with club names only in SDARC preset files under `contests/presets/`, which clubs replace | Pass |
| III. Contests Are Data | One registry, no contest ids in code, closed vocabulary, named patterns instead of regex, generated rules text (R1, R6, R8) | Pass |
| IV. Deterministic Scoring | Pure functions, total orders, commutative merge, property tests (R2, R7, R13) | Pass |
| V. Frozen Rules / Reproducible | `rulesHash` identity; results carry reference data versions; `reclassify` support for country-file updates (FR-032) | Pass |
| VI. Shared Foundations | Uses radio-kit for every generic radio function; adds `locatorCentre`/`distanceKm` to kit `ham` instead of locally (001 contract updated) | Pass |
| VII. Security | Documents cannot execute code; bounded document size (≤ 256 KB) and counts (boards ≤ 20, list refs ≤ 50, predicate depth ≤ 8) | Pass |
| VIII. Test-First, Proven Against History | Test-first per primitive; twelve historical presets (today's conventions, D11) plus WAE 2027 with golden results and text | Pass |
| IX. Accessible, On-Brand | Rules view model is semantic (headings, lists, tables with captions) for accessible rendering in 006 | Pass |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/002-contest-rules-engine/
├── plan.md  research.md  data-model.md  quickstart.md
├── contracts/
│   ├── rules-document.md    # the contest@1 vocabulary (normative)
│   ├── engine-api.md        # functions, types, invariants
│   └── explanations.md      # reason codes and messages
└── checklists/requirements.md
```

### Source Code (this repository)

```text
packages/rules-engine/
├── package.json                    # "@worked-all/rules-engine", TS source, deps: @sdarc/radio-kit
├── src/
│   ├── registry/                   # descriptors: fields.ts operators.ts dimensions.ts functions.ts aggregates.ts bonuses.ts tiebreaks.ts patterns.ts
│   ├── schema/                     # document types, generate-json-schema.ts
│   ├── validate/                   # structural + semantic validation, issue codes, suggestions
│   ├── compile/                    # predicate → closure, needed-field analysis, cache key
│   ├── enrich/                     # QSO → EnrichedQso (lazy, needs-driven)
│   ├── score/                      # map.ts merge.ts reduce.ts rank.ts awards.ts reclassify.ts
│   ├── explain/                    # reasons, messages
│   ├── rules-text/                 # view model + en-GB phrases + markdown renderer (tests)
│   └── index.ts
├── test/                           # unit per primitive, property/, validator/, golden runner
└── bench/                          # workerd benchmarks
contests/
├── schema/contest@1.schema.json    # generated, committed
└── presets/
    ├── wac-2015.json  wapc-2017.json  ukei-2018.json  wap-2019.json  wap-2020.json
    ├── wae-2021.json  wam-2022.json   was-2023.json   wae-2025.json  wae-2027.json
    └── __fixtures__/<id>/          # entrants.json, log-*.adi, lists/*.json, expected.json, rules.expected.md
scripts/contest.ts                  # validate | score | rules | explain
```

**Structure Decision**: npm workspaces (`packages/*`), mirroring War Machines; the engine is a
workspace package, and the presets are root-level data for organisers.

## Phase 0: Research

Complete. See [research.md](research.md) (R1–R13). No open NEEDS CLARIFICATION.

Cross-feature dependencies:
- **001 v0.1** (`ham`, `dxcc`, including new `locatorCentre`/`distanceKm`). Until it is tagged, the
  engine develops against a local kit link. The pin check (001 FR-004) blocks merge to `main`
  until a tag exists.
- **003** provides full reference lists; 002 fixtures carry subsets (R10).

## Phase 1: Design

- [data-model.md](data-model.md): Contest (document), CompiledContest, EnrichedQso, EntrantContext, Credit, CandidateCredit/Winner, Score, Standing, AwardResult, Explanation, RulesView, Issue.
- [contracts/rules-document.md](contracts/rules-document.md): normative vocabulary of `contest@1`.
- [contracts/engine-api.md](contracts/engine-api.md): public API and invariants.
- [contracts/explanations.md](contracts/explanations.md): reason codes and message templates.
- [quickstart.md](quickstart.md): validation scenarios per user story.

## Constitution Check (post-design)

Still passes. The design adds one dev dependency (`fast-check`) and no runtime dependencies.
Document size and depth limits address constitution VII. The kit change (`locatorCentre`,
`distanceKm`) is made in radio-kit, as principle VI requires.

## Complexity Tracking

None.
