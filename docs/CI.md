# CI and automatic deploys

For maintainers. Two GitHub Actions workflows check every change and, once configured, deploy
`main` to the club's site. Both are in `.github/workflows/`; the rules they follow are in
[specs/009-bootstrap-cicd/contracts/workflows.md](../specs/009-bootstrap-cicd/contracts/workflows.md),
and `npm run check:workflows` enforces them.

## The workflows

### CI (`ci.yml`)

Runs on every pull request and every push to `main`. Two jobs run side by side:

- **validate**: lint, typecheck, `npm test`, the build (with the bundle budget), then the checks:

  | Command | Fails when |
  |---|---|
  | `npm run check:migrations -- --base <sha>` | a migration is misnamed, out of sequence, edited, renamed or deleted since the base; a new migration drops or deletes without `-- allow-destructive: <reason>`; the set doesn't apply to a fresh database or leaves broken foreign keys |
  | `npm run check:portability` | a committed file holds an account or database id, a `workers.dev` address, the club's domain in code, a token, a sheet address, or a generated or private file |
  | `npm run check:kit-link -- --base <sha>` | `package.json` switches radio-kit from a tag back to a local link |
  | `npm run check:workflows` | an action isn't pinned, a permission is wider than `contents: read`, a deploy is reachable from a fork, or a secret is used where it shouldn't be |
  | `npm run check:rollback-note -- --base <sha>` (pull requests) | the change touches migrations, scripts, workflows or the config template, and the description has no rollback note |
  | `npm audit --audit-level=high` | a dependency has a high or critical advisory |

- **e2e**: the Playwright tests in Chromium. On failure, the report is uploaded for 7 days.

All of these run locally too, with the same commands.

### Deploy (`deploy.yml`)

Runs after CI succeeds for a **push to `main` in this repository**, or by hand ("Run workflow")
on `main`. It never runs for a pull request or a fork. Until the Cloudflare token and the
installation name are configured, it ends with the notice "Deployment isn't configured; see
docs/CI.md" and succeeds.

When configured, it runs `npm run deploy -- --ci`: the same steps as a deploy from your computer,
with every value from the environment. The run's summary shows the version, the address and the
rollback bookmark.

### Season watch (`watch.yml`)

