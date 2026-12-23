# Contract: setup, deploy, doctor and checks (009)

Exit codes: 0 success, 1 failed or refused, 2 usage error or missing input. Secret values are
never printed. Every command works on Windows, macOS and Linux.

## `npm run setup -- [options]`

Interactive by default; `--yes` takes defaults and refuses to ask, stopping with exit 2 naming
any value that has no default.

Options marked "on prompt" are flags without a value: the value is read from a hidden prompt or
the named environment variable, never from the command line.

Setup, deploy and doctor first check that radio-kit is installed; if not, they exit 1 with
"radio-kit isn't installed: see docs/INSTALL.md#radio-kit-access" before any Cloudflare call.
When publishing hits the account's Worker limit, setup prints a plain message naming the limit.

| Option | Meaning | Default |
|---|---|---|
| `--account-id <id>` | Cloudflare account when several | the only one |
| `--installation-id <id>` | names the Worker (`<id>`) and database (`<id>-db`) | from the club name |
| `--club-name "…"` | `settings.club.name` | asked |
| `--registration open\|lists\|allowlist\|closed` | `settings.registration.mode` | `lists` |
| `--club-logo <file>` | `settings.club.logo` (PNG, JPEG or WebP ≤ 60,000 bytes; 021) | none |
| `--club-url <url>` | `settings.club.url` (021) | none |
| `--custom-domain <host>\|none` | Workers Custom Domain | none |
| `--turnstile-site-key <key>` + secret on prompt or `TURNSTILE_SECRET_KEY` env | registration challenge | none |
| `--members-csv-url` on prompt or `MEMBERS_CSV_URL` env, `--members-column <name>` | members sync | none |
| `--invited-csv-urls` on prompt or `INVITED_CSV_URLS` env | invited clubs' member lists (004) | none |
| `--first-contest yes\|no` | WAE <year> draft from the preset | yes when no contest exists |
| `--country-file <path>` | import this file instead of fetching | fetch |
| `--update-settings` | replace existing club settings | keep them |
| `--skip-deploy` | stop after the database steps | deploy |

Output: twelve numbered steps (`[n/12] …`, `✓`, `!` or `✗`), then the address and next steps.
Steps are listed in research R4.

## `npm run deploy -- [options]`

| Option | Meaning |
|---|---|
| `--installation-id <id>` | else `WA_INSTALLATION_ID`, else `.wa/installation.json` |
| `--ci` | values from the environment only: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `WA_INSTALLATION_ID` (optional `WA_CUSTOM_DOMAIN`); exit 2 naming any missing |
| `--dry-run` | render with the local database id, build, `wrangler deploy --dry-run`; no account |
| `--skip-smoke` | skip the checks after publishing (not with `--ci`) |

On failure after the bookmark, it prints:

```text
Rollback:
  database: npx wrangler d1 time-travel restore <db> --bookmark=<bookmark> -c wrangler.jsonc
  site:     npx wrangler rollback -c wrangler.jsonc
```

## `npm run doctor -- [--local] [--json]`

Sections Toolchain, Local, Cloudflare, Site and Free plan (research R7). Each line starts `✓`, `!`
(advice) or `✗` (fails, with a fix). `--json` gives `{ checks: [{ section, name, status, detail,
fix? }] }`.

## `npm run test:e2e -- [--shard=N/4]`

The Playwright suite against a fresh local site. CI runs it in four shards side by side
(workflows.md), each with Playwright's own `--shard=N/4`; with no option it runs every test.

## Checks (used by CI, runnable locally)

| Script | Does |
|---|---|
| `npm run check:migrations -- [--base <sha>]` | naming, destructive marker for new files, forward-only since the base, fresh apply plus foreign-key check |
| `npm run check:portability` | tracked files against the forbidden files and rules (research R10); findings as `path:line rule excerpt` with the value redacted |
| `npm run check:rollback-note -- --base <sha>` (reads `PR_BODY`) | a "Rollback" note when watched paths change |
| `npm run check:kit-link -- [--base <sha>]` | refuses switching the kit back from a `github:` tag to a local link |
| `npm run check:workflows` | pinned actions, permissions, fork guard, secret use (also a Vitest test) |

## Kit API additions (`@sdarc/radio-kit/ops`)

```ts
whoami(run?): Promise<{ loggedIn: boolean; email?: string; accounts: { id: string; name: string }[]; error?: string }>
listD1(run?, env?), findD1(name, run?, env?), ensureD1(name, run?, env?): Promise<{ db: D1Info; created: boolean }>
secretNames(config, run?, env?): Promise<string[] | null>
putSecret(config, name, value, run?, env?): Promise<void>          // value via stdin
deployWorker({ config, secrets?, message?, env?, run? }): Promise<{ url: string | null; output: string }>
timeTravelBookmark(database, config, run?, env?): Promise<string | null>
renderWranglerConfig(template: string, v: RenderValues): string   // throws on unsafe values or leftovers
productVersion(packageJsonPath, opts?): string; buildId(): string
waitForHealthy(base, opts?), waitForVersion(base, version, opts?), runSmoke(base, checks): Promise<SmokeResult[]>
migrationProblems({ dir, base?, reviewed?, cwd }): Promise<string[]>
scanFiles(paths, read, rules): Finding[]; KIT_RULES
rollbackNoteProblems({ changed, body, watched }): string[]
resolveBase(sha?, cwd?), changedFiles(base, cwd, paths)
```

`run` is a `WranglerRunner` (008). Its `stdin` option is new.
