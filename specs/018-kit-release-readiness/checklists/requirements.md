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
