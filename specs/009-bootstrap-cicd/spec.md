# Feature Specification: Bootstrap and CI/CD

**Feature Branch**: `009-bootstrap-cicd`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Bootstrap and CI/CD for Worked All (feature 009, WORKED_ALL_SPEC.md §2 row 009, §3, §4, §12 phase 2, §13 criterion 9, D5, D8; constitution I, II, VI, VII and the quality gates): a club forks the repository and gets its own working installation on its own Cloudflare Free-plan account without editing source; a guided, idempotent `npm run setup`; a non-interactive `npm run deploy` with a rollback handle and smoke checks; a read-only `npm run doctor`; GitHub Actions CI on pull requests and main, and Deploy after a successful CI run on the owner's main only; the private radio-kit dependency reached with an owner-issued read-only token held as a secret; product-neutral parts in radio-kit's ops module; an installation guide and CI setup guide. Nothing deploys to a real account and no repository is created during development without the owner's approval."

## Context

Features 002–008 built the product: the rules engine, reference data, entrants, uploads, the
public site, results and the organiser's tooling. Today it only runs on a developer's computer: a
local database, a generated local configuration, and nothing that creates or updates a real site.

The constitution (II) promises more: any club can fork the repository, run one command, and have
its own installation in its own Cloudflare account, on the Free plan, without editing code; and
changes reach the site through checked, repeatable steps (the quality gates). War Machines already
does this with tested setup, deploy, doctor and CI tooling; the constitution (VI) says that
tooling lives once, in the shared kit.

This feature makes Worked All installable, updatable and continuously checked, ready for the first
live contest (Worked All Europe 2027, D1).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A club installs its own Worked All (Priority: P1)

A club's organiser forks the repository, installs the dependencies and runs `npm run setup`. It
checks their computer has what it needs, has them sign in to Cloudflare and choose the account,
asks for the installation's name, the club's name and how entrants may register, and offers to set
up the first contest. It then creates the database, applies its structure, generates the
installation's settings and secrets, loads the country file, builds and publishes the site, and
checks that the site answers. At the end it prints the site's address and what to do next.

**Why this priority**: Without it no club, SDARC included, has a live site; it is the product's
door (WORKED_ALL_SPEC §13 criterion 9).

**Independent Test**: On a test machine with a fake Cloudflare (recorded responses) and a local
database, run setup non-interactively with every answer given as an option; check each step's
result, the generated configuration (no identifiers committed), the installation record, and that a
second run changes nothing.

**Acceptance Scenarios**:

1. **Given** a fresh fork and a Cloudflare account with no Worked All in it, **When** the organiser
   runs setup and answers its questions, **Then** a database is created, its structure applied,
   the club's name and registration mode stored, the country file imported, the site built and
   published, and the site's health, version and home page checked; the address is printed.
2. **Given** an installation that already exists, **When** setup runs again, **Then** it finds the
   existing database, site and secrets, keeps every entrant, contest and setting, and changes only
   what is missing or newly chosen (and says so).
3. **Given** every answer as an option (`--yes` and named values), **When** setup runs without a
   terminal, **Then** it completes without asking anything, or stops naming the missing value.
4. **Given** the organiser chooses a custom domain whose DNS is on the same Cloudflare account
   (for SDARC, `workedall.sdarc.net`), **When** setup finishes, **Then** the site answers on that
   domain; otherwise on the account's default address, and no code depends on either.
5. **Given** setup is interrupted at any step, **When** it runs again, **Then** it continues
   from what exists, without duplicating or deleting anything.
6. **Given** the organiser asks for the first contest, **When** setup finishes, **Then** Worked All
   Europe for the coming year is registered as a draft, ready for 008's `contest publish`.

---

### User Story 2 - Update the club's site after pulling changes (Priority: P1)

After pulling a new version, the organiser runs `npm run deploy`. Without questions it finds the
installation's database, records the point to roll back to, applies any new database migrations
(forward only), builds the site, publishes it and checks it answers with the new version. If a
check fails it says what to do, including how to return to the recorded point.

