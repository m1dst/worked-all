# Specification Quality Checklist: radio-kit release readiness

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-04
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- **Validation iteration 1** (2026-12-04): every item passes, with no clarification markers.
- **Scope:** the open, non-owner parts of 001 that make radio-kit ready to tag (lint, formatting,
  kit pin, forkability, no duplicates, identity clashes, pull-request template, decision records,
  001 reconciliation). The owner picked it on 2026-12-04 from the candidates left after 017. The
  others stay available: an accessibility pass (AC8), large-log preview speed (AC5) and the DXCC
  reference corpus (001 T045–T047). The 2025 comparison stays blocked with no data.
- **Names kept from the product:** lint, the formatter, lock file, `ci:local`, `release:check`,
  `#vX.Y.Z`, `.wm`/`.wa`, `scripts/lib/d1.ts` and ADR-0020 are existing names, tools or decisions,
  cited and not designed here. The spec is for maintainers, so these terms are its audience's.
- **Survey (2026-12-04):** the kit has a `lint` script but no configuration; `format:check` lists
  20 files, one of them a golden fixture (`src/auth/__golden__/war-machines.json`), which is why
  fixtures are excluded rather than reformatted; the kit's `docs/decisions` folder is empty; it has
  no `.github` folder; Worked All has `check:kit-link` (no switch back to a folder link), which the
  kit-pin check complements; War Machines has no kit-pin check.
- **Defaults** (in Assumptions):
  - War Machines' lint rules, as the stricter;
  - local mode for the kit-pin check until the owner tags;
  - installation records without a product id are read by their folder;
  - owner steps from 001 stay out of scope.
- **Analysis (2026-12-04)**: 7 findings, all applied.
  - **I1 (high):** War Machines' hosted CI has had no kit checkout since 017 stage 1, so its
    `npm ci` would fail on the folder link. Added T009b (Worked All's token-gated checkout steps in
    War Machines' `ci.yml` and `deploy.yml`) and research R5's note.
  - **A1:** FR-011 says the products' tools refuse, using the kit's guards.
  - **A2:** FR-010 and Key Entities list all eight identity values.
  - **A3:** the forkability scan covers tests in `src/`; fixtures use the owner `example` (R6, T006).
  - **C1:** T012 and T013 assert that the Worker and database names come from one installation id.
  - **U1:** SC-002 refers to every refusal case in the contract.
  - **D1:** T005 adds the owner's 0.1.0-or-0.2.0 decision to the owner steps.
- **Implementation (2026-12-04)**: T001–T025 and T009b done.
  - **Baselines** (T001): the three trees were clean (kit `0c4201a`, War Machines `cad174b`, Worked
    All `d5130fb`); kit 375 tests and typecheck; War Machines `ci:local` green at `20d0e82`
    (`cad174b` changed docs only); Worked All's gate green at `f4cc1fd` (later commits are specs
    only); `check:workflows` passes; 20 kit files unformatted, as expected.
  - **Kit commits** (local): `1c53516` formatting (18 files; the golden fixture excluded, not
    reformatted), `226e90e` lint (no code change needed), `3de4957` release check, `325019c`
    changelog, `7d2742f` and `eaf6f59` kit pin (the fix: the command ran silently through the
    linked folder; it now compares real paths, with a test), `b5e2a0b` identity clashes, `a5d8bee`
    and `28cd824` installation guards (the second adopts Worked All's stricter setup rule: tables
    without a migration history are another product's), `ad4b4f4` and `0413b2c` no-duplicates
    (`typescript` an optional peer), `bdc8776` forkability, `70dc853` ADRs, PR template and
    README, `57ed497` changelog.
  - **Forkability findings fixed:** the kit's DXCC tests used the owner's callsign (now the
    synthetic `M1ABC`), and a provenance comment named the club's earlier codebase (reworded).
    Test-only changes; no behaviour change.
  - **War Machines** `ef95fcf` (local): kit pin and no-duplicates in `ci:local` and CI; the
    private kit's checkout in CI and Deploy (analysis I1); the guards in setup, deploy and doctor.
    `ci:local -- --skip-docker` green (scripts 88; ops snapshots unchanged).
  - **Worked All** (uncommitted until asked): kit pin and no-duplicates in `package.json` and CI;
    the guards in setup (now the kit's `databaseOwner`), deploy (step 3, before any change) and
    doctor; ADR-0001, ADR-0020 note, LAUNCH steps 2, 5 and 7, WORKED_ALL_SPEC §3, 001 tasks and
    TRACEABILITY.
  - **No duplicates:** both products clean on the first run (War Machines 353, Worked All 1,068
    tracked files); no allowed adapters were needed.
  - **001 reconciliation:** 43 open tasks before, 16 after; every open task names why (owner
    step, blocked on the release, or the DXCC corpus candidate); 74 of 90 ticked.
  - **Gates** (T024): kit 415 tests, lint, format, typecheck, `release:check -- --skip-tests` all
    ✓ on a clean tree; War Machines `ci:local` green; Worked All typecheck, lint, build,
    `check:kit-link`, `check:kit-pin` (pending: folder link), `check:no-duplicates`,
    `check:workflows`, `check:portability` pass; tests 1,771 passed, 1 skipped; acceptance
    unchanged (AC2 and AC8 owner gaps, AC5 not run without a browser). Worked All's
    `format:check` lists 176 files that were already unformatted at HEAD; every file 018 touched
    is formatted.
  - **Differences:** none needed the owner. The guards refuse only another product's data, and the
    War Machines CI secret was approved in the analysis (I1).
  - **SC-007:** no push, tag, merge or deploy; `git tag --contains HEAD` is empty in the kit and
    War Machines.
