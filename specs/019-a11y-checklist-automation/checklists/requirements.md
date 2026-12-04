# Specification Quality Checklist: Automate the AC8 manual checklist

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
- **Scope:** the owner first chose "an accessibility pass". Told that 014 already automated AC8's
  axe, target-size and contrast checks (112 passing), they chose to automate the manual
  checklist instead. The other candidates stay open: large-log preview speed (AC5) and the DXCC
  reference corpus.
- **Names kept from the product:** AC8, docs/ACCEPTANCE.md, `tests/acceptance/views.ts`, WCAG
  criterion numbers, NVDA, TalkBack and VoiceOver are existing names or standards, cited and not
  designed here. "axe" is named because the existing evidence uses it.
- **Survey (2026-12-04):** 28 views; 014's sweep runs desktop and a 360 px phone in light and
  dark; `tests/e2e/keyboard.spec.ts` covers four keyboard journeys but not every view;
  `tests/e2e/a11y.spec.ts` checks sideways scrolling at 320 px for some views only; AC8's records
  have no manual entry.
- **Defaults** (in Assumptions): 014's views and widths; themes only for the keyboard walk; a
  measurable focus indicator; reading order from positions.
- **Analysis (2026-12-04)**: 5 findings, all applied.
  - **I1:** no sampling in the Tab walk (FR-002); a slow project gets a longer timeout instead.
  - **C1:** AC8's audit entry also runs `certificates.spec.ts` (one-page A4 print).
  - **A1:** the dialog returns focus to an element in the main content.
  - **A2:** themes matter for the whole keyboard walk.
  - **U1:** T001 installs Playwright's Chromium locally if it's missing.
- **Implementation (2026-12-04)**: T001–T021 done.
  - **Baseline** (T001): Chromium already installed; 014's `a11y-all.spec.ts` passed (112 view
    checks, both projects, 1.5 min); the audit showed AC2 and AC8 as gaps only.
  - **Setup** (T002): 014's setup moved to `tests/acceptance/sweep-setup.ts` with a prefix so two
    sweeps can share one server; 014's sweep is unchanged in behaviour.
  - **Checks** (T003–T014): `tests/e2e/a11y-checklist.ts`; sweep, forms, dialog, upload and six
    self-check tests in `tests/acceptance/a11y-checklist.spec.ts`; forms in
    `tests/acceptance/forms.ts`. Every self-check catches its planted failure.
  - **Findings** (T015): two in the site, fixed: heading order on the Leaderboards tab, and reflow
    in the rules playground at 320 px. Nine in the checks, fixed in the checks. One radio-kit change
    (the router following a replaced heading) was tried and reverted because the dialog test passes
    without it; the kit is unchanged. See `findings.md`.
  - **Last sweep:** 28 views at both widths, 0 failures. Elements examined: 1,764 tab stops (both
    themes), 56 skip links per project, 3,540 structure nodes, 880 named controls, 116 table
    nodes, 2 certificates, 3,492 elements at 320 px, 4,497 text elements with text spacing, 2,172
    at 200%. Run time: desktop 3.3 min, phone about 4 min; no sampling was needed.
  - **Audit and docs** (T017–T019): AC8 runs `a11y-all`, `a11y-checklist` and `certificates` specs;
    ACCEPTANCE.md's AC8 lists each check against the step it replaces, and the manual pass is now a
    listening pass on five views; TRACEABILITY has a 019 section.
  - **Gates** (T020): typecheck, lint, build pass; `npm test` 1,772 passed, 1 skipped; the e2e
    suite 73 passed, 3 skipped (9.7 min); every acceptance spec 19 passed, 9 skipped (one-project
    tests) in 9.2 min, the checklist with 0 failures at both widths; `npm run acceptance` with a
    browser: AC1, AC3–AC7 and AC9 met, AC2 and AC8 gaps as before. AC8's four automated checks
    pass; its gap is only the manual (listening) pass, which the owner records. Every changed file
    is formatted (the three reformatted ones were clean at HEAD).
  - **Final check** (T021): every task `[X]`; findings all fixed, none open; radio-kit and War
    Machines unchanged; nothing pushed or deployed.
