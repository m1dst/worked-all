# Specification Quality Checklist: Go-Live Readiness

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
- **Scope:** "Go-live readiness", the owner's choice on 2026-12-03.
- **Outward actions:** every one (push, tag, creating the repository, real setup and deploy, real
  secrets, a real-account launch check) is an owner step needing approval (FR-010, 009 FR-020).
  Development stays local.
- **Terms used:** "workers.dev", "tag", "lockfile", "migrations" and "recovery bookmark" are the
  product's own operational vocabulary (009, 008, D5, D8), not implementation choices.
- **Defaults** (in Assumptions):
  - "recent" means a backup within 7 days (stricter than status's 30) and a country file within
    30 days;
  - the domain is optional (D8);
  - the repository is created private at first.

## Implementation notes (2026-12-03)

- **T001 baseline:** doctor 10 passed, status 6 passed, and check:kit-link ✓, before any change.
- **T018 rehearsal:** 12 of 12 steps pass in 85–93 s, or 95–105 s with the build (budget: 10
  minutes). With `REHEARSAL_BREAK=6`, the report names step 6 with its expected and actual
  results, and steps 7–12 as "not run".
- **The rehearsal found a real bug.** After a country-file update, the entrants the re-score
  didn't touch kept the old version stamp, so `scoring rebuild` reported differences. It is fixed
  in `completeRequests`, with regression tests (research R2).
- **T026 switch rehearsal.** In a throwaway worktree, against a bare stand-in of the kit tagged
  v0.1.0 there only:
  - `npm run kit:switch -- --tag v9.9.9` was refused, with nothing changed;
  - `--tag v0.1.0` switched in 5 s;
  - `npm test` gave 1,480 passed;
  - three worker tests timed out under the full parallel load and passed when run alone (9 of
    9);
  - one switch test assumed a folder link and was fixed.

  The worktree was removed afterwards. No tag was made in `../radio-kit`.
- **npm 12 refuses git dependencies by default** (`allow-git=none`). `kit:switch` adds
  `allow-git=root` to `.npmrc` (ADR-0020).
- **The gate:**
  - typecheck and lint are clean;
  - `npm test` has 203 files: 1,515 passed and 1 skipped before the guide-test fix, and the
    re-run files pass;
  - the build is 96.1 KB;
  - check:workflows, check:kit-link, check:migrations, check:portability (939 tracked files and
    the 24 new ones) and audit all pass;
  - the e2e suite has 73 passed and 3 skipped (unchanged);
  - the rehearsal passes.
- **The radio-kit gate:** typecheck is clean, and 365 tests pass after the `ops` timeout change.
  `release:check` passes every line except "working tree clean" until the 0.1.0 preparation is
  committed.
- **Formatting:** only new files and files that were clean at HEAD are formatted. Seven files I
  had reformatted by mistake were rebuilt as HEAD plus 013's edits.
