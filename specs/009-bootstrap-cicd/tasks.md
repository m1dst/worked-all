---
description: "Task list for 009 Bootstrap and CI/CD"
---

# Tasks: Bootstrap and CI/CD

**Input**: Design documents from `specs/009-bootstrap-cicd/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green.

**Paths**:
- Paths are relative to the Worked All repository root, except `radio-kit:` paths, which are in
  `L:\Projects\Radio\SDARC\radio-kit`.
- radio-kit changes are committed there locally, with no push, tag or release (memory:
  radio-kit-repo-private).
- War Machines (`L:\Projects\Radio\SDARC\WarMachines`) is read only. Its scripts are the
  reference for R1.

**Never** (FR-020, constitution II and VII):
- deploy to a real Cloudflare account, sign in to one from a test, or create or change a GitHub
  repository, its secrets or its workflows;
- commit generated configs, `.wa/`, tokens, secrets or anything under `data/private/`.

Setup, deploy and doctor are tested with a scripted fake account (a `WranglerRunner` plus a fake
`fetch`), local D1 databases and `--dry-run`.

**Story order**: Foundation → US3 checks (P1) → US1 (P1) → US2 (P1) → US4 (P2) → US3 workflows
(P1) → US5 (P2) → US6 (P3). The checks come first because the workflows run them; the workflows
come after the commands because Deploy runs `npm run deploy -- --ci`.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 In `package.json`, add the scripts `setup` (`tsx scripts/setup.ts`), `deploy` (`tsx scripts/deploy.ts`), `doctor` (`tsx scripts/doctor.ts`), `check:migrations`, `check:portability`, `check:rollback-note`, `check:kit-link` and `check:workflows` (`tsx scripts/ops/check-*.ts`). In `vitest.config.ts`:
  - add `scripts/ops/**/*.test.ts` to the `worker` project (excluding `*.node.test.ts`);
  - add `scripts/ops/**/*.node.test.ts` to `admin-node`.

  In `scripts/tsconfig.json`, add `ops/*.ts` (tests and fakes excluded). Confirm `.wa/`, `/wrangler.jsonc` and `/wrangler.*.generated.jsonc` are git-ignored (`git check-ignore`).

---

## Phase 2: Foundational (blocks every story)

- [X] T002 [P] radio-kit: in `radio-kit:src/ops/wrangler-runner.test.ts`, test that `WranglerRunner` takes an optional `{ stdin?: string; env?: Record<string, string> }` and that the default runner writes `stdin` to the child and passes `env` (checked with a tiny Node script in place of Wrangler). Implement it in `src/ops/wrangler-runner.ts`, keeping 008's tests green.
- [X] T003 [P] radio-kit: write `radio-kit:src/ops/config-render.test.ts`:
  - `renderWranglerConfig(template, values)` replaces every placeholder;
  - it adds `"account_id"` only when given, and a `routes` line with `custom_domain: true` only for a valid hostname (not `*.workers.dev`);
  - it refuses a value outside `^[\w.:/,@-]*$` and any placeholder left unrendered;
  - comment lines are dropped and a "generated, do not commit" header is added.
- [X] T004 radio-kit: implement `src/ops/config-render.ts` (data-model "wrangler.jsonc.example") and export it (T003 green)
- [X] T005 Write `wrangler.jsonc.example` (data-model placeholders: assets with `run_worker_first: ["/api/*"]`, the cron `*/5 * * * *`, the D1 binding with `migrations_dir: "migrations"`, vars `ENVIRONMENT`, `INSTALLATION_ID`, `APP_VERSION`, `BUILD_ID`, `COUNTRY_FILE_URL`, `MEMBERS_CSV_COLUMN`, `DEV_ALLOWED_ORIGINS`) and `scripts/ops/product.ts` (Worked All's render values for production, development and test). Write `scripts/ops/product.node.test.ts`:
  - each rendered config is read by Wrangler's `experimental_readRawConfig` with the right binding, crons, assets and vars;
  - none has a placeholder left;
  - the production config's database id comes from the input.

  Switch `scripts/lib/local-site.ts` `writeLocalConfig` to render from the template (`npm run dev -- --setup-only` and the e2e server still work).
- [X] T006 [P] Write `apps/worker/test/health.test.ts`:
  - `GET /api/v1/health` → 200 `{ ok: true }`, and 503 `{ ok: false }` when the database query throws (a failing DB binding);
  - `GET /api/v1/version` → `{ version, build }` from `APP_VERSION`/`BUILD_ID`, or `{ version: "dev", build: null }` when unset;
  - both send `Cache-Control: no-store`;
  - the health endpoint makes exactly one query.
- [X] T007 Implement `apps/worker/src/http/routes/health.ts`, add `APP_VERSION` and `BUILD_ID` to `apps/worker/src/env.ts`, register the routes in `apps/worker/src/http/app.ts` (T006 green)

---

## Phase 3: User Story 3, part 1 - The checks (P1)

**Goal**: the migration, portability, rollback-note and kit-link checks, in the kit and for Worked All.

**Independent test**: seeded violations in a temporary repository fail the matching check; this repository passes.

- [X] T008 [P] [US3] radio-kit: write `radio-kit:src/ops/git.test.ts` and `checks/migrations.test.ts` in a temporary git repository:
  - `resolveBase` returns null for an unknown commit;
  - `changedFiles` lists added, modified, deleted and renamed paths;
  - `migrationProblems` reports:
    - a bad name;
    - a gap in numbering;
    - a destructive statement in a migration added since the base without `-- allow-destructive: <reason>` (files in `reviewed` are skipped when there's no base);
    - a modified, deleted or renamed existing migration;
    - a migration set that fails to apply to a fresh local D1, or leaves a `PRAGMA foreign_key_check` row.
- [X] T009 [P] [US3] radio-kit: write `radio-kit:src/ops/checks/portability.test.ts`:
  - `KIT_RULES` find a Cloudflare API token or account id assignment, an `account_id` value, a real `database_id`, a `*.workers.dev` host, a private key and a GitHub token;
  - the all-zero id and `{{…}}` placeholders are allowed;
  - forbidden-file patterns are product-supplied;
  - excerpts are redacted (the first 4 characters and the length);
  - product rules add to the kit's.
- [X] T010 [P] [US3] radio-kit: write `radio-kit:src/ops/checks/rollback-note.test.ts`. `rollbackNoteProblems({ changed, body, watched })` passes when no watched path changed, or the body has a "Rollback" heading or line, and fails otherwise, naming the paths.
- [X] T011 [US3] radio-kit: implement `src/ops/git.ts` and `src/ops/checks/{migrations,portability,rollback-note}.ts`, and export them (T008–T010 green)
- [X] T012 [P] [US3] Write `scripts/ops/checks.node.test.ts`:
  - **Worked All's portability rules (research R10) flag:**
    - a workers.dev host anywhere;
    - `sdarc.net` outside `*.md`;
    - a `MEMBERS_CSV_URL` value;
    - a `.dat` file outside `contests/presets/__fixtures__/` and `packages/refdata/test/fixtures/`;
    - every forbidden file (`wrangler.jsonc`, `wrangler.*.generated.jsonc`, `.wa/…`, `.dev.vars`, `.env`, `data/private/…`, `backups/…`, `*.wabak`).
  - **`check-kit-link`** fails when the base's `package.json` has `github:m1dst/radio-kit#v…` and HEAD has `file:…`, and passes otherwise.
  - **`migrations/.reviewed`** lists `0001`–`0006`.
  - **This repository** passes `check:portability` and `check:migrations`.
  - **Cross-platform guard (FR-019)**, over `scripts/**/*.ts` and `package.json` scripts: fails on `shell: true` in a spawn or exec, path joins built with a literal `/` or `\\` around a variable instead of `node:path`, POSIX-only commands in package scripts (`rm -rf`, `cp `, `mv `, `cat `, `export X=`, `&&`-chained env assignments), and `process.platform` branches without a Windows case. Seeded fixtures for each fail; this repository passes.
