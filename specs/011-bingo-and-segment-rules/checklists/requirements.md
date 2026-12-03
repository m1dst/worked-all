# Specification Quality Checklist: Callsign Bingo and Per-Segment Rules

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

- Validation iteration 1 (2026-12-03): all items pass, with no clarification markers.
- **Scope:** both primitives in one feature, as the owner chose on 2026-12-03 (AskUserQuestion:
  "Both primitives").
- **Terms used:** "seed", "fingerprint (a cryptographic hash)" and the rules-document field names
  (`countOncePer`) are the domain's own vocabulary, already used in WORKED_ALL_SPEC §5 and §6 and in
  War Machines. They are not implementation choices.
- **Decisions taken as defaults** (in Assumptions), each open to `/speckit-clarify`:
  - diagonals count by default;
  - the seed is revealed when uploads close;
  - one card draws from one valid set (mixed kinds are out of scope);
  - a monthly contest's whole-contest board sums the months;
  - card sizes are 3×3, 4×4 and 5×5; the free square is centre-only on odd sizes;
  - cards are public, like progress.
- **Left to the plan:** whether the schema change is `@1` with optional fields or `@2`
  (constitution III, 002's schema ADR).
