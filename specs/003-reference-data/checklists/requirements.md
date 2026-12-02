# Specification Quality Checklist: Reference Data

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-01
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

- Validation iteration 1 (2026-12-01): all items pass except one clarification marker (FR-019,
  whether membership lists are public).
- References to radio-kit's updater (001 FR-027), the rules engine (002) and
  `docs/FREE_TIER_BUDGET.md` name dependencies and the project's budget document, not
  implementation choices; where the daily check runs is left to the plan (Assumptions).
- "Spreadsheet" is used for the membership source in user-facing text; the assumption that it is
  reachable as a CSV link records the expected form without fixing an implementation.
- Lessons from the Scrabble 2026 replay are built in: invalid callsigns (MOIEP) are rejected and
  reported (US2 AS2, FR-012); designators resolve to base callsigns (US2 AS3).
- Validation iteration 2 (2026-12-01): FR-019 resolved by the product owner (option B: lists visible
  to signed-in entrants and the organiser only). All items pass.

## Implementation evidence (T080, 2026-12-01)

Every scenario in [quickstart.md](../quickstart.md) was run against a fresh local database and the
test suites:

- US1: older then newer synthetic file accepted with a change summary; R9XAC explained in both
  versions ("Changed between these versions"); a re-imported older file refused, exit 1, version in
  force unchanged. `-t country`: 34 tests pass (stages, faults, two-version cases, filters).
- US2: sheet sync stored callsigns only, rejected MOIEP with its row, stored G4AJA/M0PBZ as G4AJA;
  an organiser addition dated 3 March made M7NEW a member on 4 March but not on 2 March, with the
  reason shown. `-t members`: 27 tests pass.
- US3: Andover's list imported with its group. `-t invited`: 11 tests pass.
- US4: 13 presets and 4 shipped lists validate; golden presets score with the full lists.
- US5: `-t reproducible` passes (byte-identical rebuild after updates and close).
- US6: `status` shows the country file, lists and shipped lists; `-t privacy` passes; budgets in
  docs/FREE_TIER_BUDGET.md.

Partial by design (traceability): FR-004, FR-018, FR-031, SC-001 (re-scoring by feature 005) and
FR-019 (HTTP access rules in features 004/006).