**Why this priority**: Every fix and feature after the first install reaches clubs this way; CI uses
the same command.

**Independent Test**: With a fake Cloudflare, run deploy for an existing installation; check the
order of steps, that the rollback point is recorded before migrations, that migrations are only
forward, and the smoke checks; run `--dry-run` with no account at all and check it validates the
bundle and configuration.

**Acceptance Scenarios**:

1. **Given** an existing installation and new migrations, **When** the organiser deploys,
   **Then** the rollback point is recorded first, the migrations are applied, the site is built
   and published, and the smoke checks pass with the new version reported.
2. **Given** `--dry-run`, **When** deploy runs on a computer with no Cloudflare sign-in, **Then** it
   builds and validates the bundle and configuration and publishes nothing.
3. **Given** a smoke check fails after publishing, **When** deploy finishes, **Then** it exits with
   failure, names the check, and prints the recorded rollback point and the commands to return to
   the previous version of the site and the database.
4. **Given** no installation is configured, **When** deploy runs, **Then** it stops before changing
   anything, saying how to run setup or what to provide.

---

### User Story 3 - Every change is checked; main deploys itself (Priority: P1)

Every pull request and every push to main runs the checks automatically: lint, types, tests, build,
the end-to-end tests, the database migration checks, a check that no identifiers, addresses,
secrets or club data are committed, a check that changes to migrations, scripts or workflows say
how to roll back, and a dependency audit. When main passes and the club has configured its
Cloudflare token and installation name as secrets, the site deploys itself; until then the deploy
step says it is not configured and succeeds without doing anything.

**Why this priority**: The constitution's quality gates require these checks on every change; and
deploying from main removes the manual step for clubs that want it.

**Independent Test**: Validate the workflow files' structure and rules with automated checks
(pinned actions, permissions, triggers, the fork guard, the "not configured" path); run the same
check commands locally; run the portability, migration and rollback-note checks against fixtures
that should pass and fail.

**Acceptance Scenarios**:

1. **Given** a pull request, **When** CI runs, **Then** every check above runs and the pull request
   shows pass or fail; CI uses no Cloudflare secrets.
2. **Given** a pull request from a fork, **When** any workflow runs, **Then** it never deploys and
   never receives deploy secrets.
3. **Given** a push to main that passes CI and a configured token and installation name, **When**
   Deploy runs, **Then** it runs `npm run deploy` non-interactively; without them it ends with a
   notice and success.
4. **Given** a change adding a migration that edits an earlier one, renames one out of order, or
   fails to apply to a fresh database, **When** CI runs, **Then** the migration check fails naming
   the problem.
5. **Given** a committed file containing an account or database identifier, a workers.dev or club
   address, a token, or club membership data, **When** CI runs, **Then** the portability check
   fails naming the file and line.
6. **Given** a pull request touching migrations, scripts or workflows without a rollback note in its
   description, **When** CI runs, **Then** the rollback-note check fails.

---

### User Story 4 - Diagnose an installation (Priority: P2)

Something seems wrong, or an organiser is taking over from another. `npm run doctor` checks, without
changing anything, the toolchain, the Cloudflare sign-in, the generated configuration, that the
database is reachable and fully migrated, which secrets are set (by name, never value), that the
site answers with the expected version, and gives Free-plan guidance (today's usage against the
allowances). `--local` checks only the computer and the local database.

**Why this priority**: It shortens every support conversation, but installing and deploying work
without it.

**Independent Test**: With a fake Cloudflare, run doctor against a healthy installation and against
ones with a missing secret, unapplied migrations and an unreachable site; check each is reported
with a fix and the exit code reflects failures; check no value of any secret is ever printed.

**Acceptance Scenarios**:

1. **Given** a healthy installation, **When** doctor runs, **Then** every check passes and it exits
   successfully.
2. **Given** a missing secret, pending migrations or a site not answering, **When** doctor runs,
   **Then** each problem is listed with the command that fixes it, and it exits with failure.