- [X] T013 [US3] Implement `scripts/ops/check-{migrations,portability,rollback-note,kit-link}.ts` (thin wrappers with Worked All's rules; the rollback note reads `PR_BODY` and `--base`) and `migrations/.reviewed`, and fix anything the checks find in the repository (T012 green)

---

## Phase 4: User Story 1 - A club installs its own Worked All (P1) 🎯 MVP

**Goal**: `npm run setup`, twelve idempotent steps (research R4).

**Independent test**: a fake account and a local database: install, re-run (nothing changes), interrupted and resumed.

- [X] T014 [P] [US1] radio-kit: write `radio-kit:src/ops/cloudflare.test.ts` with fake runners:
  - **`whoami`:** parses accounts, and reports not signed in with Wrangler's message (never a token).
  - **`ensureD1`:** creates only when missing.
  - **`secretNames`:** null when the Worker doesn't exist.
  - **`putSecret`:** the value goes on stdin and never in the arguments.
  - **`deployWorker`:**
    - passes missing secrets through a temporary file with mode 0600, deleted afterwards (also when the deploy fails);
    - returns the workers.dev address;
    - turns "register a workers.dev subdomain" into a plain instruction;
    - turns Cloudflare's Worker (script) limit error into a typed error naming the limit.
  - **`timeTravelBookmark`:** returns null when the info call fails.
- [X] T015 [US1] radio-kit: implement `src/ops/cloudflare.ts` and export it (T014 green)
- [X] T016 [P] [US1] Write `scripts/ops/fake-account.ts`, a scripted fake Cloudflare for tests:
  - a `WranglerRunner` answering `whoami`, `d1 list|create`, `d1 migrations apply --remote` (applied to a local D1 through `openD1`), `secret list|put`, `deploy` (records secrets by name only), `d1 time-travel info` and `rollback`;
  - a fake `fetch` for the site (health, version, home, `/api/v1/config`);
  - it records every call so tests can assert order;
  - it can be told to fail at a named step.
- [X] T017 [P] [US1] Write `scripts/ops/setup.node.test.ts` over the fake account:
  - **A fresh install with every option** runs the twelve steps in order:
    - database created;
    - migrations applied;
    - settings stored;
    - country file imported (from `--country-file` with the synthetic file allowed only in tests, through an injected guard);
    - the first contest registered as a draft;
    - salt uploaded once;
    - deployed;
    - smoke passed.
  - **Its outputs:** the manifest has no secret values; `wrangler.jsonc` is rendered.
  - **`--yes` without a club name:** exits 2 naming it.
  - **A second run (SC-002):** every step says kept; settings, rows and secret names are unchanged, and no create or put call was made.
  - **`--update-settings`:** changes the club name.
  - **A failure at the country step**, then a re-run, completes without duplicates.
  - **A database with another product's migrations** is refused before any write.
  - **An account with 10 databases** is refused before creating.
  - **The Worker limit:** the fake account fails `deploy` with the script-limit error; setup exits 1 with a plain message naming the limit, the database is kept, and a re-run after the fake allows it completes.
  - **No kit (FR-015):** with the kit resolver injected to fail, setup exits 1 naming `docs/INSTALL.md#radio-kit-access`, with no runner call.
  - **Secret-valued options** (contracts/cli.md "on prompt"): the Turnstile secret (with `--turnstile-site-key`), `--members-csv-url` and `--invited-csv-urls` read `TURNSTILE_SECRET_KEY`, `MEMBERS_CSV_URL` and `INVITED_CSV_URLS` from the environment (or the hidden prompt); a value given on the command line is refused with exit 2; each is uploaded with `putSecret` on stdin.
  - **A custom domain** renders the route.
  - **The output never contains a secret value (SC-005).**
- [X] T018 [US1] Implement `scripts/ops/installation.ts` (manifest read and write, id rules), `scripts/ops/kit-present.ts` (the radio-kit check shared by setup, deploy and doctor, research R9) and `scripts/ops/setup-steps.ts` (research R4). Steps take a context: runner, `openD1` factory, prompts, clock, files, fetch (T017 green)
- [X] T019 [US1] Implement `scripts/setup.ts`:
  - options per contracts/cli.md;
  - readline prompts, hidden for secret values;
  - `wrangler login` when not signed in and interactive;
  - `isMain`;
  - prints the address and next steps.

---

## Phase 5: User Story 2 - Update the club's site (P1)

**Goal**: `npm run deploy`, non-interactive, bookmark first, smoke after (research R5).

**Independent test**: over the fake account (order, failures, `--ci`), and `--dry-run` for real with no account.

- [X] T020 [P] [US2] radio-kit: write `radio-kit:src/ops/version.test.ts` and `smoke.test.ts`:
  - **`productVersion`:** `major.minor.<commit count>`; overridden by the env var; the package version when there's no git.
  - **`buildId`:** a short sha plus the minute.
  - **`waitForVersion`:** needs N reads in a row (any other answer resets the count); returns the last version seen on timeout (fake fetch, sleep and clock).
  - **`runSmoke`:** runs the product's checks and reports each.
- [X] T021 [US2] radio-kit: implement `src/ops/version.ts` and `src/ops/smoke.ts`, and export them (T020 green)
- [X] T022 [P] [US2] Write `scripts/ops/deploy.node.test.ts` over the fake account:
  - **The order:** resolve, find the database, render, bookmark, migrate, build, deploy, smoke, manifest's `lastDeploy`. The bookmark always comes before migrations.
  - **Secrets:** only the missing ones are uploaded.
  - **`--ci`:** with any of `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` or `WA_INSTALLATION_ID` missing, exits 2 naming it; the manifest is ignored.
  - **No database:** stops before any write and suggests setup.
  - **No kit:** exits 1 naming `docs/INSTALL.md#radio-kit-access`, with no runner call.
  - **A migration failure:** nothing is published, and the bookmark and the restore line are printed.
  - **A smoke failure:** exit 1 with the "Rollback:" lines.
  - **`--dry-run`:** really builds and runs `wrangler deploy --dry-run` with no account and no runner account calls.
- [X] T023 [US2] Implement `scripts/ops/deploy-steps.ts` and `scripts/deploy.ts`. The build reuses the SPA build and `scripts/check-bundle.ts`. In CI, a job summary goes to `$GITHUB_STEP_SUMMARY` (T022 green)

---

## Phase 6: User Story 4 - Diagnose an installation (P2)

- [X] T024 [P] [US4] Write `scripts/ops/doctor.node.test.ts` over the fake account:
  - **A healthy installation:** all `✓`, exit 0.
  - **Each problem gives `✗` with its fix, and exit 1:**
    - a missing `IP_HASH_SALT`;
    - pending migrations;
    - a site not answering;
    - a version different from the manifest's last deploy.
  - **Free plan:** with the fake account's `usage_daily` showing today's writes, the Free plan section prints the rows written against 100,000 and the database size; at 80% or more it shows `!` with advice (exit unchanged).
  - **No kit:** exits 1 naming `docs/INSTALL.md#radio-kit-access`.
  - **`--local`:** no account calls.
  - **`--json`:** the shape is right.
  - **Secret values** never appear (only `secret list` is called).
- [X] T025 [US4] Implement `scripts/ops/doctor-checks.ts` (research R7) and `scripts/doctor.ts` (T024 green)

---

## Phase 7: User Story 3, part 2 - Workflows (P1)

**Goal**: CI and Deploy (contracts/workflows.md), checked by tests.

- [X] T026 [P] [US3] Write `scripts/ops/workflows.node.test.ts` (reads both files; rules in `scripts/ops/workflow-rules.ts`):
  - **Actions:** every `uses:` is pinned to a 40-character hash with a version comment.
  - **Permissions and triggers:**
    - top-level `permissions: contents: read`, with no `write` anywhere;
    - no `pull_request_target`;
    - CI triggers on `pull_request` and `push` to `main`.
  - **CI jobs:**
    - `validate` runs lint, typecheck, test, build, the four checks plus `check:workflows`, the rollback note on pull requests, and `npm audit --audit-level=high`;
    - `e2e` runs Playwright.
  - **Deploy:**
    - its `preflight` condition has the push, success, `head_repository.full_name == github.repository` and `workflow_dispatch`-on-main parts;
    - the "not configured" path emits a `::notice::` and succeeds;
    - the deploy job runs `npm run deploy -- --ci` with `persist-credentials: false`;
    - `CLOUDFLARE_*` secrets appear only in the deploy job.
- [X] T027 [US3] Write `.github/workflows/ci.yml` and `.github/workflows/deploy.yml`. Pin to the same action versions and hashes War Machines uses (read from its workflows). Write `scripts/ops/check-workflows.ts`, which runs the same assertions for `npm run check:workflows` (T026 green)

---

## Phase 8: User Story 5 - The private kit (P2)

- [X] T028 [P] [US5] Extend `scripts/ops/workflows.node.test.ts`. In every job that runs `npm ci`, a kit step comes first:
  - a guard that fails with "RADIO_KIT_TOKEN is not set: see docs/INSTALL.md#radio-kit-access" when the secret is empty, adding that a fork's pull request gets no secrets and can be checked only once the kit is public, or from a branch in the main repository;
  - `actions/checkout` of `m1dst/radio-kit` with `token: ${{ secrets.RADIO_KIT_TOKEN }}`, `ref: ${{ vars.RADIO_KIT_REF || 'main' }}` and `persist-credentials: false`, then a move to `../radio-kit`;
  - the token never appears in a `run:` line;
  - `check:kit-link` runs in `validate`.
- [X] T029 [US5] Add the kit step to both workflows (T028 green). Document the tag-phase variant (git `insteadOf` in the runner's global config) as a comment in the workflow and in docs/CI.md.

---

## Phase 9: User Story 6 - Clubs know how to install and update (P3)

- [X] T030 [US6] Write `docs/INSTALL.md`, `docs/CI.md`, the OPERATIONS section and the README link:
  - **`docs/INSTALL.md`:**
    - a release notice at the top (FR-016a): Worked All isn't yet released for other clubs; they can install once radio-kit is public or published, so no club depends on access from the authors;
    - prerequisites;
    - "radio-kit access" (for the owner and SDARC while the kit is private): the read-only token; cloning beside Worked All now; git `insteadOf` after the tag;
    - forking, `npm ci`, `npm run setup` (every option);
    - custom domains (D8: DNS on the same account);
    - updating (`git pull`, `npm ci`, `npm run deploy`);
    - rollback (the bookmark and `wrangler rollback`; the 008 runbook);
    - troubleshooting (`npm run doctor`; sign-in expired; an interrupted step; a failed smoke check).
  - **`docs/CI.md`:**
    - the two workflows;
    - secrets and variables (data-model), with the Cloudflare token's permissions;
    - pushing radio-kit before CI can pass;
    - pull requests from forks: no secrets, so CI fails at the kit step while the kit is private; re-run from a branch in the main repository;
    - rollback notes in pull requests;
    - rollback of the workflows themselves.
  - **`docs/OPERATIONS.md`:** an "Updating the site" section.
  - **README:** links to both.
- [X] T031 [US6] Write `scripts/ops/guides.node.test.ts`: every `npm run <script> -- …` in `docs/INSTALL.md` and `docs/CI.md` names a script in `package.json`, and its options are ones contracts/cli.md lists; `docs/INSTALL.md` carries the FR-016a release notice while `package.json` links the kit with `file:` or the kit is private

---

## Phase 10: Polish & cross-cutting

- [X] T032 [P] Docs:
  - `docs/TRACEABILITY.md` 009 rows;
  - `docs/FREE_TIER_BUDGET.md` (health one query, version none; setup creates one Worker and one database; Free-plan limits re-checked against Cloudflare's current pages and cited);
  - README status;
  - `docs/decisions/` ADR "Bootstrap and CI from radio-kit ops; the private kit until release" (the owner's token for the owner's repository, CI and SDARC; other clubs once the kit is public or published, FR-016a; options B and C rejected, research R9).
- [X] T033 Run the quickstart scenarios with the fake account, local databases and `npm run deploy -- --dry-run`, and record the evidence in `specs/009-bootstrap-cicd/checklists/requirements.md`. Measure the CI-equivalent commands' total time locally (SC-006 indication). In the checklist, mark SC-001 and SC-006 as "measured at the owner's first real install and first CI run", left open until then.
- [X] T034 Run the full gate:
  - typecheck, lint, `npm test`, e2e, build;
  - every `check:*` on this repository, and `npm run deploy -- --dry-run`;
  - the radio-kit typecheck and tests, then commit radio-kit locally ("feat(ops): setup, deploy, doctor and CI checks");
  - the benches serially on an idle machine (closing 008's T032 and 007's T049 if they pass);
  - `git status` in both repositories shows no forbidden files.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories → Polish.
- **Within Phase 2:** T002 ‖ T003 ‖ T006; T003 → T004 → T005; T006 → T007.
- **By story:**
  - **US3 checks:** T008 ‖ T009 ‖ T010 → T011 → T012 → T013.
  - **US1:** T014 → T015; T016 ‖ T017 → T018 → T019. Needs T002, T004, T005, T007.
  - **US2:** T020 → T021; T022 → T023. Needs US1's T015, T016, T018.
  - **US4:** needs US1 and US2 (manifest, fake account).
  - **US3 workflows:** needs T013, T023 (the commands the workflows run).
  - **US5:** needs T027.
  - **US6:** needs everything it documents.
- **Polish:** last; T034 at the end.

```text
Setup ─► Foundational ─► US3 checks ─► US1 (MVP) ─► US2 ─► US4
                                                     └─► US3 workflows ─► US5 ─► US6 ─► Polish
```

## Parallel examples

- **Phase 2:** T002 ‖ T003 ‖ T006.
- **US3 checks:** T008 ‖ T009 ‖ T010.
- **US1:** T014 ‖ T016 ‖ T017.
- **US2:** T020 ‖ T022.

## Implementation strategy

1. **MVP = US1** (with the foundation and checks): a club can install.
2. **+ US2:** updates; **+ US4:** diagnosis.
3. **+ US3 workflows and US5:** every change checked; main deploys itself once configured.
4. **+ US6:** the guides.
5. Commit at the end of each phase when the user asks. The owner pushes and configures secrets
   (FR-020).
