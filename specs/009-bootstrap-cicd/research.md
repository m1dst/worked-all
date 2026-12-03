# Research: Bootstrap and CI/CD (009)

Decisions for the plan, each with the reason and what else was considered. References are to the
state after 008 (commit 702cb67) and to War Machines' scripts. War Machines is read, not changed.

## R1. What moves into radio-kit `ops`, and what stays in Worked All

- **Decision:** radio-kit `ops` gains product-neutral modules, re-derived from War Machines'
  tested `scripts/lib/*` and `scripts/check-*.ts`. All of them take a `WranglerRunner` (008) so
  tests use fakes:

  | Kit module | Contents | War Machines source |
  |---|---|---|
  | `cloudflare.ts` | `whoami`, `listD1`/`findD1`/`ensureD1` (create only if missing), `secretNames`, `putSecret` (value on stdin), `deployWorker` (missing secrets through a temporary 0600 file, deleted at once), `parseWorkersDevUrl`, `timeTravelBookmark` | `lib/cloudflare.ts`, `deploy.ts` |
  | `config-render.ts` | `renderWranglerConfig(template, values)`: placeholder map, value safety check, optional account line and custom-domain route, "no placeholder left" check | `lib/manifest.ts` |
  | `version.ts` | `productVersion` (major.minor from package.json, patch = commit count, override by env), `buildId` (short sha plus build minute) | `lib/manifest.ts`, `lib/provision.ts` |
  | `smoke.ts` | `waitForHealthy`, `waitForVersion` (N stable reads), `runSmoke(base, checks)`: read only | `lib/smoke.ts` |
  | `checks/migrations.ts` | naming (`NNNN_snake_case.sql`, contiguous), destructive statements need a marker, forward-only since a base, fresh apply plus `PRAGMA foreign_key_check` | `check-migrations.ts` |
  | `checks/portability.ts` | `scanText`/`scanFiles` with the kit's rules (account ids, API tokens, real database ids, workers.dev hosts, private keys, GitHub tokens) plus product rules and forbidden files | `check-portability.ts` |
  | `checks/rollback-note.ts` | changed paths against a base plus the PR body: a "Rollback" section when watched paths change | `check-rollback-note.ts` |
  | `git.ts` | `resolveBase`, `changedFiles(base, paths)` | `lib/git.ts` |

- **Stays in Worked All** (`scripts/ops/`):
  - the steps and wording of `setup`, `deploy` and `doctor`;
  - the config template and its values;
  - the settings seed;
  - the country-file import and first contest (through 003/008 commands);
  - the product's portability rules and forbidden files;
  - the smoke checks' pages.
- **Rationale:** constitution VI (one copy) and FR-017. The kit stays product-neutral: no Worked
  All names, tables or paths.
- **Alternatives:**
  - Copying War Machines' scripts into Worked All: violates VI.
  - Moving the whole setup flow into the kit: the questions and steps are product-specific (War
    Machines asks about fleets).

## R2. One committed config template; generated configs are never committed

- **Decision:** commit `wrangler.jsonc.example` with `__WORKER_NAME__`, `__DATABASE_NAME__`,
  `__DATABASE_ID__`, `__ENVIRONMENT__`, `__INSTALLATION_ID__`, `__APP_VERSION__`, `__BUILD_ID__`,
  `__DEV_ALLOWED_ORIGINS__`, `__ACCOUNT_LINE__` and `__ROUTES_LINE__`. Its fixed content:
  - `main`, the compatibility date, assets with `run_worker_first: ["/api/*"]`;
  - the cron (`*/5 * * * *`);
  - the D1 binding with `migrations_dir`;
  - `COUNTRY_FILE_URL` and `MEMBERS_CSV_COLUMN` defaults.

  The generated files, all already git-ignored:
  - production: `wrangler.jsonc`, rendered by setup and deploy;
  - `npm run dev`: `wrangler.dev.generated.jsonc`;
  - e2e: `wrangler.e2e.generated.jsonc`.

  `scripts/lib/local-site.ts` renders the dev and e2e configs from the same template with the
  all-zero database id, so local and production can't drift.
