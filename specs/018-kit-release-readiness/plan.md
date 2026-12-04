# Implementation Plan: radio-kit release readiness

**Branch**: `018-kit-release-readiness` (records on Worked All's working branch, as for 016–017) | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/018-kit-release-readiness/spec.md`

## Summary

Make radio-kit ready for the owner's v0.1.0 tag and keep the products on released kits afterwards.
The kit gains:
- lint rules (War Machines', plus bans on dynamic code and unseeded random) and full formatting,
  both run by its release check;
- a kit-pin check (local and strict modes) that both products run;
- a forkability test, a no-duplicates scan that both products run, an identity-clash check, and
  two installation guards (record product, database owner) that both products' setup, deploy and
  doctor apply;
- five decision records and a pull-request template.

001's task list is reconciled with evidence. No behaviour players or organisers see changes, and
no data changes (research R9).

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22.12 (all three repositories)

**Primary Dependencies**: ESLint 10 with typescript-eslint 8 (already the kit's dev dependencies),
Prettier 3, the TypeScript compiler API (for the no-duplicates scan; a dev dependency everywhere),
Wrangler's platform proxy through the kit's `openD1` (isolation test)

**Storage**: none new. The guards read `d1_migrations` and the installation record

**Testing**: Vitest 4 (kit projects `pure`, `ops`, `workers`, `web`; Worked All's projects; War
Machines' scripts project)

**Target Platform**: developer machines and hosted CI (Ubuntu); Windows locally

**Project Type**: shared library (radio-kit) plus the two consumers' tooling

**Performance Goals**: each new check runs in under 10 s on a product (the no-duplicates scan
parses a few hundred files)

**Constraints**: offline checks; no push, tag, merge or deploy; synthetic fixtures; mechanical-only
formatting commit; golden fixtures untouched

**Scale/Scope**: kit 98 source files; Worked All 1,062 and War Machines 353 tracked files

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I Free-tier first | No new service; the database guard is one read during deploy | ✅ |
| II Portable, club-owned | The forkability test enforces it for the kit; the kit-pin check names no owner | ✅ |
| III Contests are data | Untouched | ✅ |
| IV Deterministic scoring | Untouched; the lint bans extend determinism to the kit's code | ✅ |
| V Frozen rules, reproducible results | Untouched; golden fixtures excluded from formatting, not edited | ✅ |
| VI Shared foundations, one copy | The core of the feature: kit pin, no-duplicates scan, a release without gaps | ✅ |
| VII Security and privacy | Identity-clash check and installation guards stop cross-product keys, sessions or data mix-ups; findings are redacted | ✅ |
| VIII Test-first | Each check is written with its failing synthetic case first | ✅ |
| IX Accessible | No interface change | ✅ |
| Workflow | Local commits only; owner steps stay with the owner; War Machines changes on the approved branch | ✅ |

Re-check after design: unchanged. No violations, so Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/018-kit-release-readiness/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/checks.md
├── checklists/requirements.md
└── tasks.md            (/speckit-tasks)
```

### Source Code

```text
radio-kit/
├── eslint.config.js                     new (R1)
├── .prettierignore                      + src/auth/__golden__/, fixtures/ (R2)
├── scripts/release-check.ts             + lint and format steps (R3)
├── src/ops/kit-pin.ts, check-kit-pin.ts new (R4) + tests
├── src/ops/no-duplicates.ts             new (R7) + test
├── src/ops/installation-guards.ts       new (R9) + isolation.test.ts
├── src/auth/identity.ts                 + identityClashes (R8) + test
├── src/ops/index.ts, src/auth/index.ts  exports
├── test/forkability.test.ts             new (R6)
├── docs/decisions/0001–0005-*.md        new (R10)
├── .github/pull_request_template.md     new (R11)
└── CHANGELOG.md                         Unreleased entries; "Known gaps" removed

WarMachines/ (branch 011-adopt-radio-kit)
├── package.json                         check:kit-pin, check:no-duplicates
├── scripts/ci-local.ts, .github/workflows/ci.yml   the two steps (local mode)
├── scripts/lib/manifest.ts              `product` field; installationProblem on read
├── scripts/{setup,deploy,doctor}.ts     the two guards
├── scripts/lib/no-duplicates.json       allowed adapters with reasons
└── scripts/test/*                       guard and step tests

WorkedAll/
├── package.json                         check:kit-pin, check:no-duplicates
├── .github/workflows/ci.yml             the two steps (local mode); workflow rules updated
├── scripts/ops/installation.ts          `product` field; installationProblem on read
├── scripts/ops/{setup-steps,deploy-steps,doctor-checks}.ts   the two guards
├── scripts/ops/no-duplicates.json       allowed adapters
├── docs/LAUNCH.md                       strict kit-pin after the tag (owner step)
├── docs/decisions/0020-kit-release-and-switch.md   dated note: lint gap closed
├── docs/TRACEABILITY.md                 018 section
└── specs/001-radio-kit-foundations/tasks.md   reconciled (R12)
```

**Structure Decision**: kit code goes where its neighbours are (`src/ops` for tooling checks,
`src/auth` for identity). Products add only thin commands and the guard calls in the tools that
already read their installation record.

## Order and commits

1. **Kit formatting** (mechanical, one commit) → **kit lint** (config, one commit) → **release
   check** steps.
2. **Kit checks**: kit pin, identity clashes, installation guards with the isolation test,
   no-duplicates, forkability (one commit each, test first).
3. **Kit records**: ADRs, PR template, changelog.
4. **War Machines** (one commit): commands, `ci:local` and CI steps, guards.
5. **Worked All**: commands, CI steps, guards, docs; then the 001 reconciliation and
   traceability; full gates in all three repositories.

## Risks

- **Worked All's `check:workflows`** validates the CI file's steps. Adding steps may need its rules
  and test updated in the same change.
- **War Machines' "ci:local stays in sync with ci.yml" test** must see both new steps in both files.
- **The no-duplicates scan's first run** may find real copies in a product. Each is either removed
  in favour of the kit (a behaviour-neutral change, checked by the product's tests) or listed as an
  allowed adapter with a reason. Anything that changes behaviour goes to the owner.
- **Remote reads in the guards** use the existing credentials of the deploy itself; dry runs and
  CI dry runs use the local database, where the guard passes.