Feature 015 ([OPERATIONS.md](OPERATIONS.md#the-season-watch)). Runs daily at 06:00 UTC (the check)
and on Mondays at 07:00 UTC (the weekly summary), or by hand with a mode: `print` (the default,
sends nothing), `check` or `summary`. Only on the default branch. It needs the same Cloudflare token
and installation as Deploy; without them, or with the variable `WA_WATCH` set to `off`, it ends with
a notice and succeeds.

It runs `npm run watch -- --ci`, which reads the live database through a read-only guard (any write
is refused before it is sent) and changes nothing on the site. Its job is the only one in any
workflow allowed to write, and only `issues: write` (its notice and summary issues) and
`actions: write` (re-enabling its own schedule, which GitHub otherwise switches off after 60 quiet
days in a public repository). `npm run check:workflows` holds it to that.

## Secrets and variables

Set these in the repository's **Settings → Secrets and variables → Actions**.

| Name | Kind | Used by | What |
|---|---|---|---|
| `RADIO_KIT_TOKEN` | secret | every workflow | read-only token for `m1dst/radio-kit` (fine-grained, "Contents: read", that repository only) |
| `RADIO_KIT_REF` | variable, optional | every workflow | the kit branch or commit while Worked All links the kit locally (default `main`) |
| `CLOUDFLARE_API_TOKEN` | secret | Deploy, Season watch | the Cloudflare API token below |
| `CLOUDFLARE_ACCOUNT_ID` | variable (or secret) | Deploy, Season watch | the account's id |
| `WA_INSTALLATION_ID` | variable | Deploy, Season watch | the installation's name, as given to setup (for example `sdarc-wa`) |
| `WA_CUSTOM_DOMAIN` | variable, optional | Deploy | the custom domain, if setup used one |
| `WA_ORGANISER_EMAIL_FROM` | variable, optional | Deploy | 024: the sender for organiser email (on a domain onboarded for Cloudflare Email Service); without it the site sends no email |
| `WA_WATCH` | variable, optional | Season watch | `off` switches the season watch off; unset means on |

### The Cloudflare API token

Create it in the Cloudflare dashboard (My Profile → API Tokens → Create Token → Custom token),
limited to the club's account, with:
- Account → Workers Scripts: Edit
- Account → D1: Edit
- Account → Account Settings: Read
- Zone → Workers Routes: Edit (custom domain only)
- Zone → Zone: Read (custom domain only)
- Zone → Zone WAF: Edit (custom domain only: each deploy adds the zone's `/api/` rate-limiting
  rule when it is missing; without it the deploy log warns and prints the dashboard steps)

The token never leaves GitHub's secret store: the workflow passes it to Wrangler through the
environment, and GitHub masks it in logs.

## radio-kit while it's private

CI can only pass once the radio-kit commits Worked All needs are **pushed** to
`m1dst/radio-kit`. Pushing the kit is the owner's step.

Each job that installs dependencies first:
1. fails with "RADIO_KIT_TOKEN is not set: see docs/INSTALL.md#radio-kit-access" if the secret is
   missing;
2. checks out `m1dst/radio-kit` at `RADIO_KIT_REF` with the token, without keeping the
   credentials;
3. moves it beside the repository (`../radio-kit`, where `package.json` links it) and installs its
   dependencies.

### Pull requests from forks

GitHub gives no secrets to workflows run for a fork's pull request. While radio-kit is private,
CI for such a pull request therefore fails at the first step, with a message saying why. To check
a contributor's change, push it to a branch in the main repository and let CI run there. This
ends when radio-kit is public: the kit steps then need no token.

### radio-kit after the tag

When the owner tags a kit release and Worked All's `package.json` switches to
`github:m1dst/radio-kit#vX.Y.Z`, replace the three kit steps in each job with one step that
gives git the token (in the runner's global settings, never in a file in the repository):

```yaml
- name: radio-kit access
  env:
    RADIO_KIT_TOKEN: ${{ secrets.RADIO_KIT_TOKEN }}
  run: git config --global url."https://x-access-token:${RADIO_KIT_TOKEN}@github.com/m1dst/radio-kit".insteadOf "https://github.com/m1dst/radio-kit"
```

`npm ci` then fetches the tagged kit. From then on `check:kit-link` refuses a change that switches
back to a local link.

### Adopting a kit release

The switch itself is one command, run after the owner has pushed the kit and its tag
([LAUNCH.md](LAUNCH.md)):

```text
npm run kit:switch -- --tag v0.1.0
```

It:
- checks that the tag exists first, and changes nothing when it doesn't ("tag v0.1.0 not found")
  or when it can't read the private kit (set `RADIO_KIT_TOKEN` in your environment; the command
  gives it to git through `GIT_CONFIG_*` variables only, never on a command line or in a file);
- sets `@sdarc/radio-kit` to `github:m1dst/radio-kit#v0.1.0`;
- adds `allow-git=root` to `.npmrc`. npm 12 fetches no git dependency by default; `root` allows
  only the ones Worked All's own `package.json` names;
- runs `npm install`, and puts `package.json`, `package-lock.json` and `.npmrc` back exactly as
  they were if that fails.

Then run `npm test`, replace the kit steps in both workflows as above, and commit. `check:kit-link`
refuses a later change back to `file:../radio-kit`. ADR-0020 records the decision.

## Rollback notes

A pull request that changes `migrations/`, `scripts/`, `.github/workflows/` or
`wrangler.jsonc.example` must say how to undo it, in its description: either a section

```markdown
## Rollback

Revert this pull request and redeploy. The migration only adds a table, so no data needs restoring.
```

or a single line starting `Rollback:`. Say which applies: a revert, a forward fix, or a database
restore to the bookmark the deploy printed ([INSTALL.md](INSTALL.md#undoing-an-update)).

## Rolling back the workflows themselves

The workflows only run code from the repository, so a bad workflow change is undone by reverting
its commit. If Deploy misbehaves, turn it off at once from the Actions tab (Deploy → "…" →
Disable workflow), or delete the `CLOUDFLARE_API_TOKEN` secret: Deploy then ends with its
"not configured" notice. Deploys from your computer (`npm run deploy`) are unaffected.

## Running the checks locally

```text
npm run check:migrations
npm run check:portability
npm run check:kit-link
npm run check:workflows
npm run deploy -- --dry-run
```
