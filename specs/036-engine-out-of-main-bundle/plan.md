# Implementation Plan: Rules engine out of the main bundle

**Branch**: `036-engine-out-of-main-bundle` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/036-engine-out-of-main-bundle/spec.md`

## Summary

The main web chunk carries about 44 KB of the rules engine because one first-page component, the
callsign tiles, imports a one-line letter-value helper from the engine's root entry. That pulls the
whole barrel into the main chunk. Measured: pointing that import at the helper's own module takes
the main chunk from 150.0 KB to 109.0 KB, with about 1.1 KB of engine left (research R1). As built and
rebased on `main` after 035: 149.6 → 109.7 KB (research, "Measured outcome").

The plan:
- add a narrow engine entry, `@worked-all/rules-engine/letters`, and use it in the tiles;
- add a build guard that fails if engine code beyond that entry reaches the main chunk;
- make the bundle report name the main chunk;
- prove with an e2e test that first pages load only the main chunk;
- fix a gap the work exposed: a lazy chunk that fails to load (after a deploy) blanks the screen.

No engine behaviour, Worker code, data or radio-kit changes.

## Technical Context

**Language/Version**: TypeScript 5 (strict), React 19, Vite 8 (Rolldown), Node 22 tooling

**Primary Dependencies**: none new

**Storage**: N/A, no data changes

**Testing**: Vitest (unit tests for the guard function, the boundary and the reload), the full
existing suite including engine golden and parity tests, and Playwright (new
`first-page-weight.spec.ts` plus the existing journeys)

**Target Platform**: browsers on phone and desktop; the build runs in Node and CI

**Project Type**: web application (SPA + Worker), monorepo with `packages/rules-engine`

**Performance Goals**: main chunk ≤ 110 KB gzipped (SC-001; 109.0 KB measured in the experiment);
a leaderboard with an empty cache fetches ≥ 35 KB less script (SC-002)

**Constraints**: no change to any score, preview, explanation or rules text (FR-004); Worker
untouched (FR-008); radio-kit untouched (FR-009); build limit stays 200 KB for the largest chunk
(ADR-0038)

**Scale/Scope**: about 6 source files changed or added in the web app, 2 in the engine package,
1 build script, 1 e2e spec, 1 ADR

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
| --- | --- | --- |
| I. Free-Tier First | No Worker, D1 or request change. Less script per visit. | Pass |
| II. Portable deployments | No config, secrets or club values. The guard is generic. | Pass |
| III. Contests are data | No contest-specific code; rules text still comes from the rules document. | Pass |
| IV. Server-authoritative, pure engine | The engine stays pure. The new entry re-exports an existing pure module, adds no dependency and changes no behaviour. | Pass |
| V. Frozen rules, reproducible results | No `ENGINE_VERSION`, schema or hash change (R6). | Pass |
| VI. Shared foundations | No kit code copied or patched (R7). | Pass |
| VII. Security and privacy | No change to CSP, headers or inputs. The reload uses only `sessionStorage`, holding a time. | Pass |
| VIII. Test-first, proven against history | Guard, boundary and reload get failing tests first. Golden and parity suites must pass unchanged. | Pass |
| IX. Accessible | The new error state is announced, keyboard operable and uses existing tokens and components. | Pass |
| Engineering: dependencies | None added. | Pass |
| Workflow: ADR | ADR-0039 records the narrow entry and the guard. ADR-0038 stays the record for the 200 KB limit. | Planned |

**Post-design re-check (after Phase 1)**: all pass. The owner decides afterwards whether to lower
the build limit, or add a main-chunk limit, from the measured sizes (spec US3, FR-010).

## Project Structure

### Documentation (this feature)

```text
specs/036-engine-out-of-main-bundle/
├── plan.md              # this file
├── research.md          # R1–R7 and the measured sizes
├── data-model.md        # no stored data; the build's objects
├── quickstart.md        # how to verify
├── contracts/
│   ├── engine-entries.md    # @worked-all/rules-engine and …/letters
│   └── build-guard.md       # mainChunkGuard and the bundle report
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/rules-engine/
├── package.json                       # exports: "." and "./letters"
└── src/letters.ts                     # new: re-exports charValue, letterValue, LetterValues

apps/web/
├── build/main-chunk-guard.ts          # new: Vite plugin + pure engineModulesIn()
├── build/main-chunk-guard.test.ts     # new
├── vite.config.ts                     # registers mainChunkGuard()
└── src/
    ├── frame/CallsignTiles.tsx        # imports from @worked-all/rules-engine/letters
    ├── frame/LazyBoundary.tsx         # new: error boundary for lazy routes
    ├── frame/lazy-boundary.test.tsx   # new
    ├── lib/reload-once.ts             # new: vite:preloadError → reload once
    ├── lib/reload-once.test.ts        # new
    ├── main.tsx                       # installs reload-once
    └── App.tsx (and Contest.tsx)      # Suspense wrapped in LazyBoundary

scripts/check-bundle.ts                # names the main chunk (from dist/index.html) and the largest
tests/e2e/first-page-weight.spec.ts    # new
docs/decisions/0039-engine-out-of-main-chunk.md   # new
docs/TRACEABILITY.md                   # 036 rows
```

**Structure Decision**: the existing monorepo layout. Build-time code for the web app goes in a new
`apps/web/tooling/` folder (not `build/`, which `.gitignore` ignores), beside `vite.config.ts`, which
already holds the inline `flags()` plugin. The web tsconfig includes it; lint already covers it.

## Phases (for /speckit-tasks)

1. **Narrow entry (US1)**:
   - add `src/letters.ts` and the `./letters` export, with a test that `charValue` from both
     entries is the same function;
   - switch `CallsignTiles`;
   - measure.
2. **Guard (US3)**:
   - write the failing unit tests for `engineModulesIn()`, then the plugin;
   - register it;
   - check that a deliberate root import in a first-page file fails the build with the file names;
   - `check-bundle.ts` reports the main chunk by name.
3. **Lazy-load failures (US2, FR-006)**: tests first, then `reload-once` and `LazyBoundary`; wrap
   the route `Suspense` in `App.tsx` and `Contest.tsx`.
4. **Proof (US1, US2)**:
   - `first-page-weight.spec.ts`, including a lazy chunk that returns 404;
   - the full suite, golden and parity tests, and the whole e2e suite;
   - `npm run build`;
   - re-measure on the branch rebased on `main` after 035 and ADR-0038 merge.
5. **Records (FR-010)**:
   - ADR-0039 with before and after sizes;
   - TRACEABILITY;
   - this plan's numbers updated;
   - the owner's decision on the limit asked for, not assumed.

## Complexity Tracking

No constitution violations.
