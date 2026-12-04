# Specification Quality Checklist: War Machines on radio-kit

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
- **Scope:** the War Machines half of 001 (radio-kit foundations). The owner picked it on
  2026-12-04, approving changes to the War Machines repository, which was read-only until then.
  001's War Machines tasks (T017, T026–T028, T054, T071, T074–T082) are this feature's work. T090
  (production adoption) and every push, tag, merge and deploy stay with the owner.
- **Names kept from the product:** ADIF, Cloudflare, Spec Kit, `ci:local`, ADR-0018 and the stage
  order are existing names or decisions, cited and not designed here.
- **Survey (2026-12-04)**: a read-only comparison of War Machines (`048f1ea`) with the kit
  (`8e5e1aa`) found five differences: callsigns, "RR73", the backup layout, the upload wire names
  and two error hints. They are listed in Edge Cases. FR-003a (War Machines' API unchanged) was
  added, and FR-006 now cites where the two accepted differences are recorded.
- **Analysis (2026-12-04)**: 6 findings, all applied.
  - **I1:** stages revert latest first, in FR-011, SC-005 and US4.
  - **I2:** the stage contents match the plan: random is in stage 1, the web plumbing in stage 2.
  - **I3:** T019 allows the D5 hint assertions.
  - **I4:** SC-002 covers tests that move with their code.
  - **C1:** T024 names the `setup` and `doctor` checks.
  - **A1:** T002 states how War Machines' Spec Kit steps are covered.

  The spec also no longer calls War Machines live (it isn't in production yet).
- **Defaults** (in Assumptions):
  - every kit difference is put to the owner. Accepted (2026-12-04):
    - the two recorded club decisions (special-event callsigns, "RR73");
    - the kit's backup layout (old backups unsupported; War Machines isn't in production yet);
    - the kit's import protocol (FR-003a);
    - the kit's generic hint wording.

    A difference found later keeps War Machines' behaviour until the owner decides;
  - checks run on this computer until the kit is released;
  - War Machines' own spec for this change is `011-adopt-radio-kit`, in its own repository.
