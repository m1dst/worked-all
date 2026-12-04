# Implementation Plan: Worked All Parks & Peaks

**Branch**: `016-parks-and-peaks` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/016-parks-and-peaks/spec.md`

## Summary

Two generic building blocks for the rules vocabulary, and the scheme built on them.

- **A `firstOf` dimension** (research R1): a named value taken from the first of several fields
  that has one. Used as the entity, it makes parks, WWFF areas and summits one collection. A
  contact still earns one credit per leaderboard (ADR-0003).
- **The entrant's own references** (R2):
  - radio-kit reads `MY_POTA_REF`, `MY_SOTA_REF` and `MY_WWFF_REF` (a local kit commit, R8);
  - migration 0009 adds three nullable columns to `contacts`;
  - the engine gains fields `myPotaRef`, `mySotaRef` and `myWwffRef`.
- **An `eachValue` bonus** (R4): points for each different value of a field among the contacts
  that meet the contact rules.
  - `mapQso` emits a separate **bonus credit** for it, keyed with a `#` prefix that ordinary keys
    can never have.
  - Bonus credits merge "earliest wins" like any other, so incremental scoring still equals a
    rebuild.
  - Reduce turns them into one bonus award. Documents without the bonus reduce byte-identically.
- **Reference lists** (R3): the six reference fields give the first of a comma-separated list.
- **The preset `parks-peaks-2028`**, with hand-worked fixtures, a golden rules page, a guide
  entry, and listings in the playground and `contest new`.
- **The upload page sends the optional fields** (research R12, found by analysis): it read ADIF
  without `extended`, so no real upload has carried references, locators or satellite fields. It
  now does, splitting any request that would pass 128 KB.
- **The rest:** engine 0.8.0, ADR-0022, and contest@1 gaining two additive variants (R10).
  Public readers of `credits` filter out bonus credits, so an own reference is never public (R5).

## Technical Context

**Language/Version**: TypeScript 5.x, Node 22.12+; the Worker on workerd

**Primary Dependencies**:
- existing only: the rules engine, `@sdarc/radio-kit` (through its `file:` link), and Vitest
  (with the Workers pool and jsdom);
- no new package.

**Storage**:
- D1 migration `0009_own_refs.sql`: `contacts.my_pota_ref`, `my_sota_ref` and `my_wwff_ref`, each
  ≤ 32 characters;
- `credits`: no schema change. Bonus credits are rows keyed `#…` (data-model.md).

**Testing**:
- Vitest `rules-engine`, `rules-engine-workers` and `rules-engine-browser`: vocabulary, reduce,
  explanations, rules text, and the presets in every runtime;
- `worker`: migration, upload storage, repeat-upload fill, public privacy;
- `admin-node`: the scheme-library guide and `contest new`;
- the kit: the extended-field tests;
- 014's `npm run acceptance`: AC1, AC4 and AC5 run again.

**Target Platform**: the existing Worker, browser (playground, upload preview) and Node tooling

**Project Type**: Rules-engine primitive, shared-kit field addition, and a preset (monorepo:
packages, apps, contests)

**Performance Goals**: no measurable change in per-contact scoring. The 014 AC5 run (20,000
contacts, every batch within the CPU budget) passes with own references in its log.

**Constraints**:
- Free plan: columns, not rows; bonus winners are tens per entrant;
- every existing preset and stored result unchanged;
- synthetic data only;
- kit: local commit only;
- nothing deploys.