- **Rationale:** constitution II ("committed configuration MUST NOT contain account IDs, database
  IDs…"). One template means one place for bindings and crons.
- **Alternative:** keep the local config as a code object (today): two sources of truth.

## R3. The installation manifest

- **Decision:** `.wa/installation.json` (git-ignored, already listed). Contents:
  - `schemaVersion: 1`;
  - `installationId`, `workerName`, `databaseName`, `databaseId`, `accountId`;
  - `workerUrl`, `customDomain`;
  - `settings` (club name, registration mode, Turnstile on or off, members sheet on or off);
  - `createdAt`, `updatedAt`;
  - `lastDeploy { at, version, build, url, bookmark }`.

  No secret values. Worker name `<id>`; database `<id>-db`. Installation id:
  `^[a-z][a-z0-9-]{1,40}[a-z0-9]$`.
- **Rationale:** FR-005. Deploy and doctor resolve the installation without questions (deploy:
  options, then `WA_INSTALLATION_ID`, then the manifest).

## R4. Setup: twelve idempotent steps

1. **Prerequisites:**
   - Node ≥ 22.12, the project's Wrangler, git (warn only), dependencies installed;
   - the kit reachable: if `node_modules/@sdarc/radio-kit` is missing, name the guide's
     "radio-kit access" section.
2. **Cloudflare sign-in:** `whoami`; if not signed in, `wrangler login` (interactive) or require
   `CLOUDFLARE_API_TOKEN`. Choose the account if there are several (`--account-id`).
3. **Installation name** (default: from the club name), club name, registration mode
   (`open|lists|allowlist|closed`, default `lists`), custom domain or none, Turnstile (site key
   and secret) or none, members sheet (URL, column) or none, and the first contest (yes or no).
   Every answer has an option; `--yes` takes the defaults.
4. **Free-plan room and conflicts:**
   - before creating anything, count the account's D1 databases (the Free plan allows 10) and
     stop if the new one wouldn't fit;
   - the Worker count (100) isn't listed by Wrangler without the Cloudflare API, so it isn't
     pre-checked: `deployWorker` recognises Cloudflare's script-limit error and setup prints a
     plain message naming the limit (the database is kept; a re-run continues);
   - if `<id>-db` exists, adopt it only when it is empty or its `d1_migrations` begins with
     Worked All's `0001_refdata.sql`; otherwise refuse (FR-006).
5. **Database:** `ensureD1(<id>-db)`, which creates it only if missing.
6. **Config:** render `wrangler.jsonc` (`environment: production`, version and build).
7. **Migrations:** `wrangler d1 migrations apply <db> --remote` (forward only; already-applied
   ones are skipped).
8. **Settings:**
   - `club.name`, `registration.mode` and `turnstile.siteKey`, through `openD1` remote with
     `INSERT … ON CONFLICT DO NOTHING`; only `--update-settings` (or a yes to "change it?")
     upserts;
   - `MEMBERS_CSV_COLUMN` is a config value.
9. **Country file:**
   - if the database has no version yet, run 003's `country check` (fetches country-files.com)
     through the refdata command with the remote binding;
   - `--country-file <path>` imports a local file instead;
   - the synthetic test file is refused for a remote database.
10. **First contest** (optional):
    - 008's `contest new --from wae-2027 --id wae-<year>` into `data/private/contests/`, then
      `contest draft`;
    - skipped if any contest exists.
11. **Build and deploy:**
    - build the SPA, check the bundle budget, then `deployWorker` with the missing secrets
      (`IP_HASH_SALT`: 32 random bytes as hex, generated only if `secret list` lacks it);
    - optional secrets (`TURNSTILE_SECRET_KEY`, `MEMBERS_CSV_URL`, `INVITED_CSV_URLS`) go with
      `putSecret`, the value on stdin, after the Worker exists; their values come from a hidden
      prompt or the environment variable of the same name, never a command-line argument;
    - a custom domain becomes a route with `custom_domain: true`.
12. **Smoke:** `waitForHealthy`, `waitForVersion`, home page and `/api/v1/config` show the club's
    name. Write the manifest, print the address and next steps (`contest publish`, `backup`,
    the CI guide).

- **Rationale:** FR-001 to FR-006 and constitution II (idempotent, never destroys). Each step reads
  before it writes, so an interrupted run continues (US1 AS5).
- **Alternatives:**
  - Terraform or the Cloudflare API directly: a new tool and secrets for clubs to manage.
  - Wrangler is already the toolchain.

## R5. Deploy

- **Decision:** `npm run deploy [--installation-id] [--ci] [--dry-run] [--skip-smoke]`.
  1. Resolve the installation. With `--ci`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and
     `WA_INSTALLATION_ID` are required and the manifest is ignored; any missing value gives exit
     2 naming it.
  2. `findD1(<id>-db)`: missing means stop before any change ("run setup first").
  3. Render the config.
  4. Record the bookmark with `wrangler d1 time-travel info <db> --json`.
  5. Apply migrations remotely. A failure stops here: the site isn't published and the bookmark
     is printed.
  6. Build: SPA, bundle check, `wrangler deploy --dry-run` validation.
  7. `deployWorker` with missing secrets only.
  8. Smoke checks.
  9. Write `lastDeploy` to the manifest (not in CI). In CI, write a job summary.

  On failure from step 5 on, print the rollback:
  - `npx wrangler d1 time-travel restore <db> --bookmark=<b>`, for the database;
  - `npx wrangler rollback`, for the Worker's previous version.

  `--dry-run` renders a config with the all-zero database id and runs
  `wrangler deploy --dry-run --outdir`, so no account is needed.
- **Rationale:** FR-007 to FR-009. The bookmark comes before migrations, as the 008 runbook's
  second recovery path. Workers keep earlier versions, so `wrangler rollback` restores the site's
  code.

## R6. Health and version endpoints

- **Decision:**
  - `GET /api/v1/health`: `{ ok: true }` after `SELECT 1` on D1; 503 `{ ok: false }` when D1
    fails. Not cached.
  - `GET /api/v1/version`: `{ version, build }` from new vars `APP_VERSION` and `BUILD_ID`
    (rendered into the config), `{ version: "dev" }` when unset. Not cached.

  Both are public, carry no data, and cost one query and none respectively.
- **Rationale:** smoke checks and doctor read them (FR-007, FR-010). Same shape as War Machines,
  so the kit's smoke module serves both.

## R7. Doctor

- **Decision:** read only.
  - **Local checks** (sections Toolchain and Local):
    - Node, Wrangler, dependencies, the kit;
    - the dev config and local database migrated (via `openD1` and the migrations folder);
    - the portability check.
  - **Account checks** (skipped with `--local`), sections Cloudflare and Site:
    - sign-in and account;
    - the manifest;
    - the production config rendered;
    - the database exists, pending migrations (`wrangler d1 migrations list --remote`);
    - secrets present (names: `IP_HASH_SALT` required; the optional ones reported);
    - health and version equal the manifest's last deploy;
    - today's `usage_daily` rows written against 100,000, and the database size.

  Each problem prints `✗`, a reason and a fix command. The exit code is 1 when anything fails.
  Secret values are never read (only `secret list`).
- **Rationale:** FR-010.

## R8. GitHub Actions

- **Decision:** two workflows, written and checked locally; the owner pushes them.
  - **`ci.yml`:**
    - triggers: `pull_request` and push to `main`; `permissions: contents: read`;
    - concurrency cancels superseded pull-request runs;
    - job `validate`: the kit (R9), `npm ci`, lint, typecheck, `npm test`, build, migrations
      check (`--base` from the PR base or `before`), portability, rollback note (pull requests),
      `npm audit --audit-level=high`;
    - job `e2e`: Playwright with Chromium.
  - **`deploy.yml`:**
    - triggers: `workflow_run` on CI completed for `main`, and `workflow_dispatch`;
    - job `preflight` runs only when:
      - the event is `workflow_dispatch` on `refs/heads/main`; or
      - the CI conclusion is `success`, the event was `push`, and
        `head_repository.full_name == github.repository`;
    - it outputs `configured` = the `CLOUDFLARE_API_TOKEN` secret and the `WA_INSTALLATION_ID`
      variable are both set; otherwise it emits a `::notice::` and the run succeeds;
    - job `deploy` checks out the CI run's `head_sha` with `persist-credentials: false` and full
      history, sets up the kit, runs `npm ci`, then `npm run deploy -- --ci`, with the
      `concurrency` group `deploy-main`.

  All third-party actions are pinned to full commit hashes, with the version in a comment. No
  `pull_request_target`.

  A Vitest test (`scripts/ops/workflows.test.ts`) parses both files (YAML through a small parser,
  or JSON-compatible checks with regexes) and asserts:
  - every `uses:` is pinned to a 40-character hash;
  - no workflow-level write permissions;
  - the fork guard and the "not configured" path;
  - secrets are read only in the deploy job and the kit step;
  - no `pull_request_target`.
- **Rationale:** FR-011 to FR-013, SC-004. Writing workflows without pushing keeps FR-020.
- **Alternative:** a single workflow with a deploy job. Rejected: `workflow_run` keeps the deploy
  out of pull-request contexts entirely.

## R9. The private kit in CI and for clubs

- **Decision:**
  - **While `package.json` has `file:../radio-kit`** (now): the workflow checks out
    `m1dst/radio-kit` with `actions/checkout` (`repository`, `ref: ${{ vars.RADIO_KIT_REF ||
    'main' }}`, `token: ${{ secrets.RADIO_KIT_TOKEN }}`, `path: radio-kit-src`,
    `persist-credentials: false`), then moves it to `../radio-kit`.
    - Without the secret, a step fails first with "RADIO_KIT_TOKEN is not set: see
      docs/INSTALL.md#radio-kit-access".
    - The token is never echoed; GitHub masks secrets.
  - **After the owner adopts a tag** (`github:m1dst/radio-kit#vX.Y.Z`, D5): the step instead
    runs `git config --global url."https://x-access-token:${RADIO_KIT_TOKEN}@github.com/m1dst/radio-kit".insteadOf
    "https://github.com/m1dst/radio-kit"` (the runner's global config, never a tracked file).
    `npm ci` then fetches the tag.
  - **The owner and SDARC** (while the kit is private): clone radio-kit beside Worked All with
    the owner's read-only token (now), or set the same git `insteadOf` locally (after the tag).
    The token is fine-grained, contents: read, this repository only.
  - **Other clubs** (constitution II, FR-016a): they install once the kit is public or published,
    so no club depends on access from the authors. The guide says Worked All isn't yet released
    for other clubs until then. Making the kit public is the owner's release step.
  - **Fork pull requests:** GitHub gives them no secrets, so while the kit is private their CI
    fails at the kit step. The guard's message says so and suggests the maintainer re-runs the
    checks from a branch in the main repository. This ends when the kit is public (the kit step
    then needs no token).
  - **Locally:** setup, deploy and doctor check for the kit first (`node_modules/@sdarc/radio-kit`
    resolves) and stop with "radio-kit isn't installed: see docs/INSTALL.md#radio-kit-access"
    before any Cloudflare call (FR-015).
  - **The kit-link check** (`scripts/ops/check-kit-link.ts`, FR-016) is forward-only like
    migrations: it fails when the base's `package.json` had a `github:` kit dependency and HEAD
    has a `file:` one.
- **Rationale:** FR-015, FR-016, FR-016a, constitution II, and the owner's decision (memory:
  radio-kit repo private). Making the kit public before other clubs install was chosen over
  vendoring it (breaks VI's one copy) and over amending the constitution (weakens a promise to
  clubs).
- **Known gap, for the owner:** CI can only pass once the kit commits Worked All needs are pushed
  to `m1dst/radio-kit` (they are local now: 008's backup and 009's ops). Pushing is the owner's
  action; the CI guide says so.

## R10. Portability, migration and rollback-note rules for Worked All

- **Portability:**
  - **Forbidden files:** `wrangler.jsonc`, `wrangler.*.generated.jsonc`, `.wa/`, `.dev.vars`,
    `.env`, `data/private/`, `backups/`, `*.wabak`, `*.dat` outside the synthetic fixture folders.
  - **Product rules:** any `*.workers.dev` host; custom domains (`sdarc.net`) outside `*.md`; a
    `MEMBERS_CSV_URL` value.
  - **Allowed:**
    - the all-zero database id, the test salt and secrets in test configs;
    - `{{…}}`, `${{ … }}` and `__PLACEHOLDER__` names;
    - reserved hosts (RFC 2606/6761: `example`, `.test`, `.invalid`, `localhost`) in sheet
      addresses, and `example`/`your-…`/`my-…` workers.dev hosts in docs;
    - the club's domain in Markdown, in contest data (`contests/presets/`, `contests/lists/`),
      and in the preset generator, which cite the club's published pages as sources.
- **Migrations:**
  - 0002 to 0004 contain table rebuilds (`DROP TABLE` and `DELETE` in copy-and-rename). They can't
    gain markers without being edited, which forward-only forbids.
  - So the destructive-statement rule applies to migrations added since the base. Without a base,
    a committed list `migrations/.reviewed` names the reviewed existing files.
  - The fresh-apply check uses `openD1` local on a temporary folder, then
    `PRAGMA foreign_key_check`.
- **Rollback note:** pull requests touching `migrations/`, `scripts/`, `.github/workflows/` or
  `wrangler.jsonc.example` need a "Rollback" heading or line in the description.
- **Rationale:** FR-011, FR-014, constitution quality gates ("documented rollback path").

## Free-plan limits used here

Per Cloudflare's limits pages, re-checked when implementing:
- 100 Workers per account;
- 10 D1 databases per account on Free;
- 5 million rows read and 100,000 rows written a day;
- Time Travel for 7 days.

Setup uses one Worker and one database, and enables nothing paid.
