---
description: "Task list for 013 Go-Live Readiness"
---

# Tasks: Go-Live Readiness

**Input**: Design documents from `specs/013-go-live-readiness/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/cli.md](contracts/cli.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each test fails before its
implementation.

**Never (FR-010, 009 FR-020)**:
- push, tag (in `../radio-kit`; tags on a *temporary bare copy* are fine), create a repository,
  change a visibility, or set a real secret;
- run setup, deploy or the launch check against a real Cloudflare account;
- call `gh` against GitHub from a test: the `gh` runner is always stubbed;
- commit real logs, a real cty.dat, `.wa/`, `backups/` or `data/private/`;
- print or write a token.

radio-kit changes are local commits only.

**Story order**: Setup → Foundational (reusable doctor and status reads) → US1 launch check →
US2 rehearsal → US3 kit release and switch → US4 runbook → Polish.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Re-run `npx vitest run --project admin-node scripts/ops/doctor.node.test.ts scripts/admin/status.test.ts` and `npm run check:kit-link` unchanged before any change: green. Record the result in `specs/013-go-live-readiness/checklists/requirements.md` (Notes).
- [X] T002 Add npm scripts in `package.json`: `"launch-check": "tsx scripts/launch-check.ts"`, `"rehearse": "playwright test -c playwright.rehearsal.config.ts"`, `"kit:switch": "tsx scripts/ops/switch-kit.ts"`. Confirm `test-results/` is already git-ignored (`.gitignore`). Add `.wrangler/rehearsal-restore` only if outside `.wrangler/` (it isn't, so no change).

---

## Phase 2: Foundational (reuse, no behaviour change; FR-011)

- [X] T003 Refactor `scripts/ops/doctor-checks.ts`: extract the Cloudflare and site checks into exported functions without changing doctor's output:
  - `databaseCheck(c, manifest)`;
  - `migrationsCheck(c, manifest)`;
  - `workerSecretsCheck(c, manifest)`;
  - `siteHealthCheck(c, manifest)`;
  - `siteVersionCheck(c, manifest)`.

  Each returns `Check[]`, and `accountChecks` calls them in the same order. `scripts/ops/doctor.node.test.ts` stays green, unchanged.
- [X] T004 [P] Refactor `scripts/admin/status.ts`: export `listCounts(db, now)`, which returns `{ members: number, invited: number, invitedGroups: string[] }` from `list_periods` open at `now`, and `clubSettings(db)`, which returns `{ clubName: string | null, registrationMode: string | null }` from `settings`. `statusReport` and its text stay unchanged. `scripts/admin/status.test.ts` stays green. Add one test for each new export in `scripts/admin/status.test.ts`.
- [X] T005 Add a read-only Wrangler runner guard in `scripts/ops/launch-checks.ts` (new file): `readOnlyRunner(run)`.
  - **Allowed:** `whoami`, `d1 list`, `d1 info`, `d1 migrations list`, `secret list`.
  - **Anything else:** it throws `Error('launch check: refused write command <cmd>')` before calling `run`.

  Unit-test it in `scripts/ops/launch-check.node.test.ts`.

- [X] T006 Add a test-only clock to the organiser tools (research R2, "The tools' clock"). Create `scripts/lib/clock.ts` exporting `cliNow(env, { remote }): number` (Unix seconds):
  - `WA_TEST_NOW` unset: `Math.floor(Date.now() / 1000)`, as today;
  - set, with a local target: that ISO time; an invalid ISO throws a `UsageError`;
  - set, with `--env remote`: throws a `UsageError` "WA_TEST_NOW is for local test databases only".

  Replace `Math.floor(Date.now() / 1000)` with `cliNow(...)` in `scripts/admin.ts`, `scripts/archive.ts`, `scripts/entrants.ts`, `scripts/refdata.ts`, `scripts/results.ts` and `scripts/scoring.ts`. Test it in `scripts/ops/test-clock.node.test.ts`, covering all four cases. Note it as test-only in `docs/OPERATIONS.md`, in one line by the testing notes.

**Checkpoint**: doctor and status behave as before. The pieces are importable. The tools can run at a test time against local databases only.

---

## Phase 3: User Story 1 - One command says whether the site is ready to launch (Priority: P1) 🎯 MVP

**Goal**: `npm run launch-check` lists every launch condition as ✓, !, ✗ or ?, with fixes, and exits 1 on any blocking ✗ (FR-001–FR-003).

**Independent Test**: a prepared fake-account installation passes. Each condition broken in turn fails or warns with its fix, and nothing is written (SC-001).

### Tests (write first)

- [X] T007 [US1] Write `scripts/ops/launch-check.node.test.ts`. Use `fake-account.ts` with a "prepared" fixture, built with `scripts/admin/test-helpers.ts` where it helps. The fixture has:
  - migrations applied;
  - the synthetic country file imported 3 days before `--at`;
  - members (3) and invited (2, groups SWINDON and ANDOVER) lists;
  - `club.name`;
  - registration mode `lists`;
  - `wae-2027` published;
  - a backup manifest 2 days old in the fake backups folder;
  - `manifest.lastDeploy.bookmark` set;
  - no custom domain;
  - a stubbed `gh` that lists `RADIO_KIT_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

  The test then checks the cases below.
  - (a) The prepared fixture at `--at 2026-12-27T10:00:00Z` gives all ✓ and exit 0.
  - (b) It breaks each condition alone and expects the status, blocking flag and `fix:` text:
    1. site down;
    2. version mismatch;
    3. database missing;
    4. a migration pending;
    5. `IP_HASH_SALT` missing;
    6. no country file (✗) and a country file 45 days old (!);
    7. empty members list in `lists` mode (✗) and empty invited list (!);
    8. no club name (✗);
    9. `wae-2027` missing (✗) and draft (✗, fix `npm run admin -- contest publish wae-2027`);
    10. published at `--at 2027-01-02` (✗, must be open);
    11. no backup (✗) and a backup 8 days old (✗, fix `npm run backup`);
    12. no bookmark (!, fix `npm run deploy`);
    13. a custom domain that doesn't answer: ! before the start, ✗ after;
    14. `gh` missing or no remote (?, fix `docs/CI.md#secrets-and-variables`);
    15. `RADIO_KIT_TOKEN` absent from the `gh` list (✗).
  - (c) `--contest bingo-e2e-2027` checks that contest instead (FR-003).
  - (d) Read only: the database is wrapped by `readOnlyDb` and the runner by `readOnlyRunner`. The fake account's call log has no `d1 execute`, `migrations apply`, `secret put` or `deploy`, and the fake folder's files are byte-identical before and after.
  - (e) `--json` matches data-model "Launch check result".
  - (f) Usage errors exit 2.
  - (g) Output never contains a secret value: the fake account's secret values are seeded with a sentinel `SENTINEL-SECRET` that must not appear.
