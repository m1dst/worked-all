# Implementation Plan: Product Acceptance Audit

**Branch**: `014-acceptance-audit` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-acceptance-audit/spec.md`

## Summary

This feature proves WORKED_ALL_SPEC §13's nine acceptance criteria against the product as it will
launch. It has three parts:

- **A register:** `docs/ACCEPTANCE.md` for people, `scripts/acceptance/criteria.ts` for the
  command, and `docs/acceptance/records.json` for manual checks and owner-accepted exceptions.
- **A command:** `npm run acceptance` runs every automated check and prints the status table.
- **New checks where the existing evidence falls short** (research R1):
  - AC3: a hand-written contest taken end to end;
  - AC5: a 20,000-contact preview on a throttled phone profile;
  - AC7: participation certificates on one page;
  - AC8: axe over every view, with a view list the check keeps complete;
  - AC9: no tracked file changed by setup, deploy and doctor;
  - AC2: a private-data runner, plus the recorded exception.

Gaps the checks find are fixed with regression tests in their owning areas.

## Technical Context

**Language/Version**: TypeScript 5.x, Node 22.12+

**Primary Dependencies**:
- existing: Vitest, Playwright with `@axe-core/playwright`, fast-check, the 009 fake account, the
  008 admin commands;
- new: none.

**Storage**:
- none new. Records are JSON in `docs/acceptance/`.
- Run outputs go to `test-results/acceptance/` (git-ignored).
- AC2's comparison goes to `data/private/` only.

**Testing**: Vitest (`rules-engine`, `worker`, `admin-node`, `web`); Playwright with its own config
(`playwright.acceptance.config.ts`, port 8792)

**Target Platform**: The maintainer's computer, which runs `npm run acceptance` before launch and
after big changes. CI runs the new Vitest checks through `npm test`: `vitest.config.ts` gains
`scripts/acceptance/` in `admin-node` and `worker`, and `tests/acceptance/*.test.ts` in `web`. CI
doesn't run the browser timing checks, because shared runners are too uneven to time a phone
profile.

**Project Type**: Verification tooling and documentation, with fixes in the web, worker and engine
code as the audit finds gaps

**Performance Goals**:
- `npm run acceptance` in under 30 minutes (SC-003);
- AC5's preview median under 10 s.

**Constraints**:
- synthetic data only in the repository;
- no real account, push or deploy (013 FR-010);
- Free plan unchanged.

**Scale/Scope**:
- 9 criteria;
- about 20 views × 2 widths × 2 themes;
- 24 presets.

## Constitution Check

| Principle | Assessment |
|---|---|
| I. Free-Tier First | Pass. AC5 cites the batch CPU budget. Nothing new runs in production. |
| II. Portable | Pass. AC9 proves setup changes no tracked file. Checks use synthetic and fake-account data. |
| III. Contests Are Data | Pass, and AC3 proves it: a new contest goes from a JSON file to open with no code change. |
| IV. Deterministic scoring | Pass. AC4 is the property tests; AC2's runner scores with the engine. |
| V. Reproducible | Pass. The register cites repeatable commands and dates. |
| VI. One copy | Pass. Existing tests are cited, not duplicated. The a11y helpers are shared. |
| VII. Privacy | Pass. AC2's data and output stay in `data/private/`, and the register holds no personal data. |
| VIII. Test-first | Pass. Every gap gets a failing regression test before its fix. |
| IX. Accessible | Strengthened. AC8 covers every view in both themes, plus a manual pass. |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/014-acceptance-audit/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/cli.md
└── tasks.md
```

### Source Code

```text
docs/
├── ACCEPTANCE.md                         # the register (nine sections) and the manual-pass checklist
└── acceptance/records.json               # manual checks and exceptions (owner acceptance)
scripts/
├── acceptance.ts                         # npm run acceptance
└── acceptance/
    ├── criteria.ts                       # the nine criteria: checks and cited evidence
    ├── status.ts                         # results + records → statuses, table, JSON
    ├── status.node.test.ts               # status rules (met / exception / gap / unavailable / stale)
    ├── register.node.test.ts             # ACCEPTANCE.md ↔ criteria.ts ↔ records.json; cited files exist
    ├── historical.node.test.ts           # AC1: the twelve historical presets and their fixtures; AC6: every preset has rules text
    ├── new-contest.test.ts               # AC3 (worker project): hand-written contest to open, tree unchanged
    ├── fresh-install.node.test.ts        # AC9: tracked files unchanged by setup, deploy and doctor
    └── wae-2025.ts                       # AC2: private-data runner ("not available here")
tests/acceptance/
├── views.ts                              # every view, and how to reach it
├── views.test.ts                         # (web project) every App.tsx route has a view
├── a11y-all.spec.ts                      # AC8: axe at 1280/360 px × light/dark, every view
├── phone-upload.spec.ts                  # AC5: 20,000 contacts, 4× CPU, 360 px, median of 3
└── certificates.spec.ts                  # AC7: every certificate kind on one A4 page
tests/e2e/a11y-helpers.ts                 # axe and target-size helpers, shared with a11y.spec.ts
playwright.acceptance.config.ts
package.json                              # "acceptance"
docs/TRACEABILITY.md                      # 014 section
```

**Structure Decision**: the acceptance tooling lives in `scripts/acceptance/` and
`tests/acceptance/`, beside 013's launch check and rehearsal, with its own Playwright config so
its state never mixes with the e2e suite. Fixes land in their owning areas.

## Complexity Tracking

None.
