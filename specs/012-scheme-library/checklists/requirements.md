# Specification Quality Checklist: Scheme Library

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

- Validation iteration 1 (2026-12-03): one clarification (FR-005, Parks & Peaks) was open.
- Iteration 2 (2026-12-03): the owner chose "Two presets, no engine": Worked All Parks (POTA) and
  Worked All Summits (SOTA), with no activation bonus and no WWFF. Every item passes.
- **Terms used:** "ADIF field names", "named pattern", "rules document" and "Free plan" are the
  domain's own vocabulary, from WORKED_ALL_SPEC §5 and the constitution, not implementation
  choices.

## Implementation evidence

- **T001 (baseline, 2026-12-03):** before any change, the preset goldens and runtime parity passed
  (69 tests).
- **T002–T004:**
  - `suffixLetter` passes 22 callsign forms (SC-005), with radio-kit's base call doing the
    portable and foreign handling;
  - ADR-0019 records it; ADR-0004 lists no fields, so it needed no link;
  - engine 0.7.0, and every earlier golden is unchanged.
  - Calls ending in a digit (GB1900) are refused by radio-kit at upload, so the "no letter" case
    is tested with a contact built directly.
- **T005–T014 (presets):**
  - all nine validate with no warnings;
  - each fixture scored to its hand-written `expected.json` at the first run, in Node, workerd
    and jsdom;
  - the Kilometre Club's distances were computed by a separate script, not by the engine.
- **Rules text, read:** reading the pages led to rules-text improvements that change only the new
  presets' pages, not any earlier golden:
  - long value lists read "all 40, from 1 to 40";
  - a zone contest names zones in its worked example and in the country-file sentence;
  - the POTA, SOTA, WWFF and satellite fields each get a sentence naming the ADIF field;
  - named callsign patterns supply example calls, so the special-event example shows GB2RS and
    GB60ATG;
  - the Kilometre Club's award note is corrected: the award goes to the ten highest scorers past
    40,075 km.
- **Missing data (U1):** every preset that drops contacts for missing data explains it by naming
  the missing field. Fields, Satellites, Parks and Summits needed a generic change for this: a
  missing entity value that the country file doesn't give is now explained as "This contact has no
  value for …" (`scheme-library.test.ts`). The spec's edge case stands as written.
- **T015–T016:** the playground lists all 24 presets, the nine new ones by title and year 2028.
  `contest new --from` each new preset gives a 2029 document with no warnings (SC-004).
- **T017:** `docs/scheme-library.md` covers all nine presets, and WORKED_ALL_SPEC §6 points to each
  (SC-007, tested).
- **T018:** the Kilometre Club bench measured 4 ms and 20 queries for a cold batch, and 3 ms and 17
  queries for a warm one (SC-006).
- **T020 (quickstart):**
  - **SC-003:** timed with a temporary Playwright script against the local e2e server on this
    computer. From opening `/playground`, choosing "Worked All Zones 2028" and adding the sample
    logs, to the standings showing: 1.05 s at desktop width and 1.00 s at phone width, against a
    target of under a minute.
  - Alphabet Soup's `contest new` and `contest check` path is covered by `contest-new.test.ts`.
  - The guide is checked by `scheme-library.node.test.ts`.