- [X] T008 [P] [US1] Add a `--local` case to `scripts/ops/launch-check.node.test.ts`. It uses `openLocalDb` over a fresh migrated local database and expects:
  - no Cloudflare or `gh` calls recorded;
  - ✗ for the country file, members list, contest and backup;
  - the GitHub line skipped ("--local: not checked").

### Implementation

- [X] T009 [US1] Implement `launchCheck(c: OpsContext & { gh?: GhRunner; backups(): BackupSeen[] }, argv)` in `scripts/ops/launch-checks.ts`.
  - **Arguments:** `--contest` (default `wae-2027`), `--local`, `--json`, `--at` (renamed from `--now`, which the shared option parser treats as a flag without a value).
  - **Order and sections:** the 16 conditions in data-model order, in the sections Site, Cloudflare, Season, Safety and GitHub.
  - **Reuse:** the T003 checks; `statusReport` for the country file, contests and last backup; T004's `listCounts` and `clubSettings`.
  - **Thresholds:** backup `> 7` days is a blocking fail; country file `> 30` days is a warn, and none is a fail.
  - **Contest state:** before `starts_at`, `published` or `open` is ok; at or after it, only `open` is ok; draft or missing is a fail.
  - **Dates:** always a warn line asking the organiser to confirm them against D1.
  - **Domain:** fetch `https://<domain>/api/v1/health`. On failure it is a warn before the start and a fail after. Without a domain, the line is ✓ "workers.dev address in use (domain optional, D8)".
  - **GitHub:** a `gh secret list` name parse. It gives ? when `gh` is missing or there is no `origin` remote, and ✗ when an expected name is missing.
  - **Printing:** ✓, !, ✗ and ?, then `fix:` lines, then a summary: "N blocking problem(s). Not ready to launch." or "Ready to launch."
  - **Exit:** 1 on any blocking fail.
  - **Wrapping:** the database always goes through `readOnlyDb` and the runner through `readOnlyRunner`.
