---
description: "Task list for 017 War Machines on radio-kit"
---

# Tasks: War Machines on radio-kit

**Input**: Design documents from `specs/017-war-machines-on-kit/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (Worked All constitution VIII; War Machines constitution VII). The
characterisation snapshots are captured from War Machines' current code before anything moves.
War Machines' full checks (`npm run ci:local -- --skip-docker`) are the regression suite after every
stage.

**Repositories** (all local, beside each other in `L:\Projects\Radio\SDARC\`):
- `WM` = `WarMachines` (branch `011-adopt-radio-kit`);
- `KIT` = `radio-kit`;
- `WA` = `WorkedAll`.

**Never**:
- push, tag, merge or deploy in any of the three repositories (FR-014);
- copy a real player's key, log or backup, or send anything off this computer (FR-017). Every
  fixture is synthetic;
- settle a new kit/War Machines difference yourself. Add it to
  [contracts/differences.md](contracts/differences.md) as **open**, keep War Machines'
  behaviour, and stop that part for the owner (FR-006);
- edit a characterisation snapshot by hand. Recapture it, with a reason;
- change a migration or stored data.

**Windows**: run Vitest from PowerShell with the upper-case `L:` path. Write files with the editor,
not shell heredocs (apostrophes break them).

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Baselines, recorded in `WA/specs/017-war-machines-on-kit/checklists/requirements.md` (Notes):
  - in `WM`: `git status --short` (must be clean), `git log -1` (expect `048f1ea`), and `npm run ci:local -- --skip-docker` (record each step's result and the test counts);
  - in `KIT`: `npm test`, and `git status --short` (clean);
  - in `WA`: `npm test` (the counts).

  If War Machines' baseline isn't green, stop and report: a red baseline can't be a regression suite.
- [X] T002 In `WM`, `git switch -c 011-adopt-radio-kit`. Create `WM/specs/011-adopt-radio-kit/spec.md` from War Machines' Spec Kit template (`.specify/templates/spec-template.md`), plus a requirements checklist (`checklists/requirements.md`). War Machines' constitution steps are covered as follows: specify, plan and tasks are its own files, summarising and pointing to this feature; clarify is this feature's Clarifications; analyze is this feature's analysis; converge is T030. The spec contains:
  - the requirements of `WA/specs/017-war-machines-on-kit/spec.md`, restated for War Machines;
  - the accepted differences D1–D7 from [contracts/differences.md](contracts/differences.md), with their effects;
  - a **Rollback** section: revert the stages latest first; there is no data migration; take a fresh backup after the switch (D3);
  - the **owner steps**:
    - release the kit (tag `v0.1.0`);
    - point War Machines at `github:m1dst/radio-kit#v0.1.0` with a read token;
    - turn on `check:kit-pin` in War Machines' hosted CI;
    - push, open the PR with the Rollback section, and merge;
    - deploy in a quiet week (not near a month's end);
    - compare players, scores and leaderboards before and after (001 T090).

  Also add `WM/specs/011-adopt-radio-kit/plan.md` and `tasks.md`, pointing to this Worked All feature as the cross-repository plan of record. Copy [contracts/import-api.md](contracts/import-api.md) to `WM/specs/011-adopt-radio-kit/contracts/import-api.md`. Commit (`docs(011): adopt radio-kit spec`).

---

## Phase 2: Foundational (stage 0: characterise before anything moves)

- [X] T003 In `WM`, write `scripts/test/fixtures/callsigns.txt`: 200 synthetic callsigns, one per line. Cover portable and maritime (`/P`, `/M`, `/MM`, `/AM`), foreign prefixes (`F/G4ABC`, `EA8/DL1ABC/P`), special-event calls (`GB2RS`, `LY100RADIO`, `4UNR`, `TM0100`), invalid forms, lower case, too long, empty, and whitespace. No real member's callsign beyond the well-known special-event examples.
- [X] T004 In `WM`, write `scripts/characterise-shared.ts` (`npx tsx`). Using War Machines' **current** packages (`@war-machines/adif-parser`, `@war-machines/shared`, `game-engine`), it writes `scripts/test/__characterisation__/{adif-edge-cases,normalise-edge-cases,callsigns,prng,fleet}.json` exactly as [contracts/characterisation.md](contracts/characterisation.md) lists:
  - each file holds its input path or seeds, the commit `048f1ea`, and the outputs;
  - station resolution uses the player `G0TST` with alias `GB0TST`;
  - the PRNG seeds are `"a"`, `"2027-03"` and `"war-machines"`, with the first 1,000 outputs each;
  - the fleet uses War Machines' fixture game config with seed `"2027-03"`.

  Run it, and commit the script and the five files.
- [X] T005 In `WM`, write `scripts/test/characterisation.test.ts` (project `scripts`). It recomputes the five outputs through the **package names** (`@war-machines/shared`, `game-engine`, and the ADIF reader's import) and compares them deep-equal with the snapshots. It passes now, and after stage 1 it proves the re-exports. D1 and D2 are allowed only as an explicit list of `{ input, expected }` overrides, added in T011. Commit.
- [X] T006 In `WM`, write `scripts/test/characterise-ops.test.ts` (project `scripts`). Using War Machines' existing fakes (the fake Wrangler runner and account in `scripts/test/`), it records to `scripts/test/__characterisation__/ops/`:
  - `deploy --dry-run` output, with build ids, times and temporary paths masked;
  - the generated `wrangler.jsonc` for a fixed installation;
  - the shape of `.wm/installation.json` (keys and value types).

  It passes on today's code. Commit.
- [X] T007 In `KIT`, copy the T004 `adif-edge-cases`, `normalise-edge-cases`, `callsigns` and `prng` snapshots, and `edge-cases.adi` and `callsigns.txt`, to `test/fixtures/characterisation/war-machines-048f1ea/`. Write `src/ham/war-machines-characterisation.test.ts` (project `pure`): the kit's `parseAdif`, `recordToQsoInput` (without `extended`), `normalizeQso`, `resolveStation`, `qsoFingerprint`, callsign functions and `random` must equal the snapshots. D1 and D2 are allowed as named overrides, one per affected input, each citing [contracts/differences.md](contracts/differences.md). Any other mismatch is a new difference: record it as **open** in the differences contract and stop (rule above). Kit `npm test` passes. Make a local kit commit (`test: War Machines characterisation`).

**Checkpoint**: snapshots committed in both repositories; War Machines' checks still green (nothing moved yet).

---

## Phase 3: User Story 1 — Logs are read exactly as before (P1) 🎯 MVP

**Goal**: War Machines reads and tidies logs with the kit's `adif` and `ham`, and draws fleets with
the kit's `random` (stage 1).
**Independent test**: T005 and T007 pass; War Machines' full checks green; quickstart §1.

- [X] T008 [US1] In `WM`, add `"@sdarc/radio-kit": "file:../radio-kit"` to the root `package.json` dependencies, and run `npm install` (`package-lock.json` updates). Allow the sibling folder in every Vite and Vitest config that bundles kit source: `vitest.config.ts`, `apps/web/vite.config.ts`, `apps/web/vitest.config.ts` and `apps/worker/vitest.config.ts`. Copy the `server.fs.allow` pattern from `WA/vitest.config.ts`, and add `deps.inline` for the Workers pool only if it fails without it. `npm run typecheck` passes.
- [X] T009 [US1] In `WM/packages/shared/src/`:
  - delete `callsign.ts`, `bands.ts`, `time.ts`, `locator.ts` and `hash.ts`;
  - reduce `qso.ts` to War Machines' own rules (`isFt8`, `LEGACY_MODES`, `isModeAllowed`, `isBandAllowed`, `describeBands`, `describeModes`), importing the generic types from `@sdarc/radio-kit/ham`;
  - in `index.ts`, re-export the moved names from `@sdarc/radio-kit/ham`, so the existing importers don't change.

  In `packages/shared/test/shared.test.ts`, keep the cases for War Machines' own rules. Before deleting any case that tests moved code, check that a kit test or a T005 snapshot covers that same input, and list it in the stage commit message. Those cases move with their code, which FR-010 allows.
- [X] T010 [US1] In `WM`, delete `packages/adif-parser/`, and its project in `vitest.config.ts`. Point its four callers at `@sdarc/radio-kit/adif`:
  - `apps/web/src/features/upload/importer.ts`;
  - `apps/web/src/features/upload/parser.worker.ts`;
  - `scripts/lib/qso-sources.ts`;
  - `packages/game-engine/test/fixtures.test.ts`.

  `recordToQsoInput` is called without `extended`, as today. Delete `packages/game-engine/src/prng.ts`, and in `packages/game-engine/src/index.ts` re-export `@sdarc/radio-kit/random` in its place. `fleet.ts` and `simulation/synthetic.ts` import from `index` or the kit.
- [X] T011 [US1] Add the D1 and D2 overrides to `WM/scripts/test/characterisation.test.ts`: the exact inputs whose results change (special-event calls; `RR73` locators), each with the kit's result and a comment citing D1 or D2. Where War Machines' own tests assert today's refusal of such a call or its `RR73` handling, update them, listing each in the stage commit message as a D1 or D2 change.
- [X] T012 [US1] In `WM`, run `npm run ci:local -- --skip-docker`. Everything must be green. Then run `git diff 048f1ea --stat -- '*.test.ts' '*.test.tsx' 'tests/**'`, and confirm only import changes and the T011 updates. Commit stage 1 (`feat(011): stage 1, log reading on radio-kit`), with the D1 and D2 changes listed.

**Checkpoint**: stage 1 complete; T005 and T007 green; the fleet snapshot unchanged.

---

## Phase 4: User Story 2 — Players stay signed in, and uploads behave the same (P1)

**Goal**: the Worker's HTTP, auth and imports, and the web plumbing, on the kit (stage 2); the
import wire format on the kit's protocol (D4).
**Independent test**: War Machines' `auth.test.ts` and `api.test.ts` unchanged and green;
`imports.test.ts` green on the new contract; the e2e upload test shows results; quickstart §2.

- [X] T013 [US2] Write the tests first, in `WM/apps/worker/test/`:
  - `identity.test.ts`: `apps/worker/src/identity.ts` equals the kit's `WAR_MACHINES_IDENTITY` field by field ([data-model.md](data-model.md)).
  - `imports.test.ts`, updated to [contracts/import-api.md](contracts/import-api.md):
    - requests use `scopes` (1–3 month ids, replace only);
    - responses are `{ import, batch, rejections: { index, code }[] }`;
    - a bad month id gives `VALIDATION_FAILED` with `field: "scopes"`;
    - reusing a token differently gives `IMPORT_CONFLICT`;
    - a closed month gives `GAME_NOT_OPEN`;
    - a retried batch applies once;
    - a replace removes at the end;
    - after an import, `GET /me/games/:id` shows the new score for each id in `affectedScopes`;
    - concurrent first batches both succeed (D7).

  List every error code the current `routes/imports.ts` raises, and keep each one's code and status. The new tests fail now. `auth.test.ts` and `api.test.ts` stay unchanged.
- [X] T014 [US2] In `WM/apps/worker/src/`:
  - add `identity.ts`;
  - replace `http/{body,errors,response,router}.ts` and the request handling in `index.ts` with the kit's `http`: `createApiHandler({ prefix: '/api/v1', router, testClockHeader: 'X-WM-Test-Now' })`, `HttpError`/`fail`, `jsonResponse`, and `assertSameOrigin`;
  - in `WM/packages/shared/src/errors.ts`, define `GAME_NOT_OPEN` and `GAME_COMPLETED` (409) and War Machines' other game codes with `defineErrorCodes`, and drop War Machines' overrides of the `QUOTA_EXCEEDED` and `PAYLOAD_TOO_LARGE` hints (D5).

  Update the 9 files that import `../http/`.
- [X] T015 [US2] In `WM/apps/worker/src/auth/`:
  - replace `crypto.ts`, `session.ts` and `guards.ts` (except War Machines' import limit) with the kit's `auth`;
  - `routes/auth.ts` builds `createAuth(WAR_MACHINES_IDENTITY, policy)`, where the policy is War Machines' limits (register 10 an hour; failed sign-in 10 per 15 minutes per callsign and 30 per 15 minutes per address; recover 10 an hour), its registration rule, Turnstile actions, callsign rule, and `auditStatement` as `audit`;
  - `routes/auth.ts` registers the same six routes.

  `packages/shared/src/keys.ts` re-exports the kit's key functions with War Machines' identity bound. Update the 8 auth importers, including `scripts/admin.ts` and `scripts/test/integration.test.ts`. `auth.test.ts` passes **unchanged**.
- [X] T016 [US2] Make `POST /imports`, `GET /imports/:id` and `GET /me/imports` (`WM/apps/worker/src/routes/imports.ts`) run on the kit's `handleImportBatch`, `parseImportBatch` (limits: 500 records, 40 batches, 3 scopes) and status functions, with War Machines' `ImportStore`:
  - `prepare` normalises, resolves the station, checks FT8, and checks the month window, and checks that every scope `isMonthId` and is an open game, else `VALIDATION_FAILED` or `GAME_NOT_OPEN`;
  - `countExisting`, `applyStatements` (the QSO insert, plus `recomputePlayer` and `ensureGame`) and `finaliseReplaceStatements`;
  - the 300-an-hour per-player import limit stays in War Machines, checked before the kit's handler.

  The table and column names are unchanged. Update `WM/packages/shared/src/api.ts` import types to re-export the kit's `ImportStatus` and `ImportBatchResponse`. T013 passes.
- [X] T017 [P] [US2] In `WM/apps/web/src/`:
  - `lib/api.ts` becomes `createApiClient({ prefix: '/api/v1', hints })`, keeping its exports' names (`api`, `get`, `post`, `onSessionLost`, `isTransient`, `errorText`) so its 7 importers don't change;
  - `lib/router.tsx` re-exports the kit's router;
  - `lib/remembered-key.ts` wraps `rememberedKey(WAR_MACHINES_IDENTITY)` with the same function names (storage key `wm.rememberedKey.v1`);
  - `components/KeyDialog.tsx` and `RememberKey.tsx` render the kit's components with War Machines' class names, `store` and `download`, so `pages/Auth.tsx` and `pages/Profile.tsx` don't change.

  Web tests green.
- [X] T018 [US2] In `WM/apps/web/src/features/upload/UploadFlow.tsx`, send with the kit's `sendImport`:
  - batch size `MAX_IMPORT_RECORDS_PER_BATCH` (500);
  - `scopes` for a replace;
  - resume with `knownImportId`.

  After completion, fetch `GET /me/games/:id` for each `affectedScopes` id, and show the same results panel (score, unique shots, hits, Machines destroyed, consumed, remaining). Show refusals from `rejections[].code`, with today's messages. Update the web upload tests and `tests/e2e` upload spec for the new wire format only; the e2e test must still see the results panel.
- [X] T019 [US2] In `WM`, run `npm run ci:local -- --skip-docker`, and confirm `auth.test.ts` and `api.test.ts` are byte-identical to `048f1ea` apart from import lines and, in `api.test.ts`, assertions of the two D5 hint texts, each listed in the stage commit message. Record any new difference as **open** (rule above). Write `WM/docs/decisions/0020-adopt-radio-kit.md`:
  - War Machines uses the kit, and how it is linked;
  - the import wire format moves to the kit's protocol within `/api/v1` (owner decision; War Machines isn't in production; one client in the same deploy), superseding ADR-0011's wire format while keeping its semantics;
  - the accepted differences D1–D7.

  Add a superseded-in-part note to `docs/decisions/0011-import-batch-protocol.md`, and a pointer to the new contract in `specs/003-adif-parsing-and-chronological-imports/contracts/import-api.md`. Commit stage 2 (`feat(011): stage 2, sign-in, web service and uploads on radio-kit`).

**Checkpoint**: stage 2 complete; a pre-change key and session verify (the kit's golden tests and War Machines' `auth.test.ts`).

---

## Phase 5: User Story 3 — The organiser's tools work as before (P2)

**Goal**: War Machines' scripts on the kit's `ops` blocks (stage 3); backups in the kit's layout
with magic `WMBAK2` (D3).
**Independent test**: T006 snapshots unchanged; backup round trip; old and foreign backups
refused; quickstart §3.

- [X] T020 [US3] Write the tests first, in `WM/scripts/test/unit.test.ts` and `integration.test.ts`, using the existing fakes:
  - a backup taken with the changed `backup` restores under War Machines' identity, table for table;
  - a file starting `WMBAK1\n` is refused as not a War Machines backup;
  - a Worked All backup (magic `WABAK1`) is refused;
  - `restore` drops tables in the kit's `dropOrder` order.

  Remove the old `.wmbak` layout tests, noting D3 in the commit. The new tests fail now.
- [X] T021 [US3] In `WM/scripts/`, replace these helpers with the kit's `ops` blocks ([research.md](research.md) R7), and update their importers:
  - `lib/wrangler.ts` (`wranglerRunner`, `wranglerRunnerFor`, `wranglerBinPath`);
  - `lib/cloudflare.ts` (`whoami`, `listD1`, `findD1`, `ensureD1`, `secretNames`, `deployWorker`);
  - `lib/git.ts` (`resolveBase`, `changedFiles`);
  - `lib/manifest.ts` (`renderWranglerConfig`, `isValidCustomDomain`, `productVersion`, `buildId`, with War Machines' paths passed in);
  - `lib/smoke.ts` (`runSmoke`, `waitForVersion`, with `pollVersion` and `printSmoke` kept as War Machines' `SmokeCheck`s or printing);
  - `lib/backup-crypto.ts` (`encryptBackup` and `decryptBackup` with magic `'WMBAK2'`).

  Keep `lib/{args,cli,prompt,provision,qso-sources,geo}.ts`.
- [X] T022 [US3] Replace `WM/scripts/lib/d1.ts` (SQL built as text over `wrangler d1 execute`) with the kit's `openD1`, using bound parameters, `local` and `remote`, in its 9 callers including `scripts/admin.ts`, `backup.ts` and `restore.ts`. `backup.ts` uses `dumpDatabase`, and `restore.ts` uses `restoreBackup` and `dropOrder(db)` instead of its hard-coded `DROP_ORDER`. Keep War Machines' prompts and messages.
- [X] T023 [US3] `WM/scripts/check-migrations.ts`, `check-portability.ts` and `check-rollback-note.ts` become thin wrappers over `migrationProblems`, `scanFiles` (`KIT_RULES` plus War Machines' own rules) and `rollbackNoteProblems`. Each keeps its command line, output and exit codes. `scripts/test/ci-checks.test.ts` stays green.
- [X] T024 [US3] In `WM`:
  - run `npx vitest run --project scripts scripts/test/characterise-ops.test.ts` (unchanged snapshots), `npm run deploy:dry-run`, and `npm run ci:local -- --skip-docker`;
  - `setup` and `doctor` aren't snapshotted. Their check is War Machines' existing script tests, which must pass with changes only to imports: `scripts/test/integration.test.ts` (setup and doctor against the fake account) and `scripts/test/unit.test.ts`;
  - record any new difference as **open**;
  - update `WM/docs/BACKUP_RESTORE.md` (the new layout; take a fresh backup straight after the switch; old backups don't restore) and `docs/OPERATIONS.md` if commands' output changed.

  Commit stage 3 (`feat(011): stage 3, organiser tools on radio-kit`).

**Checkpoint**: stage 3 complete; `npm run deploy:dry-run` matches the snapshot.

---

## Phase 6: User Story 4 — Every stage can be undone; the owner makes the outward steps (P2)

**Goal**: prove rollback, and hand the owner a complete list.
**Independent test**: quickstart §4 and §5.

- [X] T025 [US4] Rollback proof (quickstart §4):
  - in a throwaway worktree (`git -C WM worktree add ../wm-revert-check 011-adopt-radio-kit --detach`, then `npm install`), revert stage 3, then 2, then 1, running `npm run ci:local -- --skip-docker` after each;
  - record the three results in `WM/specs/011-adopt-radio-kit/spec.md` (Rollback), then remove the worktree.

  The branch itself is never reset.
- [X] T026 [US4] Confirm nothing left the computer:
  - in `WM` and `KIT`, `git log origin/main..HEAD --oneline` lists only local commits, and `git status --short` is clean;
  - no tag was created (`git tag --contains HEAD` is empty);
  - nothing deployed (no deploy command run except `--dry-run`).

  Write the owner-steps list into `WM/specs/011-adopt-radio-kit/spec.md` (T002) with the exact commands, and mirror it in `WA/specs/017-war-machines-on-kit/checklists/requirements.md`.

---

## Phase 7: Polish & Cross-Cutting

- [X] T027 [P] In `WM`, update `docs/TRACEABILITY.md` (or run `npm run traceability`) for spec 011 and `docs/ARCHITECTURE.md`, saying which foundations come from the kit, and `README.md`'s development notes (the kit is a sibling folder until released). Commit.
- [X] T028 [P] In `KIT`, update `CHANGELOG.md` Unreleased: the War Machines characterisation fixtures and test. If T021/T022 needed any kit setting, it is listed with its consumer impact. Add a note in `src/auth/identities.ts` that War Machines' backups pass the 6-character magic `WMBAK2` (D3). Kit `npm test` and typecheck pass. Make a local commit.
- [X] T029 In `WA`:
  - mark 001's War Machines tasks in `specs/001-radio-kit-foundations/tasks.md` with what 017 did (T017, T026–T028, T054, T071, T074–T082), leaving T059, T073, T083/T084 and T090 open as owner steps;
  - add a 017 section to `docs/TRACEABILITY.md` (FR-001–FR-017 and SC-001–SC-007 → tests in War Machines and the kit);
  - run Worked All's full gate: `npm run typecheck`, `lint`, `test`, `build`, `check:kit-link`, and `npm run acceptance -- --no-browser`. The acceptance result must be the same as before: AC2 and AC8 are owner gaps.
- [X] T030 Final check:
  - every task is `[X]`;
  - [contracts/differences.md](contracts/differences.md) has no **open** row (or the owner has been asked);
  - War Machines' `git grep -l "packages/adif-parser\|from './callsign\|lib/d1"` finds nothing (SC-001);
  - record the results in `WA/specs/017-war-machines-on-kit/checklists/requirements.md` (Notes).

---

## Dependencies & Execution Order

- **Setup (T001–T002)** comes first. A red War Machines baseline stops the feature.
- **Foundational (T003–T007, stage 0)** comes before any stage. T003 → T004 → T005 and T007;
  T006 is independent.
- **US1 (T008–T012, stage 1)** comes before US2: stage 2's Worker and page use the kit's `ham`.
- **US2 (T013–T019, stage 2):** T013 → T014 → T015 → T016; T017 runs in parallel with T014–T016;
  T018 after T016; T019 last.
- **US3 (T020–T024, stage 3)** comes after US2 (it reverts first).
- **US4 (T025–T026)** comes after all three stages.
- **Polish (T027–T030)** comes last. T027 and T028 run in parallel.

## Parallel examples

- T006 alongside T003–T005 (different files).
- T017 (web plumbing) alongside T014–T016 (Worker).
- T027 (War Machines docs) alongside T028 (kit changelog).

## Implementation Strategy

- **MVP:** Setup, stage 0 and stage 1. War Machines then reads logs with the kit, proven against
  snapshots. That alone removes the most drift-prone copy.
- **Then:** stage 2 (sign-in, web service, uploads), then stage 3 (tools). Each is green and
  committed before the next.
- **Last:** the rollback proof and the owner's list. The owner takes the outward steps.
