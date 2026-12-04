# Specification Quality Checklist: Worked All Parks & Peaks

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
- **Scope:** "Parks & Peaks in full", the remaining unblocked candidate named in 015's notes,
  picked when the owner said "continue with 016". 012 chose "two presets, no engine"; this feature
  does the engine work 012 deferred. The other candidates stay blocked:
  - the 2025 comparison, which has no data;
  - War Machines on radio-kit, which needs approval for a read-only repository.
- **Names kept from the product:** ADIF field names (`MY_POTA_REF` and so on), `contest new`,
  the playground, `npm run acceptance`, ADR-0003 and the preset ids are existing names, cited and
  not designed here.
- **Analysis (2026-12-04)**: 10 findings, all applied.
  - **C1:** the browser upload has never sent optional log fields. Added FR-019, SC-007, research
    R12, and tasks T020–T021.
  - **H1, M1:** FR-013 now allows two reviewed rules-text changes, in `parks-2028` and
    `summits-2028`, and FR-011 updates their notes.
  - **M2:** activation is defined as "a contact that meets the contest's contact rules".
  - **M3, M4:** replace-upload and operator-credit cases added to the tests.
  - **M5:** ADR-0003 is refined by ADR-0022.
  - **L1:** hand-entered contacts carry no own reference.
  - **L2:** quickstart §2 is timed in the final gate.
  - **L3:** no change.

  The task list now has 33 tasks.
- **Defaults** (in Assumptions): the order is park, WWFF, summit; 5 points per place activated; one
  counting contact makes an activation; a two-fer counts its first reference; the worked station's
  country decides "UK", as 012 R3.