3. **Given** `--local`, **When** doctor runs, **Then** no Cloudflare request is made.
4. **Given** any run, **When** it prints, **Then** secret values never appear, only their names.

---

### User Story 5 - The shared kit stays private but reachable (Priority: P2)

The shared kit's repository is private by the owner's choice. CI and a club's installation read it
with a read-only token the owner issues, held as a secret and never written to a file in the
repository or printed. Until the kit's first tagged release, the owner's own development keeps the
local link; switching Worked All to the tagged kit is the owner's decision. The installation guide
says that other clubs can install once the kit is public or published (FR-016a); until then the
token route serves the owner's repository and SDARC only.

**Why this priority**: Without it CI cannot install dependencies; but it is configuration and
documentation, not a site feature.

**Independent Test**: Check the CI workflow obtains the kit with the token secret only (a check
scans workflows and scripts for token values and for credentials written to tracked files); check
the dependency check refuses a committed local link once the tag is adopted.

**Acceptance Scenarios**:

1. **Given** the token secret, **When** CI installs dependencies, **Then** it reaches the private kit
   and the token never appears in logs or tracked files.
2. **Given** no token secret (including a fork's pull request, which gets no secrets), **When** CI
   runs, **Then** it fails at the install step with a message naming the missing secret and
   pointing to the guide.
3. **Given** the owner adopts a kit tag, **When** a change commits a local link to the kit instead,
   **Then** CI fails naming it.
4. **Given** no kit beside Worked All on an organiser's computer, **When** setup or deploy runs,
   **Then** it stops before any Cloudflare call with a message naming the kit and the guide's
   section.

---

### User Story 6 - Clubs know how to install and update (Priority: P3)

A club's volunteer reads the installation guide: what they need (a Cloudflare account, Node, a
GitHub account), forking, running setup, choosing a custom domain, setting up CI secrets for
automatic deploys, updating after pulling changes, and what to do when something fails. A separate
page explains the CI setup for maintainers.

**Why this priority**: Documentation; the commands work without it.

**Independent Test**: Follow the guide on a test machine against a fake Cloudflare; every command it
names exists and does what it says.

**Acceptance Scenarios**:

1. **Given** the guide, **When** a new club follows it, **Then** every command it names exists with
   the options it shows.
2. **Given** a failure the guide lists (sign-in expired, a step interrupted, a smoke check failed),
   **When** they look it up, **Then** it names the command that fixes it.

---

### Edge Cases

- **Two installations in one account** (for example a test and a live site): names keep them apart;
  setup never touches another installation's database.
- **An installation name already used by another product's database:** setup refuses and asks for
  another name; it never adopts or alters a database it didn't create.
- **Sign-in expired mid-setup:** stops at that step saying how to sign in again; re-running continues.
- **Free-plan limits reached:** when the account already has the Free plan's maximum of databases,
  setup stops before creating anything, naming the limit. The Worker count (100 per account) isn't
  listed by Wrangler; if it is reached, the publish step fails and setup turns Cloudflare's error
  into a plain message naming the limit (the database already created is kept, and re-running
  continues).
- **Custom domain not on the account:** setup explains and uses the default address; nothing fails.
- **Re-running setup with a different club name or registration mode:** changed only with
  `--update-settings` (or confirming the question); otherwise existing settings stay.
- **The salt secret:** created once and never changed (changing it would break the abuse limits'
  continuity); re-running setup keeps it.
- **Deploy with migrations that fail part-way:** stops before publishing the new site, prints the
  rollback point and the point-in-time restore command (008 runbook).
- **CI on a fork:** GitHub gives no secrets to workflows run for a fork's pull request. While the
  kit is private, CI for such a pull request therefore fails at the kit step, with the message
  naming the missing token and explaining that fork pull requests can be checked only once the kit
  is public (the maintainer can re-run the checks from a branch in the main repository). CI in a
  club's own fork, with its own kit token, passes. Deploy never runs for a fork's pull request.
- **Version of the site:** every deploy reports a version (release plus commit) that the smoke check
  and doctor read back.
- **Windows, macOS and Linux:** every command works on all three (organisers use all of them).

