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
