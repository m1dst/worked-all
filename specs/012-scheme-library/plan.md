# Implementation Plan: Scheme Library

**Branch**: `012-scheme-library` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-scheme-library/spec.md`

## Summary

Nine new presets, dated 2028, for the remaining WORKED_ALL_SPEC §6 ideas, each with a
hand-computed fixture:

- Worked All Parks and Worked All Summits (Parks & Peaks, split by the owner's choice);
- Kilometre Club;
- Worked All Fields;
- Worked All Zones;
- Worked All Satellites;
- GB Special-Event Hunter;
- Club Net Ladder;
- Alphabet Soup.

There is one engine change: a generic field, `suffixLetter`, the last letter of the worked
callsign's suffix. It brings the engine to 0.7.0. The schema is unchanged, and no new valid-set
kind is needed: Alphabet Soup lists A–Z as values.

Where a sketch can't be expressed, each preset uses the nearest expressible rule. Its README,
rules text and the new organisers' guide (`docs/scheme-library.md`) say so (research R2). The
playground and `contest new` pick up presets from the presets folder, so they need no code, only
their tests' preset counts updated.

## Technical Context

**Language/Version**: TypeScript 5.9 strict; Node 22.12+ (tooling)

**Primary Dependencies**:
- `@worked-all/rules-engine`, gaining one field;
- radio-kit `ham` (`baseCallsign`), unchanged;
- no new dependencies.

**Storage**: none; no migration.

**Testing**:
- **Vitest:** an engine unit table for `suffixLetter`; the golden presets (Node), and runtime parity
  (workerd, jsdom); the playground goldens; `contest new` from every new preset.
- **Bench:** one workerd bench, an upload batch against the Kilometre Club (distance scoring).

**Target Platform**: as before (Workers Free plan, browsers, the organiser's computer)

**Project Type**: engine field, data (presets and fixtures), docs

**Performance Goals**: an upload batch against the Kilometre Club within WAE 2027's batch budget
(≤ 8 ms CPU, ≤ 20 D1 queries).

**Constraints**:
- **Constitution III:** a generic field, the engine version bumped, no schema change, every
  earlier golden unchanged.
- **Constitution VIII:** fixtures hand-computed, never generated.
- **Synthetic data only.**

**Scale/Scope**: 9 presets, 9 fixtures of 2–3 entrants each, one field.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | A field read once per contact, like `prefixInitial`. Presets reuse existing scoring paths. A bench covers distance scoring | Pass |
| II. Portable | Presets are club-neutral documents. The Club Net Ladder's net time is data to edit | Pass |
| III. Contests Are Data | One generic field, documented in an ADR (0019), the field registry and the rules text; engine 0.7.0; no contest-specific code; nine new documents | Pass |
| IV. Deterministic | `suffixLetter` is a pure function of the worked callsign | Pass |
| V. Frozen / Reproducible | No change to published contests. The field is new, so no existing result changes (goldens re-run) | Pass |
| VI. Shared Foundations | Uses radio-kit's callsign parsing. No kit change is needed: the suffix is read from the base call the kit returns | Pass |
| VII. Privacy and security | Synthetic fixtures only; no real logs, no real cty.dat | Pass |
| VIII. Test-first | The field's table test is written before the field; hand-computed fixtures with their working | Pass |
| IX. Accessible | No new UI. Presets appear in existing accessible lists | Pass |
| Quality gates | No migration. The PR's rollback note is "revert": data and one additive field | Pass |

**Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/012-scheme-library/
├── plan.md
├── research.md          # R1–R6
├── data-model.md        # the presets and the field
├── quickstart.md
├── contracts/
│   ├── engine.md        # suffixLetter
│   └── presets.md       # the nine presets' rules, and how each differs from its sketch
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
packages/rules-engine/src/
  registry/fields.ts            # suffixLetter (worked group)
  rules-text/{render,example}.ts  # "Each contact counts for the last letter of the worked callsign's suffix: G4ABC counts as C."
  version.ts                    # 0.7.0
docs/decisions/0019-suffix-letter-field.md
contests/presets/
  parks-2028.json  summits-2028.json  kilometre-2028.json  fields-2028.json  zones-2028.json
  satellites-2028.json  special-events-2028.json  net-ladder-2028.json  alphabet-2028.json
  __fixtures__/<id>/            # entrants.json, log-*.adi, lists/, expected.json, README.md, rules.expected.md
docs/scheme-library.md          # the organisers' guide
WORKED_ALL_SPEC.md              # §6 rows point to presets
tests (counts):                 # runtime presets count, playground sources, entry-eligibility count
apps/worker/bench/kilometre.bench-test.ts
```

**Structure Decision**: data first. The only code is one field plus its rules-text wording; the
rest is documents, fixtures and docs.

## Phasing

1. **Field:** a failing table test for `suffixLetter`, then the field, rules text and example, and
   0.7.0; existing goldens unchanged.
2. **Presets with no engine change, one at a time:** document, then fixture and hand-computed
   expectations, then the golden run, then the rules text read and approved. Order: Zones, Fields,
   Satellites, Special-Event Hunter, Parks, Summits, Club Net Ladder, Kilometre Club.
3. **Alphabet Soup**, on the new field.
4. **Tool reach:** preset counts in the runtime, playground and eligibility tests; `contest new`
   for each new preset.
5. **Docs and bench:** the guide, §6 pointers, traceability, the budget entry, the gate.

## Complexity Tracking

None. No principle is strained.
