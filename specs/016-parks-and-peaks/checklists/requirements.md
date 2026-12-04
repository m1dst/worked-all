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
- **Baseline (T001, 2026-12-04)**: engine golden, scheme-library and property tests 8 files, 91
  tests passing; `admin-node` scheme-library 10 passing; radio-kit 365 passing; radio-kit tree clean.
- **Implementation (2026-12-04)**: all 33 tasks done.
  - **Results:** `npm run typecheck`, `lint`, `build`, `check:migrations`, `check:portability` and
    `check:kit-link` pass. `npm test`: 225 files, 1,764 tests passing, 1 skipped. Two earlier full
    runs each had one intermittent failure in an unrelated test (`scoring-jobs`, then
    `public/bingo-pages`), each passing alone and in its project. e2e: 73 passed, 3 skipped.
    `npm run acceptance -- --no-browser`: as before, AC2 and AC8 owner gaps, AC5 not run, nothing
    new. radio-kit: 369 tests, typecheck clean, one local commit (8e5e1aa), not pushed or tagged.
  - **Budget (T031):** `apps/worker/bench/parks-peaks.bench-test.ts`: batch cold 4 ms and 20
    queries, warm 3 ms and 17, finish 1–2 ms and 20 (docs/FREE_TIER_BUDGET.md).
  - **Quickstart §2 (SC-001):** `contest new` and `contest check` took 12 s together. On this
    computer the local `contest preview` stopped because the local database's country file
    (2027-01-15) isn't in force at today's date. The same preview runs in
    `scripts/admin/preview.test.ts` (016 block): G0TST 15, M0KYB 11, G4AND 6.
  - **Decisions made while building:**
    - **Validation codes:** a wrong-length `firstOf`, or `firstOf` with `map`, is refused by the
      structural check (`OUT_OF_RANGE`, `UNKNOWN_PROPERTY`), not `INVALID_VALUE`; contracts/engine.md
      updated.
    - **Explanation wording:** it follows the engine's existing "Counts: …" form ("Counts: GB-0001
      (park), 1 point."); contracts/engine.md updated.
    - **Repeat uploads (T023, widened):** every optional column, not only the own references, is
      filled when empty and never overwritten, and a contact sent again is scored with what is
      stored. Without this, a contact first stored before the upload fix (R12) and sent again with
      `POTA_REF` would earn a credit a rebuild then drops. The stored values come from the batch's
      existing count query, so no query is added (the bench caught a first version at 21).
    - **Where activations show (T026, FR-008):** in the leaderboard row's bonus list ("includes
      Places activated: 2 +10"), where every bonus is shown; the entrant page shows no bonus of
      any kind. Pinned by `apps/web/src/pages/leaderboard.test.tsx`.
    - **Other callers:** the playground, the upload preview's "score after" and the `contest score`
      CLI used `evaluateQso` alone, so they missed bonus credits; they now merge `bonusCredits`.
    - **Test placement:** the explanation and rules-text tests for `firstOf` and `eachValue` are in
      `first-of.test.ts` and `each-value.test.ts`, beside the rest of each primitive's tests.
    - **The worked example** for a `firstOf` entity draws its samples from the member fields
      (GB-0001, then GFF-0100).
- **Defaults** (in Assumptions): the order is park, WWFF, summit; 5 points per place activated; one
  counting contact makes an activation; a two-fer counts its first reference; the worked station's
  country decides "UK", as 012 R3.