- [X] T010 [US1] Add `GhRunner` in `scripts/ops/launch-checks.ts`:
  - `secretNames(): Promise<string[] | null>`, through `gh secret list --json name`, which returns names only;
  - `hasRemote(): boolean`, through `git remote get-url origin`.

  The node implementation goes in `scripts/ops/node-context.ts`. Tests always inject a stub.
- [X] T011 [US1] Create the entry point `scripts/launch-check.ts`. It uses `nodeContext` and `listBackups(BACKUP_DIR)` from `scripts/admin.ts` (export it if it's private; don't copy it), plus `runIfMain`. Then `npm run launch-check -- --local` against `npm run dev -- --setup-only` prints the expected ✗ lines (quickstart §1).
- [X] T012 [US1] Document `launch-check` in `docs/OPERATIONS.md`: a "Before the season opens" section with the command, what each line means, the 7-day backup rule, and its relation to `admin status` and `doctor`. Add it to `scripts/admin/help.ts`'s pointer list if that list names ops commands.

**Checkpoint**: US1 passes on its own (quickstart §1).

---

## Phase 4: User Story 2 - A whole season, rehearsed on a local installation (Priority: P1)

**Goal**: `npm run rehearse` runs the twelve steps on a fresh local installation with a step report (FR-004–FR-006).

**Independent Test**: from scratch, all twelve steps pass in under 10 minutes. The rebuild reports no difference. The restore digests are identical (SC-002, SC-003).

- [X] T013 [US2] Generalise `cli()` and `sql()` in `tests/e2e/helpers.ts` to read the config and state folder from `process.env.WA_E2E_CONFIG` and `WA_E2E_STATE`, defaulting to today's e2e values, so the main e2e suite is unchanged. Add `cliAt(tool, args, nowIso)`, which runs the tool with `WA_TEST_NOW=<nowIso>` in its environment (T006).
- [X] T014 [P] [US2] Create `playwright.rehearsal.config.ts`:
  - `testDir: 'tests/rehearsal'`;
  - one project, `desktop-chromium`;
  - `workers: 1`, `fullyParallel: false`, `timeout: 600_000`;
  - `webServer` `tsx scripts/e2e-server.ts --port 8790` with `reuseExistingServer: false`;
  - `use.baseURL` `http://127.0.0.1:8790`;
  - env `WA_E2E_STATE=.wrangler/e2e-state-8790` and the e2e config for the helpers.

  The main `playwright.config.ts` (`testDir: 'tests/e2e'`) doesn't pick up `tests/rehearsal/`, so it stays unchanged.
- [X] T015 [P] [US2] Create `tests/rehearsal/report.ts`:
  - `step(n, name, fn)` records `{ n, name, outcome, ms, expected?, actual? }`. An `expect` failure fills `expected` and `actual` from the assertion's message.
  - After a failure, it marks the remaining steps `not run` and rethrows.
  - `writeReport()` writes `test-results/rehearsal/report.json` and `report.md`: a header with the start and finish times, `totalMs`, and the deviations from research R2 (the local install instead of setup; a backup without a passphrase); then a table of the steps.
  - `REHEARSAL_BREAK=<n>` makes step n's final expectation deliberately wrong.
- [X] T016 [US2] Create the synthetic inputs in `tests/rehearsal/fixtures/`:
  - `members.csv` (4 calls);
  - `invited-swindon.txt` and `invited-andover.txt` (1 call each);
  - six small ADIF logs, made with `npm run make-test-log` or written by hand with calls valid for radio-kit (no call ending in a digit). Dates are in 2027, and there is one QSO dated after 2027-11-30 to prove it's outside the period.
  - `README.md` stating that every callsign is synthetic and the expected leader per board, worked out by hand.
