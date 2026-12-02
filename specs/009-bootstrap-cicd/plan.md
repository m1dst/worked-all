# Implementation Plan: Bootstrap and CI/CD

**Branch**: `009-bootstrap-cicd` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-bootstrap-cicd/spec.md`

## Summary

Worked All becomes installable, updatable and continuously checked:
- **Setup:** `npm run setup` installs a club's site in its own Cloudflare account in twelve
  idempotent steps (research R4).
- **Deploy:** `npm run deploy` updates it non-interactively, with a rollback bookmark first and
  smoke checks after (R5).
- **Doctor:** `npm run doctor` diagnoses it read only (R7).
- **Workflows:** CI runs the quality gates on every pull request and push to main; Deploy runs after
  a successful CI run on the owner's main only (R8). The private kit is reached with a read-only
  token secret (R9).
- **The kit:** the product-neutral parts move into radio-kit `ops` (R1), re-derived from War
  Machines' scripts.
- **Shared config:** one committed config template renders every config: production, development
  and e2e (R2).
- **New endpoints:** health and version, for the smoke checks (R6).

## Technical Context

**Language/Version**: TypeScript 5.9 strict (Node 22.12+ for tooling)

**Primary Dependencies**:
- Wrangler, the project's own; runs the `d1`, `secret`, `deploy`, `whoami` and `time-travel`
  commands.
- `@sdarc/radio-kit/ops`: 008's `openD1`, `WranglerRunner` and backup; 009's account, config,
  smoke and check modules.
- 003's refdata commands (country file) and 008's contest commands (first contest).
- No new runtime dependencies.

**Storage**: no migrations. The local manifest `.wa/installation.json` and generated configs are
git-ignored.

**Testing**:
- Vitest:
  - kit unit tests with fake runners and a temporary git repository;
  - Worked All setup, deploy and doctor tests over a fake account (a scripted `WranglerRunner`)
    and local D1;
  - endpoint tests in workerd;
  - workflow-rule tests.
- Playwright: unchanged; the e2e server renders its config from the template.

**Target Platform**: the organiser's computer (Windows, macOS, Linux) and GitHub's Ubuntu runners;
Cloudflare Workers Free plan for the site

**Project Type**: CLI tooling and CI configuration, plus two small Worker endpoints

**Performance Goals**:
- Setup under 15 minutes for a new club (SC-001).
- A CI pull-request run under 20 minutes (SC-006).
- Health costs one query; version costs none.

**Constraints**:
- Constitution I: one Worker, one database.
- Constitution II: idempotent, never destroys; no ids committed; no dependency on the authors'
  services (except the kit's repository while it is private: an accepted, documented
  trade-off).
- Constitution VI: shared tooling in the kit.
- Constitution VII: secrets never printed or committed; the salt is generated and kept.
- Quality gates: CI runs the gates; changes to migrations, scripts and workflows carry a rollback
  note.
- FR-020: no real deploys or GitHub changes during development.

**Scale/Scope**: one installation per club; ≤ 10 databases per Free account

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Setup creates one Worker and one D1 database and checks the account has room. Health is one query, version none. Doctor reports today's write use. Nothing paid is enabled | Pass |
| II. Portable | Fork, setup, working site; no source edits. Ids, addresses and secrets live only in git-ignored generated files, the manifest and Cloudflare secrets, and the portability check enforces it in CI. Setup and deploy are idempotent and never delete; adopting an existing database requires it to be empty or Worked All's. **Exception:** while radio-kit is private, installs need an owner-issued token (an authors'-service dependency, recorded in Complexity Tracking) | Pass, with a recorded exception |
| III. Contests Are Data | The first contest comes from the preset through 008's commands; no contest code | Pass |
| IV. Deterministic | Unaffected | Pass |
| V. Frozen / Reproducible | Migrations are forward only (checked). The point-in-time bookmark comes before every deploy's migrations | Pass |
| VI. Shared Foundations | Account, config, version, smoke and check tooling are in radio-kit `ops`, product-neutral. War Machines keeps its copy until its owner adopts it. Unreleased kit use continues the exception recorded in 008 | Pass, with the 008 exception |
| VII. Privacy and security | Secret values: generated in memory, passed by stdin or a temporary 0600 file deleted at once, never printed (tested). Workflows have least permissions, pinned actions, no secrets in pull-request jobs except the read-only kit token, and no deploys from forks | Pass |
| VIII. Test-first | Tests before code for the kit modules, setup, deploy, doctor, endpoints and workflow rules | Pass |
| IX. Accessible | No UI change | Pass |
| Quality gates | CI runs lint, typecheck, tests, build, e2e, migration, portability and rollback-note checks and an audit. This feature's own changes to scripts and workflows carry rollback notes in the docs | Pass |

**Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/009-bootstrap-cicd/
├── plan.md
├── research.md          # R1–R10
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md
│   └── workflows.md
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
radio-kit (L:\Projects\Radio\SDARC\radio-kit, local commits)
  src/ops/{cloudflare,config-render,version,smoke,git}.ts
  src/ops/checks/{migrations,portability,rollback-note}.ts (+ tests)
  src/ops/wrangler-runner.ts: optional stdin; src/ops/index.ts: exports

Worked All
  wrangler.jsonc.example                       # the one committed template
  apps/worker/src/http/routes/health.ts        # /health, /version (+ registration in app.ts)
  apps/worker/src/env.ts                       # APP_VERSION, BUILD_ID
  scripts/lib/local-site.ts                    # dev/e2e configs rendered from the template
  scripts/ops/{installation,setup-steps,deploy-steps,doctor-checks,product}.ts (+ tests, fake account)
  scripts/{setup,deploy,doctor}.ts             # thin runners (isMain)
  scripts/ops/check-{migrations,portability,rollback-note,kit-link,workflows}.ts
  migrations/.reviewed
  .github/workflows/{ci,deploy}.yml
  docs/INSTALL.md, docs/CI.md; README; OPERATIONS (updating); TRACEABILITY; FREE_TIER_BUDGET
  package.json: setup, deploy, doctor, check:* scripts
```

