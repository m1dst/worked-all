# Research: Go-Live Readiness

## R1. The launch check composes doctor and status

**Decision.** `scripts/ops/launch-checks.ts` takes 009's `OpsContext`, which carries the wrangler
runner, `openDb`, `fetch`, the clock and the files. It reuses the existing checks rather than
copying them (FR-011):

- **from `doctor-checks.ts`:** the installation manifest, the database, migrations, the Worker's
  secret names, site health and version. Their bodies move into exported functions that doctor
  keeps calling unchanged.
- **from `admin/status.ts`:**
  - `statusReport(db, now, backups, env)`: the country file and its age, the contests, the last
    backup;
  - small exported reads for list counts (`list_periods` open now, by list) and settings
    (`club.name`, `registration.mode`).

The new conditions:

| Condition | Blocks? | Rule |
|---|---|---|
| Contest state | yes | The `--contest` contest (default `wae-2027`) exists. Before its start it is `published` or `open`; after its start, `open`. A draft or a missing contest fails, with `npm run admin -- contest publish <id>`. |
| Contest dates | ✓ (information) | The start, end and upload close are shown for the organiser to confirm against D1. A permanent warning would stop a prepared installation passing, so the line is ✓ and says "confirm". |
| Country file age | yes / warning | None imported fails. Older than 30 days is a warning, with `npm run refdata -- country check` then `country import`. |
| Lists | yes | In `lists`/`allowlist` mode, an empty members list fails. An empty invited list is a warning. Counts are shown. |
| Backup age | yes | No backup, or the newest older than 7 days, fails with `npm run backup`. Status's 30-day warning is unchanged. |
| Recovery bookmark | warning | `manifest.lastDeploy.bookmark` missing gives `npm run deploy` (it records one). |
| Custom domain | warning | When `manifest.customDomain` is set, `https://<domain>/api/v1/health` must answer. Before the contest starts a failure is a warning; after, it fails. Without a domain the line says "workers.dev address in use (domain optional, D8)". |
| GitHub secrets | advice | Names only, through `gh secret list` (names and dates, never values) when `gh` is installed and the folder has a GitHub remote. Otherwise "can't check; see docs/CI.md#secrets-and-variables". Expected names: `RADIO_KIT_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. |

**Read only.** The database is wrapped in `admin/read-only.ts`'s `readOnlyDb` in production too
(any non-SELECT throws). The runner gets an allow-list of read subcommands: `whoami`, `d1 list`,
`d1 info`, `d1 migrations list`, `secret list`. Anything else throws before running. The test
injects both and asserts that no write was attempted. That is the spec's "proved against a
database that refuses writes".

**`--local`** checks the local development database (`openLocalDb`), with no Cloudflare calls,
so development and the rehearsal can exercise the same code.

**Alternatives.**
- Extending `doctor` with a `--launch` flag mixes environment diagnostics with season readiness,
  and doctor's exit rules differ: its advice never blocks.
- A Worker endpoint would need auth and would write logs. It was rejected.

## R2. The rehearsal is a separate Playwright config

**Decision.** `playwright.rehearsal.config.ts` starts `scripts/e2e-server.ts --port 8790`. That
gives a fresh `.wrangler/e2e-state-8790`: migrations applied, the same path as
`npm run dev -- --setup-only`. One serial spec, `tests/rehearsal/season.spec.ts`, runs only
`desktop-chromium`.

- **Clock.** The server clock is `X-WA-Test-Now` and the page clock is `useClock`. Lifecycle
  transitions and scoring finishes are triggered through the existing CLIs at chosen "now" values,
  never by waiting.
- **The tools' clock.** The organiser tools take "now" from `Date.now()`
  (`scripts/results.ts`, `scoring.ts`, `refdata.ts`, `entrants.ts`, `admin.ts`, `archive.ts`) and
  have no `--now`. A test-only override is added: `scripts/lib/clock.ts`'s `cliNow()` reads
  `WA_TEST_NOW` (ISO). It is honoured only for a local database. With `--env remote` it refuses
  ("WA_TEST_NOW is for local test databases only"), so a real installation always runs on real
  time (constitution IV). Unset, the behaviour is unchanged.
- **The CLIs.** `cli()` from `tests/e2e/helpers.ts` is generalised to take the config and state
  folder from env, so it works for both suites.

| # | Step | Through |
|---|---|---|
| 1 | Fresh local install | e2e server (migrations, club name) |
| 2 | Members and invited lists (synthetic CSVs) | `refdata -- members sync --file members.csv`; `refdata -- list import invited --group <club> <file> --reason …` |
| 3 | Register and publish WAE 2027 | `admin contest draft` / `contest publish` |
| 4 | Opens on 1 January | `npm run results -- advance` at 2027-01-01T00:00Z |
| 5 | Six entrants (members, both invited clubs) register, enter and upload | the site (browser) |
| 6 | Leaderboards and entrant pages | the site |
| 7 | Country-file update re-scores | `refdata country import` (the synthetic newer fixture), then a rescore |
| 8 | Uploads close 5 December | `results -- advance` at 2027-12-05; an upload after is refused |
| 9 | Judging, an adjustment, the award preview | `results` / `admin` commands |
| 10 | Final results | `results finalise` |
| 11 | Certificates | the certificate route for each winner |
| 12 | Backup, restored into a fresh database, identical | `npm run backup`, then `npm run restore` into `.wrangler/rehearsal-restore`, then table digests compared |

**Comparisons.**
- **"Equal to a full rebuild":** `npm run scoring -- rebuild --all` without `--apply` (a dry run
  that reports any difference from the stored scores) must report none.
- **"Identical restore":** row digests (SHA-256 of ordered rows) of contacts, scores, results,
  awards and certificates in both databases.

**Report.** `tests/rehearsal/report.ts` records each step (number, name, outcome, ms, and on
failure expected and actual) and writes `test-results/rehearsal/report.md` and `.json` in an
`afterAll`. That folder is git-ignored. On a failure, the remaining steps are recorded as
"not run". `REHEARSAL_BREAK=<n>` deliberately breaks step n's expectation, so the failure
report itself can be checked (quickstart §2).

**What the first run found (implementation, 2026-12-03).** Step 12 failed: `scoring -- rebuild`
reported four differences with equal totals. After the country-file update, the targeted re-score
had re-scored only the entrants whose contacts changed. The others kept the old file's version
stamp in `scores.versions_json`, while a rebuild stamps everyone with the file in force. The scores
were right, but the stored results no longer equalled a rebuild byte for byte, which 007 promises.

The fix: when a country or list request completes, `completeRequests` re-stamps the contest's
other score rows with the versions now in force. That's one UPDATE per request, and only for
open, closed or judging contests. Final contests stay frozen. Regression tests are in
`apps/worker/test/rescore-scan.test.ts`.

**`npm run rehearse`** is `playwright test -c playwright.rehearsal.config.ts`. CI's e2e job runs
it after `test:e2e`.

**Deviation, stated in the report header.** Step 1 is the local install, not `npm run setup`.
`setup` targets a Cloudflare account, and against the fake account it is already proved by 009's
tests. Restore uses a backup made without a passphrase, the local default. Encryption is proved
by 008.

**Alternatives.**
- Adding the spec to the main e2e config would share state with the other specs (011's ordering
  bug).
- A pure Node script without a browser would skip the site that entrants use.

## R3. radio-kit 0.1.0 and its release check

**Decision.**
- **Version and changelog.** `package.json` becomes `0.1.0`. The changelog's `## Unreleased`
  becomes `## 0.1.0 — 2026-12-xx` (the commit date), with an empty `## Unreleased` above it.
