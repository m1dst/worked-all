---
description: "Task list for 014 Product Acceptance Audit"
---

# Tasks: Product Acceptance Audit

**Input**: Design documents from `specs/014-acceptance-audit/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/cli.md](contracts/cli.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). Each new check is written to fail first, against a
deliberately broken input where the product already passes. Each gap the audit finds gets a
failing regression test in its owning area before the fix.

**Never**:
- duplicate an existing test: cite it (FR-002);
- commit real logs, real cty.dat, or anything under `data/private/`;
- touch a real account, push, tag or deploy (013 FR-010);
- format files that weren't Prettier-clean at HEAD;
- set an exception's `acceptedBy`: only the owner does that.

**Story order**: Setup → Foundational (criteria, records, status rules) → US3 the checks under
their own conditions → US1 the register document → US2 the command → US4 gaps → Polish.
US3 comes before US1 and US2 because they report its results.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Confirm the cited evidence still passes before any change: `npx vitest run --project rules-engine packages/rules-engine/test/golden/presets.test.ts`, `npx vitest run --project worker apps/worker/test/scoring/property.test.ts apps/worker/test/results/rebuild-property.test.ts`, and `npx vitest run --project admin-node scripts/ops/setup.node.test.ts`. Record the results in `specs/014-acceptance-audit/checklists/requirements.md` (Notes).
- [ ] T002 In `vitest.config.ts`, add `scripts/acceptance/**/*.node.test.ts` to `admin-node`'s include, `scripts/acceptance/**/*.test.ts` to `worker`'s include (its `**/*.node.test.ts` exclude already applies), and `tests/acceptance/**/*.test.ts` to `web`'s include. Add `"acceptance": "tsx scripts/acceptance.ts"` to `package.json`. Create `playwright.acceptance.config.ts`, modelled on `playwright.rehearsal.config.ts`:
  - `testDir: 'tests/acceptance'`, matching `*.spec.ts`;
  - port 8792 (`WA_E2E_PORT ??= '8792'`);
  - projects `desktop-chromium` and `phone-chromium` (360 × 780, mobile, touch);
  - `workers: 1`, `timeout: 600_000`.

  `vitest.config.ts` was not Prettier-clean at HEAD, so edit its lines in place without
  reformatting.

---

## Phase 2: Foundational (criteria, records, status)

- [ ] T003 Confirm AC4's cited property tests randomise both upload order and batch splits (research R1): read `apps/worker/test/scoring/property.test.ts` and `apps/worker/test/results/rebuild-property.test.ts`. If either axis isn't randomised, add it there (in the owning test) and note it.
- [ ] T004 [P] Write `scripts/acceptance/status.node.test.ts` first. Given criteria, check results and records, `statusOf()` gives, per data-model:
  - `met` when every check passed and any manual method has a passing record;
  - `met-exception` when an exception is accepted and no check that ran failed (`unavailable` allowed);
  - `gap` for a failure, for `unavailable` without an accepted exception, for an exception not yet accepted, and for a manual method with no passing record;
  - `not-run` for excluded checks.

  It also checks:
  - the stale warning, when the manual record's date is before the last commit to `apps/web/src/` (an injected date);
  - `renderTable()` lines and `gaps` counts;
  - the exit code: 1 on any gap, 0 otherwise.
- [ ] T005 Implement `scripts/acceptance/status.ts`: `statusOf`, `renderTable`, `renderMarkdown` and the report type of data-model "Status report".
- [ ] T006 [P] Write `scripts/acceptance/criteria.ts`: the nine criteria (`id`, `claim` in §13's words, `method`, `cites`, `checks`), as research R1 lists them. Cite the existing files exactly, and the new checks from T008–T016 by path.
- [ ] T007 [P] Create `docs/acceptance/records.json` with `manual: []` and AC2's exception:
  - **reason:** no 2022–2025 contest data could be exported (D4; 002 T082);
  - **substitute:** `packages/rules-engine/test/real-data/scrabble-2026.test.ts` (002 T087; skipped without `data/private/scrabble-2026/`, which exists on the development computer, so the register records a real run), and `docs/TRACEABILITY.md`'s 002 SC-008 row;
  - **followUp:** "run `npx tsx scripts/acceptance/wae-2025.ts` if WAE 2025 logs and the published table are ever placed in `data/private/wae-2025/`";
  - `acceptedBy` and `acceptedOn` null.

  Write `scripts/acceptance/register.node.test.ts`. It checks:
  - there are nine criteria, AC1…AC9, in order;
  - every `cites` path and every `substitute` path exists;
  - `records.json` is well formed (data-model rules), with no callsign-like token anywhere in it;
  - `docs/ACCEPTANCE.md` has one `## ACn` section per criterion (failing until T019).

