# Specification Quality Checklist: DXCC reference corpus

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
- **Scope:** 001 T045–T047 (FR-025, FR-026, SC-003, SC-004). The owner picked it after being told
  AC5 is already met. The optional parity tool against the club's old program is out of scope
  (D11).
- **Names kept from the product:** AD1C, `cty.dat`, DXCC, CQ/ITU zones, WPX, the Workers runtime,
  `data/private/` and ADR-0005 are existing names, standards or decisions, cited and not designed
  here.
- **Survey (2026-12-04):** the real file is at `radio-kit/.cache/cty.dat` (version 20261130,
  107,562 bytes, git-ignored); the kit has no benchmark yet; Worked All's FREE_TIER_BUDGET records
  the table load at 3.3–4.75 ms in workerd against a ≤ 4 ms budget, and notes 001's 2 ms aim.
- **Defaults** (in Assumptions): the local file is current; no download; 500 corpus calls stand
  for an upload batch.
- **Analysis (2026-12-04)**: 5 findings, all applied.
  - **I1 (high):** research R3 wrongly expected `RAEM` to resolve; the kit's callsign rules reject
    calls without a digit (checked), so the special case records `unknown:invalid-callsign` and the
    summary lists it as a known limitation. No kit change.
  - **A1:** SC-001's 2,000 and 100% cover the calls that are run; skipped kinds are reported.
  - **I2:** the benchmark gives raw calls, so its timing includes normalisation (001 SC-004).
  - **R1:** the load budget is asserted on medians, rerun once on a miss; the benchmark is opt-in.
  - **U1:** T005 notes that Worked All's tests see an uncommitted kit change through the folder
    link.
- **Implementation (2026-12-04)**: T001–T015 done.
  - **Baseline** (T001): kit clean at `57ed497` (415 tests); `.cache/cty.dat` present (107,562
    bytes, VER20261130); the only committed country files are synthetic fixtures (kit
    `fixtures/cty/`, Worked All's test fixtures).
  - **Corpus** (T002–T004): `src/dxcc/corpus.ts` and `corpus-special-cases.ts` (a TypeScript module
    rather than JSON, so products need no JSON-module setting to compile the kit). Real file:
    4,819 alias, 2,782 exact, 14 special calls; agreement 7,615/7,615; skipped: 0 covered by longer
    aliases, 1 not a callsign (the file's `=VERSION` marker), 0 not applicable.
  - **Fixes** (T005): none needed.
  - **Command and summary** (T006–T008): `npm run corpus` (exit 0, writes nothing);
    `docs/corpus/cty-VER20261130.md` (counts only).
  - **Speed** (T009–T011): workerd's clock is coarse, so blocks of repeats are timed. Load was
    4.4 ms (over Worked All's 4 ms budget); 500 lookups 0.29 ms. Owner decisions (2026-12-04):
    adopt the read-only view over the parsed table (load now 1.9–2.4 ms; the corpus agrees
    through it; `CountryTable`'s maps are `ReadonlyMap`), and settle 001's 2 ms load target at
    3 ms. Worked All's own benchmark: 2.30 ms; FREE_TIER_BUDGET updated.
  - **Kit commits** (local): `c889341`, `f1d73c3`, `e7ed273`, `f8b9f1a`, `0fa695a`. Kit tests 429.
  - **Gates** (T014): kit lint, format, typecheck, tests, `release:check -- --skip-tests` ✓; Worked
    All typecheck, lint, build, tests (1,772 passed, 1 skipped; golden and real-data included, so no
    published result changed), `check:kit-link`, `check:kit-pin`, `check:no-duplicates` pass;
    acceptance unchanged (AC2, AC8 gaps; AC5 met with a browser, not run without one).
  - **Final check** (T015): every task `[X]`; no disagreement open; owner decisions recorded; no
    real `cty.dat` tracked in either repository; nothing pushed.