## Requirements *(mandatory)*

### Functional Requirements

**Setup**

- **FR-001**: `npm run setup` MUST check prerequisites (Node version, the project's Wrangler, git),
  sign the organiser in to Cloudflare and let them choose an account, and say what is missing.
- **FR-002**: Setup MUST ask for (or take as options) the installation name, the club's name, the
  registration mode, an optional custom domain, optional anti-abuse (Turnstile) and membership-sheet
  settings, and whether to register the first contest; every answer MUST have a non-interactive
  option, and `--yes` MUST accept defaults.
- **FR-003**: Setup MUST create or find the database by the installation's name, generate the
  installation's configuration locally (version control ignores it), apply the migrations, set any
  secret not yet set (the client-address hash salt generated once), store the club's settings,
  import the country file, optionally register the coming year's Worked All Europe as a draft,
  build and publish the site, and run the smoke checks.
- **FR-004**: Setup MUST be idempotent: re-running it MUST find existing resources and keep all
  data and secrets, change settings only when asked, and never delete or overwrite a database, a
  site or data (constitution II).
- **FR-005**: Setup MUST record an installation manifest locally (installation name, account,
  database name and id, address, custom domain, chosen settings, versions; no secrets), git-ignored.
- **FR-006**: Setup MUST refuse an installation name whose database exists but isn't recognisably a
  Worked All database, and stop before creating anything when the account's database limit would be
  exceeded; a Worker-count limit reported by the publish step MUST be shown as a plain message naming
  the limit.

**Deploy**

- **FR-007**: `npm run deploy` MUST, without questions: resolve the installation (options,
  environment variables, or the manifest), find its database by name, generate the configuration,
  record the point-in-time recovery bookmark, apply forward-only migrations, build, publish, and run
  the smoke checks (health, the version just deployed, the home page).
- **FR-008**: Deploy MUST stop before changing anything when the installation can't be resolved,
  and before publishing when migrations fail; on any failure it MUST print the recorded bookmark and
  the commands to return to the previous site and database.
- **FR-009**: `--dry-run` MUST build and validate the bundle and configuration with no Cloudflare
  sign-in; `--ci` MUST take every value from the environment and fail naming any missing one.

**Doctor**

- **FR-010**: `npm run doctor` MUST, read only, check the toolchain, sign-in, generated
  configuration, database reachability and pending migrations, the secrets set (names only), the
  live site's health and version, and today's use of the Free-plan allowances; each problem MUST
  come with the command that fixes it, and failures MUST set a failing exit code. `--local` MUST make
  no Cloudflare request.

**CI/CD**

- **FR-011**: CI MUST run on every pull request and push to main: lint, typecheck, unit and
  integration tests, build with the bundle budget, end-to-end tests, the migration checks (naming,
  forward-only since the base, a fresh apply), the portability check, the rollback-note check (pull
  requests touching migrations, scripts or workflows), and a dependency audit.
- **FR-012**: Workflows MUST pin third-party actions to full commit hashes, grant the least
  permissions, use no Cloudflare secrets in CI, and never run a deploy for a fork or a pull request.
- **FR-013**: Deploy MUST run only after a successful CI run of a push to main in the owner's
  repository (or a manual run on main), and MUST end with a notice and success while the Cloudflare
  token or installation name is not configured.
- **FR-014**: The portability check MUST fail on committed account or database identifiers, Worker
  addresses, custom domains, tokens and secrets, and membership data, naming file and line; it MUST
  allow documented placeholders and the synthetic test values.

**The private kit**

- **FR-015**: CI and installations MUST read the private kit with a read-only token from a secret,
  never written to a tracked file or printed; without the token, installing MUST fail with a message
  naming the secret and the guide.
- **FR-016**: Once the owner adopts a kit tag, a committed local link to the kit MUST fail CI.
- **FR-016a** (release condition, constitution II): an installation by a club other than SDARC MUST
  NOT depend on access granted by the original authors. Until radio-kit is public or published, the
  guide MUST say that Worked All isn't yet released for other clubs, and the token route is for the
  owner's own repository, CI and SDARC's installation. Making the kit public or published is the
  release step that lifts this, and is the owner's action.

**Shared tooling**

- **FR-017**: The product-neutral parts (account and database lookup, configuration rendering,
  secrets, migration apply, deploy, smoke checks, the portability and migration checks) MUST live in
  the shared kit (constitution VI), parameterised by product, and Worked All MUST use them; War
  Machines keeps its copy until its owner adopts the kit's.

**Docs and safety**

- **FR-018**: An installation guide MUST cover prerequisites, forking, setup, custom domains, CI
  secrets (the Cloudflare token's permissions, the installation name, the kit token), updating,
  rollback and troubleshooting; a CI page MUST explain the workflows for maintainers.
- **FR-019**: Every command MUST work on Windows, macOS and Linux.
- **FR-020**: During development, nothing MUST be deployed to a real Cloudflare account, and no
  repository created or changed on GitHub, without the owner's explicit approval; tests use fakes,
  local databases or dry runs.

### Key Entities

- **Installation**: a club's site in its Cloudflare account: name, account, database, address,
  optional custom domain, secrets (by name), settings.
- **Installation manifest**: the local record of an installation's choices and identifiers (no
  secrets), used by deploy and doctor.
- **Deployment**: one publish of a version: the rollback bookmark recorded before it, the
  migrations applied, the smoke results.
- **Workflow**: a CI or Deploy definition: triggers, permissions, steps, secrets it may read.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A club with a Cloudflare account and the prerequisites installed reaches a working
  site by following the guide and running setup once, in under 15 minutes, with no source edits.
- **SC-002**: Running setup a second time on a working installation changes no data and no secret
  (verified by comparing database contents and secret names before and after).
- **SC-003**: A deploy after pulling changes completes without questions, and a failed smoke check
  always ends with the rollback instructions printed.
- **SC-004**: CI catches each seeded violation (a committed identifier, an edited migration, a
  missing rollback note, an unpinned action, a deploy reachable from a fork) in automated tests.
- **SC-005**: No secret value appears in any command output, log, workflow or tracked file (checked
  by test).
- **SC-006**: The full CI run for a pull request finishes in under 20 minutes.

SC-001 and SC-006 can only be measured on a real account and a pushed repository (FR-020): they are
checked at the owner's first real install and first CI run, and recorded in
`checklists/requirements.md` then. During development, T033 gives a local indication only.
- **SC-007**: The installed site stays within the Free plan: one Worker, one database, no paid
  feature enabled by setup.

## Assumptions

- **The owner's GitHub repository and Cloudflare account are not touched during development**:
  workflows are written and checked locally; the owner pushes and configures secrets when ready.
- **The kit is private until release** (the owner's choice): while it is, only the owner's
  repository, CI and SDARC's installation use it, through an owner-issued read-only token. Other
  clubs install once the kit is public or published (FR-016a), so no club's installation ever
  depends on the authors (constitution II); the token is the owner's own access, not a dependency
  for clubs.
- **Kit work** is committed locally in radio-kit, not pushed or tagged; Worked All keeps its local
  link until the owner tags a release (the recorded constitution VI exception from 008).
- **War Machines is read only**: its scripts are the reference; adopting the kit's version there is
  its owner's decision.
- **Setup imports the latest country file** from its public source (country-files.com, D9) when it
  can, or a file the organiser points to; the synthetic test file is never used for a real site.
- **The first contest** offered by setup is Worked All Europe for the coming year, made with 008's
  `contest new` (a git-ignored rules file) and registered as a draft.
- **Custom domains** need the domain's DNS on the same Cloudflare account (D8); otherwise the
  account's default address is used.
- **Turnstile and the membership sheet are optional**: setup offers them; a club can add them later
  by re-running setup.
- **Scale and plan**: as earlier features; Free plan only.
- **Dependencies**: 001 (kit), 003 (country file import), 004 (settings, registration modes,
  Turnstile), 008 (admin commands, backup, the runbook's restore paths).