**Checkpoint**: the status rules are tested. Criteria and records exist.

---

## Phase 3: User Story 3 - Every criterion is proved under its own conditions (Priority: P1) 🎯 MVP

**Goal**: a check under the stated conditions for every criterion that lacked one (FR-003–FR-011).

**Independent Test**: each new check passes on the product, and fails on a deliberately broken
input.

- [ ] T008 [P] [US3] AC1 and AC6: `scripts/acceptance/historical.node.test.ts`.
  - **AC1:** the twelve historical preset ids (from WORKED_ALL_SPEC §5.9's table: wac-2015, ukei-2016, wam-2016, wapc-2017, ukei-2018, wap-2019, wap-2020, wae-2021, wam-2022, wapa-2023, was-2023, wae-2025; verified against §5.9 on 2026-12-03) each exist in `contests/presets/` and have a fixture with `expected.json` and a README containing the hand working.
  - **AC6:** every preset in `contests/presets/*.json` has `__fixtures__/<id>/rules.expected.md`.
  - The golden comparison itself is cited, not repeated.
- [ ] T009 [US3] AC3: `scripts/acceptance/new-contest.test.ts` (worker project, using 008's admin test harness in `scripts/admin/test-helpers.ts`). It:
  1. writes a hand-written contest `islands-2028` into a temporary folder only (country entity; a valid set from a hand list of countries present in the synthetic country file; one board; one award), not copied from a preset;
  2. runs `contest check` (no problems), `contest preview` against `apps/worker/test/fixtures/logs/m1dst-300.adi` (writes nothing), `contest draft`, `contest publish` and `results advance` at its start, giving `open`.

  "No code change" holds because the contest is only that JSON file, and the admin commands in
  workerd can't write the repository. The tracked-file proof belongs to AC9, which runs in
  Node.
- [ ] T010 [P] [US3] AC9: `scripts/acceptance/fresh-install.node.test.ts`. It hashes every tracked file, then runs `setup` (as `scripts/ops/setup.node.test.ts` does, on the fake account), `deploy`, and `doctor` (exit 0). It requires the site's health and version to answer, and every tracked file's hash to be unchanged. It fails on purpose when the test writes into a tracked file (a self-check through an injected writer).
- [ ] T011 [P] [US3] AC8 view list: `tests/acceptance/views.ts` exports every view (`path`, `name`, `needs`: `none` | `signed-in` | `contest` | `results` | `certificate` | `bingo` | `archive`), covering every `TITLES` key and every `matchPath('…')` pattern in `apps/web/src/App.tsx`, plus a not-found page. `tests/acceptance/views.test.ts` (web project) parses `App.tsx` and fails, naming the route, when one isn't covered.
- [ ] T012 [US3] Move `axe()` and the target-size check from `tests/e2e/a11y.spec.ts` into `tests/e2e/a11y-helpers.ts`, exported, and import them back. Behaviour is unchanged; `a11y.spec.ts` stays green. Then write `tests/acceptance/a11y-all.spec.ts`:
  - set up once, as `tests/e2e/results.spec.ts`, `bingo.spec.ts` and `hall-of-fame.spec.ts` do:
    - WAE 2027 open, with an entrant who has uploaded;
    - a finalised copy with certificates, whose revision 1 page serves `/contests/:id/results/revisions/:n`;
    - a Bingo copy;
    - an archived scheme, for `/hall-of-fame/:id`;
  - visit every view in `views.ts` at both projects' widths, under `emulateMedia({ colorScheme })` light and dark;
  - run the helpers.
- [ ] T013 [P] [US3] AC5: `tests/acceptance/phone-upload.spec.ts` (phone project only):
  - 360 × 780, mobile, touch, with CDP `Emulation.setCPUThrottlingRate { rate: 4 }`;
  - an entrant entered in WAE 2027, and a 20,000-record log from `makeTestRecords`;
  - three runs, each a fresh page, timing from `setInputFiles` to the preview heading being visible;
  - each time annotated as `[acceptance] AC5 run n: x ms`;
  - asserts the median is under 10,000 ms.

  Server CPU per batch is cited from 005's bench, `apps/worker/bench/scoring.bench-test.ts` (T049: batch, finish and a job step in workerd, ≤ 8 ms median). Don't time the server here.
- [ ] T014 [P] [US3] AC7: `tests/acceptance/certificates.spec.ts`. On a finalised contest copy, print both certificate kinds to A4 landscape PDF and assert exactly one page each, as `results.spec.ts` does for the award:
  - `award`, printed as "Certificate of achievement", public;
  - `participation`, shown only to its own entrant ([public/certificates.ts:86](../../apps/worker/src/public/certificates.ts)), so the page must be signed in as that entrant, as `results.spec.ts` does on `/account`. The oneAwardPerEntrant evidence is cited (`award-decisions.test.ts`, `rank-awards.test.ts`).
- [ ] T015 [P] [US3] AC2: `scripts/acceptance/wae-2025.ts` (research R8). It replaces 002 T082's planned `scripts/wae2025-reproduce.ts`, which was never built; mark T082 superseded in `specs/002-contest-rules-engine/tasks.md`.
  - Without `data/private/wae-2025/`: print "not available here: no WAE 2025 data on this computer (D4; 002 T082)" and exit 0, with the outcome `unavailable` (printed as a final JSON line for the command).
  - With the data: score with the `wae-2025` preset, compare with `published.csv`, write `data/private/wae-2025/comparison.md` only, label each difference from a fixed list, and exit 1 on any unlabelled difference.

  `scripts/acceptance/wae-2025.node.test.ts` covers the absent case, and a present case on a synthetic folder in a temporary directory (never under `data/private`), with one labelled and one unlabelled difference.
- [ ] T016 [US3] Run each new check. Record the results and timings in `specs/014-acceptance-audit/checklists/requirements.md` (AC5: each run and the machine). Any failure is a gap for Phase 6. Note it, and don't weaken the check.

**Checkpoint**: every criterion has a check under its own conditions.

---

## Phase 4: User Story 1 - The register (Priority: P1)

**Goal**: `docs/ACCEPTANCE.md`, with nine entries: the claim, the method, the evidence (where, how to repeat, date, result) and the status (FR-001).

**Independent Test**: `register.node.test.ts` passes, and every cited path exists.

- [ ] T017 [US1] Write `docs/ACCEPTANCE.md`:
  - an introduction (what §13 is, how to re-run it, what the statuses mean);
  - nine `## ACn — <claim>` sections, each with the method, the evidence (cited and new files, the command, the last run date and result from T016) and the status;
  - for AC2, the exception and the "Owner acceptance" line, pending until the owner signs;
  - for AC8, the manual keyboard and screen-reader checklist (every view, tab order, focus visible, skip link, headings, landmarks, form errors announced, the preview table, certificate print) and how to record it in `records.json`.

  Link it from `README.md` and `docs/OPERATIONS.md` ("Before the contest opens").

**Checkpoint**: the register is complete and consistent.

---

## Phase 5: User Story 2 - One command (Priority: P1)

**Goal**: `npm run acceptance` (FR-012, contracts/cli.md).

**Independent Test**: it prints nine lines; a broken check is a gap with exit 1 (SC-003).

- [ ] T018 [US2] Write `scripts/acceptance/run.node.test.ts` first. With an injected runner (no real Vitest or Playwright), check:
  - `--only AC1,AC8` runs only their checks, and the others are `not-run`;
  - `--no-browser` marks the Playwright checks `not-run`;
  - one failing check gives `gap` and exit 1;
  - AC2's `unavailable` with no accepted exception is `gap`, and accepted is `met-exception`;
  - `--json` prints the report;
  - a bad option exits 2;
  - the reports are written under `test-results/acceptance/` only.
- [ ] T019 [US2] Implement `scripts/acceptance.ts`. It groups the Vitest checks into one `vitest run --project … <files>` per project, runs `playwright test -c playwright.acceptance.config.ts <specs>`, and runs `tsx scripts/acceptance/wae-2025.ts`. Commands run through `process.execPath` with each tool's JavaScript entry (no shell; `scripts/ops/cross-platform.ts`). It then:
  - collects the outcomes;
  - reads `records.json` and finds the last change to `apps/web/src/` with `git log -1 --format=%cI -- apps/web/src`;
  - prints the table and writes `status.md` and `status.json`;
  - exits as the contract says.
- [ ] T020 [US2] Run `npm run acceptance` in full and record its duration (under 30 minutes) and table in the checklist notes. Run quickstart §3 (a route not in the list, then `--only AC8 --no-browser`) and check it gives a gap with exit 1, then undo the change.

**Checkpoint**: the command reflects the register.

---

## Phase 6: User Story 4 - Gaps fixed or accepted (Priority: P2)

**Goal**: 0 open gaps, apart from the owner's acceptance of AC2 (FR-013, SC-006).

- [ ] T021 [US4] For each gap from T016 or T020:
  1. write a failing regression test in the owning area (web, worker or engine);
  2. fix it;
  3. re-run the criterion's check.

  Record each gap, test and fix in the checklist notes and in the register's evidence. Examples: an axe violation on a view not checked before, a preview slower than 10 s on the throttled profile, a participation certificate spilling onto two pages. If a gap can't be fixed before launch, add an exception to `records.json` (`acceptedBy: null`) and say so to the owner.
- [ ] T022 [US4] After the fixes, re-run `npm run acceptance`. Expected: every criterion `met`, except AC2, which is a gap until the owner accepts the exception. AC8 needs the manual record (T024).

---

## Phase 7: Polish & cross-cutting

- [ ] T023 [P] `docs/TRACEABILITY.md`: a "014 acceptance audit" section mapping FR-001–FR-014 and SC-001–SC-006 to files and recorded runs.
- [ ] T024 Prepare the manual AC8 pass for the maintainer. The checklist is in `docs/ACCEPTANCE.md`. Do **not** add a manual record yourself; tell the owner it is theirs (with NVDA and the keyboard), and that AC8 stays a gap until it's recorded.
- [ ] T025 The gate:
  - `npm run typecheck`, `lint`, `test`, `build`;
  - `check:workflows`, `check:portability` (plus the new untracked files, scanned with the same rules), `check:kit-link`;
  - `test:e2e` unchanged: 73 passed, 3 skipped (T012 only moves helpers);
  - `npm run rehearse`;
  - `npm run acceptance`;
  - Prettier on new files and on files that were clean at HEAD only;
  - `git status`: nothing under `data/private/`, `.wa/` or `backups/`.
- [ ] T026 Update `README.md`'s status note (014: the acceptance register and `npm run acceptance`) and the checklist notes with the gate results.

---

## Dependencies & execution order

- **Setup (T001–T002)** comes first.
- **Foundational (T003–T007):** T004 comes before T005. T006 and T007 can run alongside. T007's ACCEPTANCE.md assertion fails until T017.
- **US3 (T008–T016):** T011 comes before T012. The rest are independent [P]. T016 comes after all of them.
- **US1 (T017)** needs T016's results.
- **US2:** T018, then T019, then T020. It needs T005 and T006.
- **US4 (T021–T022)** comes after T016 and T020.
- **Polish** comes last.

## Parallel examples

- Foundational: T004, T006 and T007.
- US3: T008, T010, T011, T013, T014 and T015 together. T009 and T012 after their prerequisites.

## Implementation strategy

1. **MVP:** the checks under their own conditions (US3). They find the real gaps.
2. **Then:** the register (US1) and the command (US2), which report them.
3. **Then:** fix the gaps (US4). The owner accepts AC2 and records the manual AC8 pass. These are
   the two decisions that stay with people.