**Structure Decision**:
- Each command's steps are functions over a context (runner, `openD1` factory, prompts, clock,
  file access), as 008's admin commands are, so they're tested with a scripted fake account.
- The runners in `scripts/` only wire Node.

## Phasing

1. **Foundation:**
   - the kit's runner `stdin` option;
   - the config template and rendering (kit), with local-site switched to it;
   - the health and version endpoints.
2. **US3 checks (kit):**
   - migrations, portability, rollback-note, git;
   - Worked All's rules and scripts, plus the kit-link and workflow checks.
3. **US1 setup:**
   - kit account functions;
   - Worked All's installation manifest, steps and runner.
4. **US2 deploy:** kit version and smoke; the deploy steps and runner.
5. **US4 doctor.**
6. **US3 workflows:** ci.yml and deploy.yml, with their rule tests.
7. **US5 private kit:** the workflow kit step, the kit-link check, guide sections.
8. **US6 docs:** INSTALL.md, CI.md.
9. **Polish:**
   - quickstart against the fake account and dry runs;
   - the repository passes its own checks;
   - TRACEABILITY, budget, README;
   - the full gate (and 008's T032 / 007's T049 benches if the machine is idle);
   - kit committed locally.

## Dependencies and hand-offs

- **001/008:** `openD1`, `WranglerRunner`, backup (the runbook's restore paths).
- **003:** country file import (`country check` / `import`).
- **004:** settings (club name, registration mode, Turnstile site key) and secrets
  (`IP_HASH_SALT`, `TURNSTILE_SECRET_KEY`).
- **008:** `contest new` and `contest draft` for the first contest; `docs/OPERATIONS.md` (gains
  "Updating the site").
- **Owner, after this feature:**
  - push radio-kit and Worked All;
  - create the GitHub repository's secrets;
  - run setup for SDARC's account (approval required, FR-020).

## Complexity Tracking

| Deviation | Why | Simpler alternative rejected because |
|---|---|---|
| II ("no installation may depend on a service operated by the original authors"): while radio-kit is private, CI and club installs need a read-only token issued by the owner | The owner chose to keep the kit private (memory: radio-kit-repo-private). A token is the least disruptive way to install it | Vendoring the kit into Worked All breaks VI (one copy); making it public is the owner's decision. The guide documents the dependency, and it ends when the kit is public or published |
| VI: unreleased kit use (carried from 008) | No kit tag yet; tagging is the owner's action | As in 008 |
