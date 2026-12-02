# Specification Quality Checklist: Organiser Operations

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

- Validation iteration 1 (2026-12-02): all items pass with no clarification markers. Decisions taken
  as defaults (listed in Assumptions), each open to `/speckit-clarify`:
  - `admin` delegates to the existing commands, which keep working;
  - backups are taken by the organiser on their computer (no scheduled backups: the Free plan has
    no storage for them); point-in-time recovery is the second path;
  - encryption is optional but recommended; manifests hold no personal data;
  - amendments re-score through 005's re-score requests and are refused when they contradict the
    contest's status or move a frozen uploads-close time;
  - radio-kit gains backup and restore locally (not pushed); War Machines is unchanged.
- A few platform terms appear because they are constitution-mandated constraints (the Free plan's
  limits; "no new services"), not implementation choices.
- Scope boundaries: setup, deploy and CI are feature 009; a rules playground in the browser is 010.

## Implementation evidence (2026-12-02, T031)

Quickstart run on a fresh local database with synthetic data only: 200 entrants and 100,000
contacts generated in a scratch folder; every backup written outside the repository.

- **Front door (US1):** `npm run admin` lists 17 groups; `admin help results` lists its commands;
  `admin status` reports contests, re-scoring, today's writes, the country file, members sync,
  requests and backups, with "Action:" lines.
- **Next year (US2, SC-002):** `contest new` (WAE 2027 → 2028), `check`, `rules`, a stored
  preview, `draft` and `publish --yes` took **17 s** in all (target: under 10 minutes).
- **Preview (US3):** a stored preview of 200 entrants and 100,000 contacts took **7 s** and wrote
  nothing. SC-003 (equal to the live boards, adjustments included) is checked by
  `scripts/admin/preview.test.ts`.
- **Amendment (US4, SC-004):** dropping 2m from an open contest showed the change, the rules-text
  lines and the projected standings. With `--now`, 200 entries were re-scored in **31 s**;
  `scoring rebuild` then reported "identical (200 entrants)". The rules page shows it under
  "Changes".
- **Backup (US5, SC-007):** 100,418 rows in 48 tables took **5 s** (target: under 2 minutes) and
  produced a 56 MB SQL file and its manifest.
- **Restore (US5, SC-005, SC-006):** into a fresh database in **194 s**, with every count and
  migration verified. A restore onto the populated database was refused. The encryption, wrong
  passphrase, tamper, newer-site and failure-recovery cases are covered by the radio-kit and
  `backup.node.test.ts` tests.
- **e2e:** `tests/e2e/amend.spec.ts` (rules page and changelog) and `tests/e2e/restore.spec.ts`
  (a second local site on the restored database serves identical boards and results) pass.
- **Finding fixed during the run:** test pre-restore backups had been written to the repository's
  `data/private/backups/` (git-ignored). The folder is now part of the context, and the tests use
  a temporary one. The three synthetic files were removed.
