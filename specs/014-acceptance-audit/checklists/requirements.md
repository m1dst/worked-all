# Specification Quality Checklist: Product Acceptance Audit

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-03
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

- Validation iteration 1 (2026-12-03): every item passes, with no clarification markers.
- **Scope:** "§13 acceptance audit", the owner's choice on 2026-12-03.
- **Terms used:** "WCAG 2.2 AA", "Free plan", "throttled" and "golden" are the product's own
  acceptance vocabulary (WORKED_ALL_SPEC §13, constitution I and VIII), not implementation
  choices.
- **Defaults** (in Assumptions):
  - criterion 2 is an exception backed by 002's substitute evidence, needing the owner's explicit
    acceptance;
  - a mid-range phone is a 4× processor slowdown at phone width;
  - "within the Free plan" means the 10 ms CPU limit per request, checked at ≤ 8 ms median;
  - the manual accessibility pass uses NVDA (or similar) and is recorded by date.

## Implementation notes (2026-12-03)

- **T001 baseline:** golden presets 73 passed, property tests 2, setup 16.
- **T003, AC4:** the cited property test already randomises batch splits (1 to the batch size)
  and interleavings, and names "master acceptance 4". No change.
- **T016, the checks:**
  - AC1/AC6: inventory, 38 passed.
  - AC3: a hand-written Continents contest goes from check to open.
  - AC5: 20,000 contacts at 360 px, median 433 ms at 4× CPU, bound 4 × 303 = 1.2 s (Windows 11,
    Node 26).
  - AC7: both certificate kinds print on one page.
  - AC8: 112 view checks passed.
  - AC9: no tracked file changed.
- **What the audit found:** no gap in the product. These gaps were in the checks themselves, and
  are now closed:
  - **Undecided contrast.** axe leaves contrast "incomplete" when it can't decide, and the earlier
    check ignored that. Now undecided contrast fails unless measured (4.5:1, or 3:1 for large
    text). Only `aria-hidden` decorative symbols are exempt. Two self-checks show a contrast
    failure is caught. This also tightens `tests/e2e/a11y.spec.ts`, through the shared helpers.
  - **AC5's throttle.** CDP's throttle may not reach the preview's Web Worker (1× 0.3 s, 4× 1 s,
    20× only 1.8 s). The check also asserts a conservative bound, and confirms that the preview
    covered all 20,000 contacts.
  - **The command.** Playwright's `--project` swallowed the spec path (now `--project=`), and
    Playwright emptied the command's log folder (now its own output folder).
- **Observation:** the twelve historical fixtures have no README with the hand working (002 didn't
  require one). It is recorded in the register as an observation, not a gap.
- **T020, `npm run acceptance`:** 240 s. 7 criteria met; AC2 (the exception awaits the owner) and
  AC8 (the manual pass) are gaps by design. A route added to App.tsx and missing from the view list
  made AC8 a gap with exit 1; the route was removed afterwards.
- **Left to the owner:**
  - accept AC2's exception (`acceptedBy`, `acceptedOn` in `docs/acceptance/records.json`);
  - record the AC8 manual pass with NVDA and the keyboard (the checklist is in
    `docs/ACCEPTANCE.md`).
