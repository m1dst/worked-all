# Specification Quality Checklist: Season Watch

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

- **Validation iteration 1** (2026-12-03): every item passes, with no clarification markers.
- **Scope:** "season operations after launch". It was the remaining unblocked candidate from the
  013 and 014 choices, picked when the owner said "continue with 015". The other candidates were:
  - the 2025 comparison, which has no data;
  - War Machines on radio-kit, which needs approval for a read-only repository;
  - Parks & Peaks in full.
- **Names kept from the product:**
  - `admin status`, `WA_TEST_NOW`, `scrub` and "launch check" are existing commands and docs
    (008, 003, 013);
  - "Free plan" is the constitution's budget.

  They are cited, not designed here.
- **Defaults** (in Assumptions):
  - notices go to an issue in the club's repository (free, and the host notifies the owner);
  - the allowed gap is 1 hour, and 3 consecutive failures raise an action;
  - daily at 06:00 UTC, weekly on Mondays at 07:00 UTC;
  - the deploy token is reused; the read-only guard makes the watch read only (a narrower token was rejected, research R8).

## Implementation notes (2026-12-03)

- **T001 baseline:** `jobs.test.ts` and `status.test.ts` 16 passed; `check:workflows` ✓.
- **As built, differing from the plan:**
  - Worker tests live flat in `apps/worker/test/` (`watch-health.test.ts`, `migration-0008.test.ts`).
  - The weekly counts use `import_finishes` (one row per upload and contest) rather than parsing
    `imports.affected_games_json` (research R10).
  - Every backup records `backup.taken`, local ones too, so the tests and the rehearsal see it (R5).
  - `jobs-stopped` with no heartbeat at all is reported for a remote installation only: a local
    development database has no cron.
  - The watch's logic is `scripts/watch/run.ts`, with `scripts/watch/remote.ts` opening the live
    database; `scripts/watch.ts` is the Node entry. `--local` also takes `--config` and
    `--persist-to`, for the season rehearsal.
  - Notice times are words, not ISO: the scan would read `…00Z` as a callsign. The site's version
    isn't shown (the watch reads the database, not the site).
  - `deploy-steps.ts` exports `resolveTarget`, so `watch --ci` takes the installation exactly as
    `deploy --ci` does.
  - LAUNCH.md gains step 12 ("Switch on the season watch"); later steps move up by one.
- **Results:** watch 42 tests (notice, render, GitHub client, end to end, `--ci` on the fake
  account); status 13; summary 3; health 5; migration 2; workflow rules 35; launch check 41;
  setup 16. The season rehearsal passed with the watch at the opening, after closing and after the
  backup. `npm test`: 219 files, 1,686 passed, 1 skipped.
- **Left to the owner:** LAUNCH.md step 12 (the first runs on GitHub, and confirming that the
  keepalive keeps the schedule active, research R7); the PR's rollback note for migration 0008.
