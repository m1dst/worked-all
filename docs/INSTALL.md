# Installing and updating Worked All

This guide takes a club from a fork of this repository to its own Worked All site, in its own
Cloudflare account, on the Free plan, without editing any code. It also covers updating the site,
undoing a bad update, and fixing common problems.

> **Not yet released for other clubs.** Worked All depends on the shared `radio-kit` package,
> which is still private. Until radio-kit is public (or published), only the project's owner and
> SDARC can install Worked All. Other clubs will be able to follow this guide unchanged once it is,
> with nothing to ask of the authors. (Constitution II; 009 FR-016a.)

## What you need

- A **Cloudflare account** (the free plan is enough). Sign up at <https://dash.cloudflare.com>.
- **Node.js 22.12 or newer** (the version is in `.nvmrc`), and **git**.
- A **GitHub account**, if you want your own copy of the code and automatic deploys.
- Windows, macOS or Linux. On Windows, work from an upper-case drive path (`L:\…`, not `l:\…`).

The installation uses one Worker and one D1 database in your account and enables nothing paid.
A Free account allows 10 databases and 100 Workers; setup checks the database count before
creating anything.

## radio-kit access

Worked All uses the tagged release of radio-kit, the shared kit (`github:m1dst/radio-kit#v0.1.0`
in `package.json`). `npm ci` fetches it.

While radio-kit is private, that needs a read-only access token: a fine-grained GitHub token with
"Contents: read" on `m1dst/radio-kit` only. Give it to git in your own git settings, never in a file
in the repository:

```text
git config --global url."https://x-access-token:<token>@github.com/m1dst/radio-kit".insteadOf "https://github.com/m1dst/radio-kit"
```

If you're signed in to GitHub with an account that can read radio-kit (for example through the
GitHub CLI's credential helper), git uses that instead and no token is needed.

A later release is adopted with `npm run kit:switch -- --tag vX.Y.Z`
([CI.md](CI.md#adopting-a-kit-release)). It reads the token from `RADIO_KIT_TOKEN` for that one
command.

If radio-kit is missing, `npm run setup`, `npm run deploy` and `npm run doctor` stop straight
away with "radio-kit isn't installed: see docs/INSTALL.md#radio-kit-access".

## Installing

1. **Fork** the repository on GitHub (or clone it), then open a terminal in the Worked All folder:

   ```text
   npm ci
   npm run setup
   ```

2. **Answer the questions.** Setup asks you to sign in to Cloudflare (a browser window opens),
   then for:
   - the club's name, shown on the site;
   - the installation's name, which names the Worker and its database (default: from the club's
     name, for example `my-club-wa`);
   - how entrants may register: `open`, `lists` (members and invited clubs, the default),
     `allowlist` or `closed`;
   - a custom domain, or none (see below);
   - whether to set up the first contest: Worked All Europe for the coming year, as a draft.

3. **Wait for the twelve steps.** Each prints `[n/12]` and a ✓:

   | Step | What happens |
   |---|---|
   | 1 | Checks Node, Wrangler, radio-kit and git |
   | 2 | Cloudflare sign-in and the account |
   | 3 | Your answers |
   | 4 | Room on the Free plan; an existing database is adopted only if it's empty or Worked All's |
   | 5 | Creates the database (or finds it) |
   | 6 | Writes `wrangler.jsonc` and `.wa/installation.json` (both git-ignored; no secrets) |
   | 7 | Applies the database migrations |
   | 8 | Stores the club's name and registration mode |
   | 9 | Imports the country file from country-files.com |
   | 10 | Registers the first contest as a draft |
   | 11 | Builds and publishes the site; creates the client-address salt (once, never changed) |
   | 12 | Checks the site answers: health, version, home page, club name |

   At the end it prints your site's address and what to do next.

Setup is safe to run again. It finds what exists, keeps every entrant, contest, setting and
secret, and only adds what's missing. If it stops part-way (a lost connection, an expired
sign-in), fix the problem and run it again.

### Every answer as an option

For a run without questions, give the answers as options and add `--yes`:

```text
npm run setup -- --yes --club-name "My Amateur Radio Club" --installation-id my-club-wa --registration lists --custom-domain none --first-contest yes
```

| Option | Meaning |
|---|---|
| `--account-id <id>` | the Cloudflare account, when you can reach several |
| `--installation-id <id>` | names the Worker (`<id>`) and the database (`<id>-db`) |
| `--club-name "…"` | the club's name |
| `--club-logo <file>` | the club's logo for the header (PNG, JPEG or WebP, at most 60,000 bytes; no SVG) |
| `--club-url <url>` | the club's website; the logo and the footer link to it |
| `--registration open\|lists\|allowlist\|closed` | how entrants may register (default `lists`) |
| `--custom-domain <host>\|none` | a custom domain (default none) |
| `--turnstile-site-key <key>` | turns on the registration challenge; the secret key comes from `TURNSTILE_SECRET_KEY` or a hidden prompt |
| `--members-csv-url` | the membership sheet; its address comes from `MEMBERS_CSV_URL` or a hidden prompt |
| `--members-column <name>` | the sheet's callsign column (default `Callsign`) |
| `--invited-csv-urls` | invited clubs' sheets; the JSON comes from `INVITED_CSV_URLS` or a hidden prompt |
| `--first-contest yes\|no` | register Worked All Europe for the coming year as a draft |
| `--country-file <path>` | import this cty.dat instead of downloading it |
| `--update-settings` | replace the club's name and registration mode if they differ |
| `--skip-deploy` | stop after the database steps |

