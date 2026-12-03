# Specification Quality Checklist: Bootstrap and CI/CD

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

- Validation iteration 1 (2026-12-02): all items pass, with no clarification markers.
- Platform names appear (Cloudflare, GitHub, Wrangler, `npm run …`) because they are the product's
  constitution-mandated platform and the commands organisers type. They are the user interface
  here, not implementation choices.
- Decisions taken as defaults (in Assumptions), each open to `/speckit-clarify`:
  - While the kit is private, the owner's token serves the owner's repository, CI and SDARC; other
    clubs install once it is public or published (analysis C1, option A; FR-016a).
  - Setup offers next year's Worked All Europe as a draft.
  - Custom domains need DNS on the same account (D8).
  - Nothing touches the owner's GitHub or Cloudflare during development.
- Scope boundaries: the rules playground is feature 010. Making the kit public or tagging a release
  is the owner's decision, outside this feature.

## Implementation evidence (009 T033, T034; 2026-12-03)

Nothing touched a real Cloudflare account or GitHub repository (FR-020). One read-only
`wrangler whoami` reached the account this computer is signed in to, when `npm run setup -- --yes`
was tried without a club name: it stopped at step 3 with exit 2, before any write.

| Quickstart scenario | Evidence |
|---|---|
| 1 Fresh install, then a re-run (US1, SC-002) | `scripts/ops/setup.node.test.ts`: twelve steps in order; one database, migrations, settings, country file, WAE 2027 draft, salt once, deploy, smoke; the second run makes no create or put call, with the same rows, settings and secret names |
| 2 Deploy (US2, SC-003) | `scripts/ops/deploy.node.test.ts`: the bookmark before migrations; migration and smoke failures print the "Rollback:" lines; `--ci` without its variables exits 2 naming them; `--dry-run` makes no runner call. A real `npm run deploy -- --dry-run`: built, bundle 94.6 KB ≤ 150 KB, Worker and config valid, nothing published |
| 3 Doctor (US4) | `scripts/ops/doctor.node.test.ts`; a real `npm run doctor -- --local`: all ✓ (Node, radio-kit, Wrangler, git, the template, the local database, 685 tracked files clean) |
| 4 Seeded violations (US3, US5, SC-004) | `scripts/ops/workflows.node.test.ts` (16 seeded workflow violations), `scripts/ops/checks.node.test.ts`, radio-kit `src/ops/checks/*.test.ts` |
| 5 Guides (US6) | `scripts/ops/guides.node.test.ts`: every `npm run …` in INSTALL.md and CI.md is a real script with options from contracts/cli.md |
| This repository passes its own checks | `check:migrations`, `check:portability`, `check:kit-link`, `check:workflows` all ✓ |

**Full gate:**
- lint and typecheck clean;
- `npm test` 1033 passed (161 files);
- e2e 61 passed, 3 skipped;
- the build is within budget;
- `npm audit --audit-level=high` reports 0, after pinning `ws` to ^8.23.1 with an npm override (a high advisory in the dev tooling's miniflare);
- radio-kit: typecheck clean, 353 tests passed.

**SC-006 indication** (local, Windows, a loaded machine):
- lint 4 s, typecheck 4 s, `npm test` 97 s, build 5 s, checks 8 s;
- e2e 488 s, both browser projects.

CI runs validate and e2e side by side, so the critical path is about 8–9 minutes plus installs.

**Open, measured at the owner's first real runs:**
- SC-001: a club installs in under 15 minutes;
- SC-006: a CI pull-request run takes under 20 minutes.

**Benches** (008 T032, 007 T049): not closed. This machine wasn't idle (other sessions' node and
workerd processes), and the same four real-cty CPU benches ran 15–50% over, as on 2 December. 009
doesn't change the engine or reference data.