**Scale/Scope**: one new preset; engine vocabulary +1 dimension shape, +3 fields and +1 bonus kind;
6 worker readers reviewed (R5).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Free-tier first | Three nullable columns; bonus credits are at most one row per distinct place per entrant per leaderboard. No new request path, no new service. AC5 measured again (R6). | ✓ |
| II. Portable, club-owned | No club values. Migration 0009 is additive, through Wrangler's migration table; the PR carries its rollback note. | ✓ |
| III. Contests are data | Parks & Peaks is a document. The missing pieces are added generically (`firstOf`, own-reference fields, `eachValue`), with ADR-0022, tests, engine 0.8.0 and an additive schema change. No contest-specific code. | ✓ |
| IV. Deterministic scoring | Bonus credits use the same commutative earliest-wins merge. The property test (incremental = rebuild, any order or batch split) is extended to bonus credits. The engine stays pure. | ✓ |
| V. Frozen rules, reproducible results | No stored contest uses the changed fields. Existing expected results unchanged; two template rules texts change, reviewed (FR-013). The cache key moves with the engine version, as at 0.6.0 and 0.7.0 (R11). | ✓ |
| VI. Shared foundations | ADIF fields are read by radio-kit, not patched locally (R8). Choosing the first of a list is a scoring rule, so it lives in the engine (R3). | ✓ (kit change is local until the owner tags a release) |
| VII. Privacy minimisation | Own references come from the entrant's own log. They are kept like other log fields, and shown only to the entrant and organiser. Public readers exclude bonus credits, with a test (R5). No full ADIF stored. | ✓ |
| VIII. Test-first, verified | Engine tests from contracts/engine.md and the hand-worked fixture (contracts/preset.md) are written first. Every historical scheme keeps its goldens. | ✓ |
| IX. Accessible | No new view. Bonus awards appear in the existing entrant page's bonus list. | ✓ |

**Re-check after Phase 1:** unchanged, all ✓.

## Project Structure

### Documentation (this feature)

```text
specs/016-parks-and-peaks/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── engine.md       # firstOf, own-reference fields, reference lists, eachValue, texts
│   ├── kit-adif.md     # radio-kit: MY_POTA_REF, MY_SOTA_REF, MY_WWFF_REF
│   └── preset.md       # parks-peaks-2028, its fixture and guide entry
└── tasks.md            # /speckit-tasks
```

### Source Code

```text
L:\Projects\Radio\SDARC\radio-kit (local commit)
  src/ham/qso.ts                         # QsoInput, QsoExtras, QSO_EXTENDED_FIELDS, normalise
  src/adif/parse.ts                      # EXTENDED map += MY_POTA_REF, MY_SOTA_REF, MY_WWFF_REF
  src/adif/extended-fields.test.ts

packages/rules-engine/
  src/version.ts                         # 0.8.0
  src/schema/types.ts, spec.ts           # Dimension = Classification | { firstOf }; Bonus += eachValue
  src/registry/fields.ts                 # my*Ref fields; first-of-list for the six reference fields
  src/compile/compile.ts                 # firstOf dimensions (need, cycle-free); eachValue bonuses
  src/enrich/enrich.ts                   # get(): firstOf
  src/validate/semantic.ts               # firstOf and eachValue checks
  src/score/map.ts                       # bonus credits (contact-rule checks only)
  src/score/reduce.ts                    # set bonus credits aside; eachValue awards; isBonusKey
  src/explain/explain.ts                 # kind of reference; "also counts towards …"
  src/rules-text/render.ts               # firstOf entity, eachValue and reference-list sentences
  test/…                                 # unit, property and runtime tests
contests/schema/contest@1.schema.json     # regenerated (additive)
contests/presets/parks-peaks-2028.json
contests/presets/__fixtures__/parks-peaks-2028/   # logs, entrants, expected.json, rules.expected.md
migrations/0009_own_refs.sql
apps/worker/src/scoring/contacts.ts       # EXTRA_COLUMNS += my_*_ref
apps/worker/src/scoring/store.ts          # repeat upload fills own refs; counts exclude '#' keys
apps/worker/src/public/entrant.ts, activity.ts   # exclude bonus credits
apps/worker/test/own-refs.test.ts, migration-0009.test.ts
apps/web/src/upload/preview.ts            # read ADIF with { extended: true } (R12)
apps/web/src/pages/Upload.tsx (or its batcher)   # split requests over 128 KB (R12)
apps/web/…                                # only if the entrant page needs the award label (checked in tasks)
docs/decisions/0022-parks-and-peaks-primitives.md
docs/scheme-library.md, WORKED_ALL_SPEC.md §6, docs/TRACEABILITY.md, docs/FREE_TIER_BUDGET.md
```

**Structure Decision**:
- **The vocabulary** lives in the rules engine, where every earlier primitive lives (ADR-0017,
  ADR-0019).
- **ADIF reading** stays in radio-kit (constitution VI).
- **The worker** changes only where it stores contacts and where public pages read credits.
- **The preset and fixtures** follow 012's layout, so the existing scheme-library harness picks
  them up.

## Complexity Tracking

None. The bonus-credit key prefix is the smallest change that keeps ADR-0003's merge, and the
worker's storage, untouched (R4).