- **`scripts/release-check.ts`** (`npm run release:check`) checks:
  - the version is strict semver without a pre-release;
  - a changelog heading exists for it;
  - the working tree is clean (`git status --porcelain`);
  - the tag `v<version>` doesn't already exist locally (if it does: "already tagged");
  - `npm run typecheck` and `npm test` pass (`--skip-tests` exists for its own unit test).

  It then prints the owner's steps:
  - `git push origin main`;
  - `git tag -a v0.1.0 -m "radio-kit 0.1.0"`;
  - `git push origin v0.1.0`;
  - the `RADIO_KIT_TOKEN` secret.

  It runs nothing outward.
- **Lint is out of scope.** radio-kit has no ESLint config (an existing gap). The release check
  doesn't run lint, and the changelog notes it as a known gap.

**Alternatives.** `npm version` creates a tag itself, which is outward-adjacent and against
FR-010. It was rejected.

## R4. `kit:switch` resolves first and restores on failure

**Decision.** `npm run kit:switch -- --tag v0.1.0 [--repo <url>] [--yes]`. The default repo is
`https://github.com/m1dst/radio-kit.git`, and the spec written is `github:m1dst/radio-kit#v0.1.0`.
With `--repo` pointing at a local path, the spec is `git+file://<path>#<tag>` (the stand-in).

