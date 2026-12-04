---
description: "Task list for 019 automate the AC8 manual checklist"
---

# Tasks: Automate the AC8 manual checklist

**Input**: Design documents from `specs/019-a11y-checklist-automation/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/checks.md](contracts/checks.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). Every check is written with its self-check (a planted
failure it must catch) first.

**Never**: change the CSP or anything players see beyond accessibility without the owner; use
real data; push or deploy. A fix that changes wording or layout is listed in `findings.md` and put
to the owner first.

**Windows**: run Playwright and Vitest from PowerShell with the upper-case `L:` path.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 If Playwright's Chromium isn't installed, run `npx playwright install chromium` (local only; no project change). Baseline, recorded in `specs/019-a11y-checklist-automation/checklists/requirements.md` (Notes): `git status --short` clean; `npx playwright test --config playwright.acceptance.config.ts tests/acceptance/a11y-all.spec.ts` (expect 112 view checks passing, both projects); `npm run acceptance -- --no-browser` (AC2, AC8 gaps only).

---

## Phase 2: Foundational

- [X] T002 Move 014's `setUp` and `registerCopy` from `tests/acceptance/a11y-all.spec.ts` to `tests/acceptance/sweep-setup.ts` (exported, unchanged), and import them in `a11y-all.spec.ts`. Re-run `a11y-all.spec.ts`: still 112 passing.
- [X] T003 Create `tests/e2e/a11y-checklist.ts` with the `CheckResult` type (`{ examined: number; failures: string[] }`), a `label(project, theme, view, path)` helper and the axe-by-rule-id runner returning `passes` node counts (research R2). Create `tests/acceptance/a11y-checklist.spec.ts` with the sweep skeleton: serial mode, `setUp` from `sweep-setup.ts`, a loop over `VIEWS` per theme, failures collected, totals printed per project (views, elements examined per check), and `expect(failures).toEqual([])`.

**Checkpoint**: the skeleton runs over 28 views at both widths with no checks yet.

---

## Phase 3: User Story 1 - Keyboard (P1)

**Goal**: FR-001–FR-003. **Independent test**: quickstart §1, the keyboard checks and their self-checks.

- [X] T004 [US1] Self-checks first in `a11y-checklist.spec.ts` (desktop only): on `/help`, remove the skip link's target → `skipLink` fails; set `outline: none; box-shadow: none` on `:focus` targets through the DOM → `tabWalk` fails naming the element; add a `position: fixed` box over a focused field → `notObscured` fails.
- [X] T005 [US1] Implement `skipLink` and `tabWalk` (with the `notObscured` test inside the walk) in `tests/e2e/a11y-checklist.ts` per research R3: first Tab, Enter to the `main h1`; walk N + 5 Tabs; visible focus by computed-style difference and ≥ 3:1 indicator contrast where measurable; order with 8 px row tolerance and new regions at landmark changes; no trap; not obscured by fixed or sticky elements. Run in light and dark, both widths. Make T004 pass.

---

## Phase 4: User Story 2 - Structure and forms (P1)

**Goal**: FR-004–FR-007.

- [X] T006 [P] [US2] Self-checks first: on `/help`, add a second `h1` → `structure` fails; remove the footer → `structure` fails naming contentinfo; on `/register`, remove a field's label → `names` fails; on a planted error, strip its live region and `aria-describedby` → `formErrors` fails; open a planted non-modal `role="dialog"` → `dialogTrap` fails because focus leaves it.
- [X] T007 [US2] Implement `structure` (axe `page-has-heading-one`, `heading-order`, `landmark-one-main`, `landmark-no-duplicate-banner`, `landmark-no-duplicate-contentinfo`, `region`; plus exactly one `h1` and one each of banner, navigation, contentinfo, counted directly) and `names` (axe `label`, `button-name`, `select-name`, `link-name`, `aria-dialog-name`) in `tests/e2e/a11y-checklist.ts`; run once per width (desktop for `structure`). A view with forms where `names` examined 0 elements fails.
- [X] T008 [US2] Create `tests/acceptance/forms.ts` (data-model Form): register (a malformed callsign), sign in (a wrong synthetic key), recover (an unknown callsign or an empty field), upload (an empty or non-ADIF synthetic file), add a contact (a missing required field), enter a contest (a submit that the site refuses, or the required choice left empty). Implement `formErrors` per research R4 (live region, or `aria-invalid` with `aria-describedby`, or native `:invalid` after submit), desktop and phone.
- [X] T009 [US2] Implement `dialogTrap` per research R5: register a synthetic callsign so the access-key dialog opens; Tab and Shift+Tab 2 × M times stay inside; after confirming, focus is in `main`. If `KeyDialog` fails, fix it in `../radio-kit/src/web/` as a local kit commit with a kit test, and list it in findings.

---

## Phase 5: User Story 3 - Tables, live updates, certificates (P2)

**Goal**: FR-008–FR-010.

- [X] T010 [P] [US3] Self-checks first: on a leaderboard, remove a table's caption and its `th` cells → `tables` fails; on `/upload`, remove the status region before uploading → `liveRegions` fails; on a certificate, remove its accessible name → `certificateName` fails.
- [X] T011 [US3] Implement `tables` (axe `td-has-header`, `th-has-data-cells`, `td-headers-attr`; plus caption or accessible name on every data table, counted directly; the leaderboard view examining 0 tables fails) and `certificateName` (the certificate region named with the award's title) per research R2 and R7.
- [X] T012 [US3] Implement `liveRegions` per research R6 on `/upload` with a synthetic 300-contact log (`makeTestRecords`): each progress message and the preview/upload result lies in a polite live region that existed before the text changed; the active element doesn't move.

---

## Phase 6: User Story 4 - Reflow, spacing, resize (P2)

**Goal**: FR-011–FR-013.

- [X] T013 [P] [US4] Self-checks first: on `/help`, add a 500 px wide `div` outside any table → `reflow` fails; put text in a fixed-height `overflow: hidden` box → `textSpacing` and `resize200` fail.
- [X] T014 [US4] Implement `reflow` (viewport 320 × 640; scroll width ≤ 320; wider elements only `table`s inside an `overflow-x: auto|scroll` ancestor), `textSpacing` (a `bypassCSP` context; WCAG spacing values with `!important`; no clipped text in `overflow: hidden|clip` boxes) and `resize200` (desktop viewport 640 × 400 at `deviceScaleFactor: 2`; no clipping, no sideways scroll, every control visible at 100% still visible by role and name) per research R8, on all 28 views.

---

## Phase 7: Fix findings

- [X] T015 Run the full checklist sweep (both projects). For each failure, add a row to `specs/019-a11y-checklist-automation/findings.md` (view, element, rule, fix, commit) and fix it in `apps/web/src/**` (markup, ARIA, focus styles or CSS only), re-running the check as its test. A fix that changes wording, layout people see, or behaviour: list it as **open**, put it to the owner, and leave the check failing for that view until decided. A false failure in a check is fixed in the check, with a unit-level case in the self-checks.
- [X] T016 Re-run 014's `a11y-all.spec.ts`, the e2e suite (`npx playwright test`) and `npm test`: still green after the fixes.

---

## Phase 8: User Story 5 - Records and audit (P3)

**Goal**: FR-017, FR-018; SC-003, SC-005.

- [X] T017 [US5] In `scripts/acceptance/criteria.ts`, add `tests/acceptance/a11y-checklist.spec.ts` to AC8's `checks`, and `tests/acceptance/certificates.spec.ts` (desktop) too so AC8 carries its own evidence for one-page A4 printing (analysis C1); cite both; extend `scripts/acceptance/register.node.test.ts` (or the criteria test) to expect it. AC8 still reports a gap without a manual record (`status.node.test.ts` already shows it met with one).
- [X] T018 [US5] Rewrite docs/ACCEPTANCE.md's AC8 section: the evidence lists 014's sweep and each new check against the manual step or WCAG criterion it covers (contracts/checks.md), including `certificates.spec.ts` for printing, with the last result; the manual pass becomes the listening pass (research R11) and fits on one screen; the record format is unchanged.
- [X] T019 [US5] Add a 019 section to docs/TRACEABILITY.md (FR-001–FR-019, SC-001–SC-006 → tests).

---

## Phase 9: Polish

- [X] T020 Full gates: `npm run typecheck`, `lint`, `test`, `build`; `npx playwright test` (e2e); `npx playwright test --config playwright.acceptance.config.ts` (all acceptance specs); `npm run acceptance` (with a browser if available, else `--no-browser`): no new gap. Prettier on every file changed (only those clean at HEAD, and new files).
- [X] T021 Final check, recorded in the checklist Notes: every task `[X]`; findings all fixed or decided by the owner; elements examined per check; the sweep's run time per project; nothing pushed.

---

## Dependencies & Execution Order

- T001 → T002 → T003 before any check.
- US1 (T004–T005), US2 (T006–T009), US3 (T010–T012), US4 (T013–T014) follow T003; within each, the
  self-checks come first. Stories touch the same two files, so run them in order; T006, T010 and
  T013 (self-checks only) can be drafted in parallel.
- T015–T016 after all checks exist. US5 (T017–T019) after T016. Polish last.

## Implementation Strategy

1. **MVP**: Phases 1–3 (setup and the keyboard checks): the most-failed steps of the manual pass,
   automated on every view.
2. Then structure and forms, tables and live regions, layout criteria.
3. Fix findings, then wire the audit and shorten the manual pass.
