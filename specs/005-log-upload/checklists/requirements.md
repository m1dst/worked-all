# Specification Quality Checklist: Log Upload and Multi-Contest Scoring

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-02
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

- Validation iteration 1 (2026-12-02): all items pass with no clarification markers. The decisions
  taken as defaults are listed in Assumptions:
  - "could count" means inside an open contest's period, bands and modes;
  - replace applies to the contests the entrant picks;
  - uploads stop for the day before D1's write allowance runs out.

  `/speckit-clarify` can revisit any of them.
- Several things are named because they are dependencies, the constitution's mandated shared code or
  the project's budget document, not implementation choices: ADIF, radio-kit, the import protocol,
  War Machines ADR-0018 and `docs/FREE_TIER_BUDGET.md`.
- Scope boundaries:
  - Feature 006 owns leaderboards, progress grids and maps.
  - Feature 007 owns adjudication, late logs, retention and finalisation.
  - Feature 008 owns the full organiser CLI. The rebuild command here is a hook for it.

## Quickstart evidence (005 T055, 2026-12-02)

Run against fresh local databases (the e2e server recreates its state each run; the Worker tests
reset theirs per test). Logs and country files are synthetic.

| Scenario | Evidence | Result |
|---|---|---|
| 1. Upload and preview | `tests/e2e/upload.spec.ts` (preview, then a confirmed result equal to it), `apps/worker/test/imports-005.test.ts` (preview = server, SC-003) | pass, desktop and phone |
| 2. Idempotence and resume | `upload.spec.ts` ("No new contacts"; offline mid-upload, then "Try again"), `apps/web/src/pages/upload.test.tsx` (only missing batches sent) | pass |
| 3. Automatic entry and declarations | `apps/worker/test/entry-hooks-005.test.ts`, `upload.test.tsx` (choice asked first) | pass |
| 4. Replace | `tests/e2e/replace.spec.ts` ("20 contacts from your earlier uploads will be removed…", then the score updates), `apps/worker/test/replace.test.ts` | pass |
| 5. Custom values and hand entry | `tests/e2e/custom-values.spec.ts` (counties filled in the preview; `/contacts/new`) | pass |
| 6. Re-scoring | CLI against the e2e database after a full e2e run: `npm run refdata -- country import` (synthetic file, Germany moved to Asia) → `npm run scoring -- requests` (3 pending) → `scoring step --max 100` ("Ran 9 step(s); nothing left to do.") → changelog "Country file updated to 2027-03-01 … 6 entrants' totals changed." → `scoring rebuild wae-2027` "identical (8 entrants)" | pass |
| 7. Explanations | `tests/e2e/keyboard.spec.ts` (to "Your contacts"), `apps/worker/test/my-contacts.test.ts`, `apps/web/src/pages/my-contacts.test.tsx` | pass |
| Rebuild in Node = Worker | `npm run scoring -- rebuild --all` against the e2e database (stored by workerd, rebuilt in Node): "wae-2027: identical (8 entrants)" | pass |

Success criteria restated after measurement (owner's decision, 2026-12-02): SC-005 (140,000
re-checks a day guaranteed) and SC-007 (≈ 24,000 new contacts a day within the Free plan). Figures
in `docs/FREE_TIER_BUDGET.md`.

Open item for the organiser: confirm country-files.com's terms allow serving the compiled table
to entrants' browsers (`docs/scoring.md`, "The country file"); the site refused automated reads.