1. **Resolve.** `git ls-remote --tags <repo> refs/tags/<tag>`. Nothing → "tag v0.1.0 not found in
   <repo>", exit 1, no file touched.
2. **Access.** For a private GitHub repo the token comes from `RADIO_KIT_TOKEN` or `GITHUB_TOKEN`
   in the environment. It is passed to git through `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/
   `GIT_CONFIG_VALUE_0` (`url.https://x-access-token:<t>@github.com/m1dst/radio-kit.insteadOf`),
   the same rewrite CI uses (docs/CI.md). The token never goes on argv, never into a file, and
   never into output: errors are scrubbed. Without a token, an authentication failure says how to
   provide one (docs/INSTALL.md#radio-kit-access) and changes nothing.
3. **Switch.** Copy `package.json` and `package-lock.json` aside (in memory). Set the
   dependency, then run `npm install` (child process, same env). On a non-zero exit, write both
   files back and exit 1.
4. **Verify.** `kitLinkProblem(<new>, <old file: link>)` must report the reverse switch. That
   proves the check now guards it. Print the next steps: run the tests and commit.

**Testing (SC-005).**
- `switch-kit.node.test.ts` builds a temporary bare repository from the kit's tracked files and
  checks these cases, with `npm install` replaced by an injected runner, since a real install
  takes minutes:
  - a missing tag is refused (both files unchanged);
  - the tag is found and the dependency rewritten;
  - an install failure restores both files;
  - the token never appears in output, and argv carries no token.
- The full switch with a real install and `npm test` runs once in a throwaway git worktree, per
  quickstart §3. Its outcome is recorded in TRACEABILITY.

**Alternatives.**
- Editing package.json by hand is the step the runbook needs to be checkable.
- `npm pkg set` plus `npm install` alone doesn't refuse a missing tag cleanly, and leaves a
  half-changed lockfile.

## R5. The runbook format makes it testable

**Decision.** `docs/LAUNCH.md` has a header (target: WAE 2027 opens 2027-01-01T00:00Z) and
numbered steps:

```markdown
### 3. Push radio-kit
- **When:** by 2026-12-08
- **Who:** owner
- **Approval:** owner approval (public place: GitHub)
- **Command:** `git -C ../radio-kit push origin main`
- **Done when:** …
- **Undo:** …
```

`launch-runbook.node.test.ts` checks:

- **Fields:** every step has all six fields.
- **Dates:** dates are non-decreasing and on or before 2026-12-31.
- **Approval:** any step whose command matches `git push|git tag|gh repo|gh secret|wrangler secret|npm run setup|npm run deploy|npm run launch-check(?!.*--local)|kit:switch`
  says "owner approval".
- **`npm run <script>`:** the script exists in package.json.
- **`npm run admin -- …`:** it routes, as 008's runbook test does.
- **radio-kit's scripts** exist in `../radio-kit/package.json` when the folder is present.
- **OPERATIONS follow-ups:** each bullet under "Follow-ups for the owner" maps to a step, through
  a keyword table in the test: War Machines, the radio-kit tag, push and `RADIO_KIT_TOKEN`, other
  clubs, setup, and the Deploy secrets. A follow-up with no matching step fails.

The War Machines and "other clubs" follow-ups are deliberately "after launch, not blocking"
steps, still listed with their dates or "after launch".

**Order:**

| Date | Steps |
|---|---|
| by 12-08 | repository, pushes, tag |
| by 12-10 | `kit:switch` (merged), CI green |
| by 12-15 | setup against SDARC's account, domain, Deploy secrets, first deploy |
| by 12-18 | real country file, lists, club settings |
| by 12-20 | register and publish WAE 2027 |
| by 12-27 | a backup, then `launch-check` all ✓ |
| by 12-31 | announce |
| after launch | War Machines and the kit; making the kit public for other clubs |

## R6. No hosted repository: what "CI green" means here

**Decision.** Worked All has no remote, so the runbook's "create the repository" step uses
`gh repo create m1dst/worked-all --private --source . --push` (owner approval). Undo: `gh repo
delete` while still empty of users. The launch check's GitHub line treats "no remote" as
advice. Nothing in development calls `gh` against GitHub. Tests stub the `gh` runner.

**Alternatives.** Creating it through the web UI is equally valid. The runbook mentions it as
the alternative.