- [X] T017 [US2] Write `tests/rehearsal/season.spec.ts` (serial, `test.describe.configure({ mode: 'serial' })`). There are twelve `step()` calls (research R2 table):
  1. The site answers and the club name is set.
  2. `refdata -- members sync --file` and `refdata -- list import invited --group …` give the counts.
  3. `admin -- contest draft` then `contest publish` for `contests/presets/wae-2027.json` gives the status `published`.
  4. `results -- advance` at 2027-01-01T00:00:00Z gives `open`, and the home page links "Enter Worked All Europe 2027".
  5. Six entrants register, enter and upload through the site with `useClock` in February 2027; uploads are accepted.
  6. The leaderboards show the hand-computed leaders per board, and one entrant page shows their score.
  7. `refdata -- country import packages/refdata/test/fixtures/cty-newer.dat`, then `scoring -- step` repeated (under the test clock) until `scoring -- requests` shows none outstanding, gives the changed score the fixture README predicts.
  8. `results -- advance` at 2027-12-05T00:00:01Z gives closed, and an upload attempt is refused with the closed message.
  9. `results -- adjust` (one penalty, with a reason), then `results -- awards` (preview), gives the expected places.
  10. `results -- finalise wae-2027 --reason … --yes` gives final results on the results page.
  11. Every winner's certificate route answers 200 with their callsign.
  12. `scoring -- rebuild --all` (dry run) reports no difference. Then `npm run admin -- backup --out <temp dir>` (never the default `data/private/backups`, which the launch check and admin status read), then `npm run admin -- restore --file <that backup>` into a fresh `.wrangler/rehearsal-restore` (the restore's `persistTo`), and SHA-256 digests of the ordered rows of contacts, scores, results, awards and certificates are equal in both databases.

  `afterAll` calls `writeReport()`.
- [X] T018 [US2] Run `npm run rehearse` and fix what it finds: in the spec or fixtures, or as a real product bug with its own regression test in the owning test file. Record the duration, which must be under 10 minutes, in `specs/013-go-live-readiness/checklists/requirements.md`. Run it once with `REHEARSAL_BREAK=6` and check that the report names step 6 with its expected and actual results, and steps 7–12 as "not run".
- [X] T019 [US2] In CI, add a step `npm run rehearse` after `npm run test:e2e` in `.github/workflows/ci.yml`'s e2e job, and upload `test-results/rehearsal/` as an artifact on failure. Extend `scripts/ops/workflow-rules.ts` and `scripts/ops/workflows.node.test.ts` so that `check:workflows` requires the rehearse step. `npm run check:workflows` stays green.
- [X] T020 [P] [US2] Document `npm run rehearse` in `docs/OPERATIONS.md` (when to run it: before each season and after any big change; where the report is) and the testing section of `README.md` (there is no `docs/TESTING.md`).

**Checkpoint**: US2 passes on its own (quickstart §2).

---

## Phase 5: User Story 3 - radio-kit's first release, ready for the owner to tag (Priority: P2)

**Goal**: the kit is prepared for 0.1.0 with a release check, and Worked All has a tested `kit:switch` (FR-007, FR-008).

**Independent Test**: the kit's `release:check` passes. `kit:switch` against a bare stand-in refuses a missing tag, switches to a present one, and restores both files on failure (SC-005).

### radio-kit (`../radio-kit`, local commits only)

- [X] T021 [P] [US3] Write `../radio-kit/test/release-check.test.ts`, running against temporary git repositories. It checks:
  - a version of `0.1.0-dev` fails ("pre-release");
  - a missing changelog heading fails;
  - a dirty tree fails;
  - an existing local tag `v0.1.0` fails ("already tagged");
  - the prepared case passes and prints the four owner steps of contracts/cli.md;
  - `--skip-tests` skips typecheck and tests.
- [X] T022 [US3] Implement `../radio-kit/scripts/release-check.ts`: an exported `releaseCheck(root, { runTests })` plus a CLI wrapper. Add `"release:check": "tsx scripts/release-check.ts"` to `../radio-kit/package.json` (check `tsx` is a devDependency; add it if not). It never runs `git push` or `git tag`.
- [X] T023 [US3] Prepare 0.1.0 in `../radio-kit`:
  - `package.json` version `0.1.0`;
  - `CHANGELOG.md`: `## Unreleased` becomes `## 0.1.0 — <today>`, with a new empty `## Unreleased` above it and a "Known gaps" line ("no ESLint config yet");
  - `package-lock.json` version updated by `npm install --package-lock-only`.

  Run `npm run release:check` until it is all ✓. Commit locally: `release: 0.1.0 (prepared; tag pending owner)`. **No push, no tag.**

### Worked All

- [X] T024 [P] [US3] Write `scripts/ops/switch-kit.node.test.ts`. It creates a temporary bare repository from `../radio-kit`'s HEAD (`git clone --bare`) and tags `v0.1.0` *in the bare copy only*. A temporary copy of `package.json` and `package-lock.json` lives in a temp folder. `npm install` is an injected runner. It checks:
  - (a) `--tag v9.9.9` gives `✗ tag v9.9.9 not found in <repo>`, exit 1, and both files byte-identical;
  - (b) `--tag v0.1.0 --repo <bare>` sets the dependency to `git+file://<bare>#v0.1.0`, calls the installer once, and exits 0; afterwards `kitLinkProblem(new, old)` reports the reverse switch;
  - (c) without `--repo`, the dependency written is `github:m1dst/radio-kit#v0.1.0` (stubbed `ls-remote`);
  - (d) an installer failure restores both files byte for byte, with exit 1;
  - (e) with `RADIO_KIT_TOKEN=SENTINEL-TOKEN`, the sentinel appears in no output line and in no recorded argv; it is passed only through `GIT_CONFIG_*` env;
  - (f) an authentication failure from `ls-remote` gives the "set RADIO_KIT_TOKEN" message, with nothing changed;
  - (g) bad arguments exit 2.
- [X] T025 [US3] Implement `scripts/ops/switch-kit.ts` per research R4 and contracts/cli.md:
  - **Resolve:** `git ls-remote --tags <repo> refs/tags/<tag>` through `execFile` with the token in `GIT_CONFIG_COUNT`/`KEY_0`/`VALUE_0` env.
  - **Switch:** keep both files in memory, rewrite the dependency, run the installer, and restore on failure.
  - **Scrub:** replace the token with `***` in any stderr it shows.
  - **Finish:** a `kitLinkProblem` self-check, then the next steps.
  - **Entry:** `runIfMain`.
- [X] T026 [US3] Run quickstart §3 once in a throwaway worktree: `git worktree add`, the bare stand-in, `npm run kit:switch`, `npm test`, then a `v9.9.9` refusal. Remove the worktree. Record the outcome (tests passed, durations) in `specs/013-go-live-readiness/checklists/requirements.md`. The main checkout's `package.json` keeps `file:../radio-kit`.
- [X] T027 [P] [US3] Docs:
  - `docs/CI.md`: "Adopting a kit release" with `kit:switch`, the token, and why check:kit-link then refuses going back;
  - `docs/INSTALL.md#radio-kit-access`: mention `kit:switch`;
  - `docs/decisions/0020-kit-release-and-switch.md` (ADR): 0.1.0 as the first version, the switch path, and the exception it closes.

**Checkpoint**: US3 passes on its own (quickstart §3).

---

## Phase 6: User Story 4 - The owner's launch runbook (Priority: P2)

**Goal**: `docs/LAUNCH.md`, dated steps to 1 January, each with its six fields (FR-009).

**Independent Test**: the runbook test passes: every field, ordered dates, commands that exist, approvals, and OPERATIONS follow-ups covered (SC-004).

- [X] T028 [P] [US4] Write `scripts/ops/launch-runbook.node.test.ts` per research R5. It parses `docs/LAUNCH.md`'s `### N. Title` steps and checks:
  - each has **When**, **Who**, **Approval**, **Command**, **Done when** and **Undo**;
  - **When** is `by YYYY-MM-DD` (non-decreasing, ≤ 2026-12-31) or `after launch` (only after the dated steps);
  - **Who** is in {owner, organiser, maintainer};
  - commands matching `git push|git tag|gh repo|gh secret|wrangler secret|npm run setup|npm run deploy|npm run launch-check(?!.*--local)|kit:switch` have Approval starting `owner approval`;
  - every `npm run <script>` exists in `package.json`, and every `npm run admin -- …` routes through `route()` (as `scripts/admin/runbook.test.ts`);
  - every `npm run <script>` run in `../radio-kit` exists in its `package.json`, when that folder exists;
  - each "Follow-ups for the owner" bullet in `docs/OPERATIONS.md` is covered, through a keyword table (War Machines; tagged release; push and `RADIO_KIT_TOKEN`; other clubs; `npm run setup` and Deploy secrets). An unmatched bullet fails, naming it.
- [X] T029 [US4] Write `docs/LAUNCH.md` per research R5's order. Steps:
  1. **Run the rehearsal** (maintainer, `npm run rehearse`).
  2. **radio-kit release check** (maintainer, `npm run release:check` in `../radio-kit`).
  3. **Create the Worked All repository** (owner approval: `gh repo create m1dst/worked-all --private --source . --push`, or the web UI; undo `gh repo delete`).
  4. **Push radio-kit** (owner approval).
  5. **Tag v0.1.0 and push the tag** (owner approval; undo: delete the tag locally and remotely, before anyone has adopted it).
  6. **Add `RADIO_KIT_TOKEN`** (owner approval: `gh secret set RADIO_KIT_TOKEN`, value typed at the prompt).
  7. **`npm run kit:switch -- --tag v0.1.0`**, then tests, commit and push (owner approval).
  8. **CI green** (done when both workflows pass).
  9. **`npm run setup` against SDARC's account**, with or without `workedall.sdarc.net` (owner approval; undo per docs/INSTALL.md).
  10. **Deploy secrets and variables** (owner approval, docs/CI.md).
  11. **First deploy** (`npm run deploy`, owner approval; undo: the rollback lines it prints).
  12. **Import the real country file** (`npm run refdata -- country import …`, organiser, against the real installation, owner approval).
  13. **Members and invited lists** (organiser, owner approval).
  14. **Club name and registration mode** (`npm run entrants -- settings club-name …`, `registration mode lists`).
  15. **Register and publish WAE 2027** (`npm run admin -- contest draft` then `publish`).
  16. **Backup** (`npm run backup`).
  17. **`npm run launch-check`**, all ✓ (owner approval).
  18. **Announce** (owner, no command).
  19. **After launch:** War Machines and the kit.
  20. **After launch:** make the kit public for other clubs (009 FR-016a).

  Each step has "Done when" and "Undo". Each command uses the exact options from the tools' help (check `--env remote` and `--config` forms against `docs/OPERATIONS.md`).
- [X] T030 [US4] Update `docs/OPERATIONS.md`'s "Follow-ups for the owner" to open with "The dated launch steps are in [LAUNCH.md](LAUNCH.md)." Keep the bullets: the test reads them. Link LAUNCH.md from `README.md`.

**Checkpoint**: US4 passes on its own (quickstart §4).

---

## Phase 7: Polish & cross-cutting

- [X] T031 [P] `docs/TRACEABILITY.md`: add a "013 go-live readiness" section mapping FR-001–FR-011 and SC-001–SC-006 to their test files and recorded runs (T018, T026).
- [X] T032 [P] Run `npm run check:portability`. SDARC-specific values (`workedall.sdarc.net`, `m1dst`) may appear only where the scan's rules allow: docs, LAUNCH.md and the defaults in `switch-kit.ts`. Adjust the rules (`scripts/ops/rules.ts` PORTABILITY) only if a legitimate default is flagged, with a comment saying why.
- [X] T033 Run the gate (quickstart §5):
  - `npm run typecheck`, `lint`, `format:check` (format only new and clean-at-HEAD files), `npm test`, `build`;
  - `check:workflows`, `check:portability`, `check:kit-link`;
  - `test:e2e` (the main suite unchanged: 73 passed, 3 skipped), `rehearse`;
  - in `../radio-kit`: `npm run typecheck && npm test && npm run release:check`.

  `git status` in both repositories shows only intended files, with nothing under `.wa/`, `backups/` or `data/private/`. No push and no tag.
- [X] T034 Update `README.md`'s status note (013: launch check, rehearsal, kit 0.1.0 prepared, LAUNCH.md) and `specs/013-go-live-readiness/checklists/requirements.md`'s Notes with the gate results.

---

## Dependencies & execution order

- **Setup (T001–T002)** comes before everything.
- **Foundational (T003–T006):** T003–T005 block US1; T006 (the test clock) blocks US2. US3 and US4 don't depend on it.
- **US1 (T007–T012):** T007 and T008 come before T009–T011.
- **US2 (T013–T020):** T013–T016 come before T017, then T018, then T019. US2 uses no US1 code.
- **US3 (T021–T027):** the kit side (T021 → T022 → T023) and the Worked All side (T024 → T025 → T026) are independent, except that T026 uses T023's prepared kit and T024 clones the kit's HEAD.
- **US4 (T028–T030)** needs the scripts from T002 to exist (`launch-check`, `rehearse`, `kit:switch`) and `release:check` (T022) for its command checks. Write the test first. It passes once those exist.
- **Polish** comes last.

## Parallel examples

- After Setup: T003, T004 and T006 (different files).
- US1: T007 and T008 are the same file, so they run sequentially. T012 runs alongside T009–T011.
- US2: T014, T015 and T016 together. T020 alongside T017.
- US3: T021 (kit) alongside T024 (Worked All). T027 alongside either.
- Across stories: US2, US3 and US4's tests can be written alongside US1's implementation.

## Implementation strategy

1. **MVP = US1.** The launch check alone already protects the first day.
2. **US2** then proves the season end to end, and any bug it finds is fixed before launch.
3. **US3** and **US4** prepare the owner's outward steps. They are complete when the owner can
   follow LAUNCH.md step by step. Every outward step stays the owner's.