Secret values (the Turnstile secret, the sheet addresses) are never typed as options: they come
from the environment or a hidden prompt, go to Cloudflare as secrets, and are never printed or
written to a file. Setup changes the club's name or registration mode only with
`--update-settings`.

To add Turnstile or a membership sheet later, run setup again with just those options:

```text
npm run setup -- --members-csv-url --members-column Callsign
```

### Custom domains

Without a custom domain the site is served on its `workers.dev` address. With one, it is served
**only** on your domain: `workers.dev` and preview URLs are turned off, so the zone's Cloudflare
rules (such as a rate-limiting rule on `/api/*`) cover every request. The domain's DNS must be
managed by the same Cloudflare account (D8). For SDARC that is `workedall.sdarc.net`:

```text
npm run setup -- --custom-domain workedall.sdarc.net
```

If the domain isn't on the account, setup says so and the site uses its `workers.dev` address
instead; nothing fails. Move the domain's DNS to the account and run setup with
`--custom-domain` again. Nothing in the code depends on the address.

With a custom domain, each automatic deploy also makes sure the zone has a rate-limiting rule
for `/api/` paths, a flood guard: 100 requests per 10 seconds from one address, then that
address is blocked for 10 seconds (radio-kit ADR-0006). The Free plan allows one such rule per
zone, so sites sharing a zone share it. The deploy needs the token's **Zone WAF: Edit**
permission ([CI.md](CI.md#the-cloudflare-api-token)); without it, or if the zone's one rule is
already used for something else, the deploy carries on and its log says what to do. You can
tune the rule in the dashboard (Security → Security rules); deploys never change it. Deploys
from your own computer with a Wrangler sign-in (no `CLOUDFLARE_API_TOKEN`) skip the check.

## Updating

After pulling a new version:

```text
git pull
npm ci
npm run deploy
```

Deploy asks nothing. It finds the database, records a **rollback point** (the database's
point-in-time bookmark), applies any new migrations (forward only), builds, publishes and checks
the site reports the new version. It prints the bookmark at the end.

To check an update builds before publishing, without any Cloudflare sign-in:

```text
npm run deploy -- --dry-run
```

For automatic deploys from GitHub whenever `main` changes, see [CI.md](CI.md). The same secrets
switch on the season watch: a daily GitHub notice when something needs you
([OPERATIONS.md](OPERATIONS.md#the-season-watch)).

## Undoing an update

If a deploy fails after the rollback point, it prints the way back:

```text
Rollback:
  database: npx wrangler d1 time-travel restore <db> --bookmark=<bookmark> -c wrangler.jsonc
  site:     npx wrangler rollback -c wrangler.jsonc
```

- `wrangler rollback` returns the site to the previous version of its code.
- The time-travel restore returns the database to the moment before the migrations. It
  overwrites the live database, so only use it when a migration went wrong.

The runbook covers the other ways back, including backups: [OPERATIONS.md](OPERATIONS.md#restoring).

## Troubleshooting

Start with the doctor. It changes nothing and names the fix for each problem:

```text
npm run doctor
npm run doctor -- --local
```

| Problem | What to do |
|---|---|
| "not signed in" or an expired sign-in | `npx wrangler login`, then run the command again |
| Setup stopped part-way | Fix what it names and run `npm run setup` again; it continues |
| "isn't a Worked All database" | Another product uses that name: choose another `--installation-id` |
| The account has 10 databases | Remove one you don't use, or use another account |
| "the account has reached its limit of Workers" | Remove a Worker you don't use, then run setup again |
| "no workers.dev subdomain yet" | Open Cloudflare → Workers & Pages once to choose one, then run again |
| A smoke check failed after a deploy | Run `npm run doctor`; if the site is broken, use the rollback lines above |
| `IP_HASH_SALT is missing` | `npm run deploy` sets it (once; it's never changed afterwards) |
| Migrations not applied | `npm run deploy` |
| radio-kit isn't installed | See [radio-kit access](#radio-kit-access) |

## What's where

| File | Committed? | Holds |
|---|---|---|
| `wrangler.jsonc.example` | yes | the one config template |
| `wrangler.jsonc` | no (git-ignored) | your installation's config, rendered by setup and deploy |
| `.wa/installation.json` | no (git-ignored) | your installation's names, ids and choices; no secrets |
| Cloudflare secrets | never in files | `IP_HASH_SALT`, and optionally `TURNSTILE_SECRET_KEY`, `MEMBERS_CSV_URL`, `INVITED_CSV_URLS` |

`npm run check:portability` (run by CI) fails if an account id, database id, address or secret
ever reaches a committed file.
