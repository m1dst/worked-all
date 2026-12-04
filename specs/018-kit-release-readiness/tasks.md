---
description: "Task list for 018 radio-kit release readiness"
---

# Tasks: radio-kit release readiness

**Input**: Design documents from `specs/018-kit-release-readiness/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/checks.md](contracts/checks.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution VIII). Every check is written with its failing synthetic case
first, then made to pass on the real code.

**Repositories** (all local, beside each other in `L:\Projects\Radio\SDARC\`):
- `KIT` = `radio-kit`;
- `WM` = `WarMachines` (branch `011-adopt-radio-kit`);
- `WA` = `WorkedAll`.

**Never**:
- push, tag, merge or deploy in any repository (FR-016);
- reformat or edit a golden or characterisation fixture;
- change behaviour players or organisers see, or stored data. A difference found is put to the
  owner, as in 017 (FR-017);
- use real data in a fixture (FR-018).

**Windows**: run Vitest from PowerShell with the upper-case `L:` path. Commit explicit paths only.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Baselines, recorded in `WA/specs/018-kit-release-readiness/checklists/requirements.md` (Notes):
  - `KIT`: `git status --short` clean, `npm test`, `npm run typecheck`, `npx prettier --list-different .` (expect 20 files);
  - `WM`: clean, `npm run ci:local -- --skip-docker`;
  - `WA`: clean; `npm run typecheck`, `lint`, `test`, `build`, `check:kit-link`, `check:workflows`; `npm run acceptance -- --no-browser` (expect AC2 and AC8 gaps only).

---

## Phase 2: Foundational (kit formatting and lint; blocks every kit commit after it)

- [X] T002 In `KIT`, add `src/auth/__golden__/` and `fixtures/` to `.prettierignore` (research R2), run `npx prettier --write` on the remaining listed files only, then `npm test` and `npm run typecheck`; check `git diff -w --stat` shows layout only and `git diff -- src/auth/__golden__` is empty. Commit alone: `style: format the kit (mechanical)`.
- [X] T003 In `KIT`, add `eslint.config.js` (research R1): War Machines' rules and ignores (plus `.cache/**`, `fixtures/**`, `test/fixtures/**`), and for `src/**/*.{ts,tsx}` except `**/*.test.*`: `no-eval`, `no-new-func`, `no-restricted-globals` (`Function`), `no-restricted-properties` (`Math.random`). `npm run lint` passes with no code change; if a rule needs a code change, stop and put it to the owner. Commit.
- [X] T004 In `KIT`, extend `test/release-check.test.ts` first (lint and format steps run in order after the tag check; a failing lint names "lint"), then add the two steps to `scripts/release-check.ts` (research R3). Commit.

**Checkpoint**: `npm run lint`, `npm run format:check`, `npm test`, `npm run typecheck` pass in `KIT`.

---

## Phase 3: User Story 1 - The kit's release check is complete (P1)

**Goal**: SC-001. **Independent test**: quickstart §1.

- [X] T005 [US1] In `KIT/CHANGELOG.md` Unreleased, record lint, formatting and the release check's two new steps; remove the "Known gaps" lint entry from the 0.1.0 section (prepared, not yet tagged, so it may still change). Don't fold "Unreleased" into 0.1.0: add an owner step to `WA/docs/LAUNCH.md` and `WM/specs/011-adopt-radio-kit/spec.md` ("decide whether 0.1.0 includes the Unreleased entries, or tag 0.1.0 at its prepared commit and release the rest as 0.2.0"). In `WA/docs/decisions/0020-kit-release-and-switch.md`, add a dated note under Consequences: lint gap closed by 018. Commit the kit change.

---

## Phase 4: User Story 2 - Products stay on a released kit (P1)

**Goal**: FR-005–FR-007, SC-002. **Independent test**: quickstart §2.

- [X] T006 [P] [US2] Write `KIT/src/ops/kit-pin.test.ts` with synthetic `package.json`/`package-lock.json` pairs ([contracts/checks.md](contracts/checks.md)), using the placeholder owner `example` throughout so the forkability scan (T017) passes: passes for `github:example/radio-kit#v0.1.0` with a 40-hex `resolved` and `version` `0.1.0`; pending for `file:../radio-kit` (local) and refused in strict mode; refused, one line each, for `link:`, a bare path, `latest`, `^0.1.0`, `#main`, a 40-hex commit ref, `#semver:^0.1`, a lock root spec that differs, a missing lock entry, `resolved` without a sha, a lock `version` that differs, two copies, and (strict) no lock.
- [X] T007 [US2] Implement `KIT/src/ops/kit-pin.ts` (`kitPinProblems`) and the runnable `KIT/src/ops/check-kit-pin.ts` (`--strict`, `--name`), export from `src/ops/index.ts`, make T006 pass. Commit.
- [X] T008 [US2] In `WA`: `"check:kit-pin": "tsx node_modules/@sdarc/radio-kit/src/ops/check-kit-pin.ts"` in `package.json`; a step after `check:kit-link` in `.github/workflows/ci.yml` (local mode); update `scripts/ops/workflow-rules.ts` and its test if `check:workflows` needs it; a line in `docs/LAUNCH.md`'s after-the-tag steps: switch the CI step to `--strict` (owner). Run `npm run check:kit-pin` (pending) and `npm run check:workflows`.
- [X] T009 [US2] In `WM`: the same command in `package.json`; a step in `scripts/ci-local.ts` and `.github/workflows/ci.yml` (local mode), keeping `scripts/test/ci-checks.test.ts` ("ci:local stays in sync with ci.yml") passing; a line in `specs/011-adopt-radio-kit/spec.md` owner step 3: run it with `--strict` after the tag.
- [X] T009b [US2] In `WM`, close the 017 gap (analysis I1, research R5): `.github/workflows/ci.yml` and `deploy.yml` get Worked All's three token-gated steps before `npm ci` (`radio-kit token` failing clearly without `RADIO_KIT_TOKEN`; `radio-kit checkout` with the pinned `actions/checkout` sha, `repository` from the kit's owner, `ref: ${{ vars.RADIO_KIT_REF || 'main' }}`, `persist-credentials: false`, path `radio-kit-src`; `radio-kit install` moving it to `../radio-kit` and running `npm ci --prefix ../radio-kit`). The token goes through `env`/`with` only, never a `run:` line. Update `scripts/test/ci-checks.test.ts` (pinned actions, no secrets in `run:`, ci:local sync) and `docs/CI_SETUP.md` (the secret and variable; replaced by the tag install at the owner's switch). Nothing in `ci:local` changes for this.

---

## Phase 5: User Story 4 - Two products can't be confused (P2)

**Goal**: FR-010–FR-012, SC-004. **Independent test**: quickstart §3.

- [X] T010 [P] [US4] In `KIT/src/auth/identity.test.ts`, test first: `identityClashes` names every shared value among `productId`, `keyPrefix`, `cryptoDomain`, `sessionCookie`, `manifestDir`, `backup.extension`, `backup.cryptoDomain`, `backup.magic` for synthetic pairs; the two real identities don't clash; `WMBAK2` differs from Worked All's magic; `WM`/`WA` aren't a clash. Implement `identityClashes` and `assertNoIdentityClash` in `src/auth/identity.ts`, export them. Commit.
- [X] T011 [US4] Write `KIT/src/ops/isolation.test.ts` first (research R9), with two local databases migrated from synthetic migration sets (`0001_alpha.sql`, `0001_beta.sql`): `databaseOwnerProblem` passes for an empty database, a database without `d1_migrations`, and its own first migration, and refuses the other's, naming both names; `installationProblem` refuses a record whose `product` differs and accepts one without `product`; a refused run leaves both databases' row counts and migration lists unchanged. Implement `KIT/src/ops/installation-guards.ts`, export from `src/ops/index.ts`. Commit.
- [X] T012 [US4] In `WM`: `product?: string` on `InstallationManifest` (`scripts/lib/manifest.ts`); setup writes `product: 'war-machines'`; `readManifest` callers apply `installationProblem` (setup, deploy, doctor); deploy and setup call `databaseOwnerProblem(db, '0001_initial.sql')` on the target database before migrations, and doctor reports it. Tests in `scripts/test/unit.test.ts` (record) and `scripts/test/integration.test.ts` (database), plus an assertion that setup and deploy name the Worker `<id>` and the database `<id>-db` from one installation id (analysis C1: the database guard covers the Worker only because of this). `characterise-ops` snapshots unchanged.
- [X] T013 [US4] In `WA`: `product?: string` on `Manifest` (`scripts/ops/installation.ts`); setup writes `product: 'worked-all'`; `scripts/ops/{setup-steps,deploy-steps,doctor-checks}.ts` apply both guards (first migration `0001_refdata.sql`) before any change, doctor as a check row. Tests in `scripts/ops/{setup,deploy,doctor}.node.test.ts`, plus an assertion that `workerNameFor` and `databaseNameFor` derive from the same installation id (analysis C1).

---

## Phase 6: User Story 5 - No second copy creeps back (P2)

**Goal**: FR-009. **Independent test**: quickstart §3.

- [X] T014 [P] [US5] Write `KIT/src/ops/no-duplicates.test.ts` first, on a synthetic kit and product folder: an identical file (same name, comments and spacing changed) is found; an identical exported function in a different file is found; same name with a different body isn't; an allowed path and an allowed function are skipped; tests and `node_modules` are skipped. Implement `KIT/src/ops/no-duplicates.ts` (`duplicateProblems`, TypeScript compiler API) and the runnable `check-no-duplicates.ts` (reads `<product>/<allowed file>`). Export. Commit.
- [X] T015 [US5] In `WM`: `check:no-duplicates` in `package.json`, `scripts/ci-local.ts` and `ci.yml`; `scripts/lib/no-duplicates.json` with allowed adapters and reasons. Run it. Each finding is either replaced by the kit's export (behaviour-neutral, checked by `ci:local`) or allowed with a reason; anything else goes to the owner.
- [X] T016 [US5] In `WA`: `check:no-duplicates` in `package.json` and `ci.yml` (with `workflow-rules.ts` if needed); `scripts/ops/no-duplicates.json`. Run it and handle findings as T015.

---

## Phase 7: User Story 3 - Another club can fork the kit (P2)

**Goal**: FR-008. **Independent test**: quickstart §3.

- [X] T017 [US3] Write `KIT/test/forkability.test.ts` (research R6): scan tracked `src/**` and `scripts/**` (not tests' fixtures) with `KIT_RULES` plus `m1dst` and `sdarc` (any case) outside `@sdarc/radio-kit`; allow `src/auth/identities.ts` and the default country-file address. A planted synthetic line in memory fails with path, line and a redacted value; the real kit passes. Commit.

---

## Phase 8: User Story 6 - Records (P3)

**Goal**: FR-013–FR-015, SC-005.

- [X] T018 [P] [US6] `KIT/docs/decisions/0001-single-package-subpath-exports.md`, `0002-typescript-source-no-build.md`, `0003-tag-pinning.md`, `0004-product-identity.md`, `0005-country-file-not-committed.md` (research R10): Status, Date, Context, Decision, Consequences, Source (001 research and later features). Link them from `KIT/README.md`. Commit.
- [X] T019 [P] [US6] `KIT/.github/pull_request_template.md` (research R11): Summary, Modules touched, Consumer impact (none / additive / breaking + action), Tests, changelog checkbox, Rollback. Commit with T018 or alone.
- [X] T020 [US6] `KIT/CHANGELOG.md` Unreleased: kit pin, identity clashes, installation guards, no-duplicates, forkability, ADRs, PR template, with consumer impact (additive; products should add the two commands and guards). Commit.
- [X] T021 [US6] Reconcile `WA/specs/001-radio-kit-foundations/tasks.md` (research R12): tick every task done by a later feature or by 018 with `_(feature, evidence)_`; give every open task a reason (owner step, blocked or superseded). Count before and after into the checklist Notes.
- [X] T022 [US6] `WA/docs/TRACEABILITY.md`: an 018 section (FR-001–FR-018, SC-001–SC-007 → tests in the kit, War Machines and Worked All).

---

## Phase 9: Polish

- [X] T023 Commit `WM` (T009, T009b, T012, T015) on `011-adopt-radio-kit`, explicit paths, with a Rollback note in the message; update `WM/specs/011-adopt-radio-kit/tasks.md` with an 018 line.
- [X] T024 Full gates: `KIT` `npm run lint`, `format:check`, `typecheck`, `test`, and `release:check -- --skip-tests` on a clean tree; `WM` `ci:local -- --skip-docker`; `WA` typecheck, lint, test, build, `check:kit-link`, `check:kit-pin`, `check:no-duplicates`, `check:workflows`, `acceptance -- --no-browser` (AC2 and AC8 only).
- [X] T025 Final check, recorded in the checklist Notes: every task `[X]`; `git log origin/main..HEAD` and `git tag --contains HEAD` in `KIT` and `WM` show only local work and no tag; no deploy run (SC-007); any difference found was put to the owner.

---

## Dependencies & Execution Order

- **T001** first. **T002 → T003 → T004** before any other kit commit (formatting and lint gate
  later kit work).
- **US1 (T005)** after T004.
- **US2 (T006–T009b)**: T006 → T007 → T008, T009; T009b independent of the kit-pin work.
- **US4 (T010–T013)**: T010 and T011 in parallel; T012 and T013 after T011.
- **US5 (T014–T016)**: T014 → T015, T016.
- **US3 (T017)** any time after T003.
- **US6 (T018–T022)**: T018, T019 in parallel; T020 after the kit checks; T021, T022 last.
- **Polish (T023–T025)** last. War Machines' changes (T009, T009b, T012, T015) are committed together in
  T023 after its `ci:local` passes.

## Parallel examples

- T006 (kit-pin tests) alongside T010 (identity clashes) and T014 (no-duplicates tests).
- T018 (ADRs) alongside T019 (PR template).

## Implementation Strategy

1. **MVP**: Phases 1–4 (formatting, lint, release check, kit pin): the kit can be tagged with no
   known gap, and products can be held to the tag.
2. Then the safety checks (US4, US5, US3), then the records (US6).
3. Each phase ends with the kit's tests and the touched product's checks green.
