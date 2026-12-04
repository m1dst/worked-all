# Implementation Plan: Automate the AC8 manual checklist

**Branch**: `019-a11y-checklist-automation` (records on Worked All's working branch, as for 016–018) | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/019-a11y-checklist-automation/spec.md`

## Summary

Automate every machine-checkable step of AC8's manual keyboard and screen-reader pass, plus the
three WCAG 2.2 AA layout criteria axe doesn't cover, as a second acceptance sweep over the same 28
views. Each check carries a planted-failure self-check and reports what it examined. Problems found
are fixed in the site, and listed. The manual pass shrinks to listening. AC8 stays a gap until the
owner records that pass.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22.12

**Primary Dependencies**: Playwright (Chromium) with `@axe-core/playwright`, both already used by 014's
sweep; the site is React + Vite (apps/web), served by the Worker in the acceptance config

**Storage**: none (synthetic data in the acceptance server's local D1, as 014)

**Testing**: Playwright acceptance config (projects `desktop-chromium`, `phone-chromium`), Vitest
for the audit's status logic

**Target Platform**: Chromium, desktop 1280 px and phone 360 px; plus 320 px (reflow) and
200% zoom (640 CSS px at scale 2)

**Project Type**: web application (tests and site fixes)

**Performance Goals**: the new sweep runs in under 10 minutes per project, like 014's

**Constraints**: CSP stays as it is (test-only `bypassCSP` context for the text-spacing check);
synthetic data; no push or deploy

**Scale/Scope**: 28 views × checks in contracts/checks.md; 6 forms; 1 dialog; the upload flow

## Constitution Check

| Principle | Check | Status |
|---|---|---|
| I Free-tier first | Test-only; no runtime change beyond markup and CSS fixes | ✅ |
| II Portable | Nothing installation-specific | ✅ |
| III–V Rules, scoring, results | Untouched | ✅ |
| VI One copy | Shared helpers beside 014's; a kit `KeyDialog` problem is fixed in the kit | ✅ |
| VII Security | CSP unchanged; `bypassCSP` only in one test context | ✅ |
| VIII Test-first | Each check written with its self-check first | ✅ |
| IX Accessible, responsive | The feature's purpose | ✅ |
| Workflow | Local commits; findings that change behaviour go to the owner | ✅ |

Re-check after design: unchanged.

## Project Structure

```text
specs/019-a11y-checklist-automation/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/checks.md
├── findings.md          (created during implementation)
└── checklists/requirements.md

tests/acceptance/
├── sweep-setup.ts       new: 014's setUp moved out of a11y-all.spec.ts (shared)
├── a11y-all.spec.ts     uses sweep-setup.ts (behaviour unchanged)
├── a11y-checklist.spec.ts  new: the checks, self-checks and totals
├── forms.ts             new: the six forms and how to provoke an error
└── views.ts             unchanged
tests/e2e/
└── a11y-checklist.ts    new: page-level check functions (R2–R8)
scripts/acceptance/criteria.ts   AC8 gains the new spec
docs/ACCEPTANCE.md               AC8 evidence and the shorter manual pass
apps/web/src/**                  fixes for findings (if any)
radio-kit/src/web/**             a KeyDialog fix, only if needed (local kit commit)
```

## Order

1. Move the setup (no behaviour change; 014's sweep still passes).
2. Checks in priority order, each with its self-check: keyboard (US1), structure and forms (US2),
   tables, live regions and certificate name (US3), reflow, spacing and resize (US4).
3. Run the sweep; fix findings (R10), recording each in findings.md.
4. Audit wiring and docs (US5); full gates.

## Risks

- **Run time**: Tab walks on long pages (leaderboards, the entrant grid). Bounded by N + 5 presses
  and never sampled (FR-002 visits every focusable element); if a project needs more than 10
  minutes, its timeout is raised and the run time is recorded (T021).
- **False failures** in the order check on multi-column layouts: rows use an 8 px tolerance and
  landmark changes start a new region; any remaining false hit is fixed in the check with a test,
  not by an allow-list of views.
- **Findings that change the look** (for example a sticky header covering focus on phones): the
  fix may need a scroll margin (invisible) rather than a layout change; anything visible goes to
  the owner.
