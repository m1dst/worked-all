# Data model: Bootstrap and CI/CD (009)

No new database tables or migrations. Setup and deploy write rows that already exist in the schema:
`settings` (club name, registration mode, Turnstile site key), the country file (003), and a draft
contest (008).

## Files

### `wrangler.jsonc.example` (committed template)

Placeholders, each rendered with a value that must match `^[\w.:/,@-]*$`. Nothing may be left
unrendered.

| Placeholder | Value |
|---|---|
| `__WORKER_NAME__` | installation id (production), `worked-all-dev`, `worked-all-e2e` |
| `__DATABASE_NAME__` | `<id>-db` |
| `__DATABASE_ID__` | the D1 id (production), `00000000-0000-0000-0000-000000000000` (local) |
| `__ENVIRONMENT__` | `production`, `development`, `test` |
| `__INSTALLATION_ID__` | installation id |
| `__APP_VERSION__`, `__BUILD_ID__` | from `productVersion` and `buildId` |
| `__MEMBERS_CSV_COLUMN__` | the sheet's callsign column (default `Callsign`) |
| `__ACCOUNT_LINE__` | `"account_id": "…",` or nothing |
| `__ROUTES_LINE__` | `"routes": [{ "pattern": "<domain>", "custom_domain": true }],` or nothing |
| `__EXTRA_VARS__` | local sites only: `IP_HASH_SALT` (a fixed test salt) and, for development, `DEV_ALLOWED_ORIGINS`; nothing in production |

Rendered files: `wrangler.jsonc` (production), `wrangler.dev.generated.jsonc`,
`wrangler.e2e.generated.jsonc`, and the short-lived `wrangler.dryrun.generated.jsonc` (deploy's
dry run) and `wrangler.doctor.generated.jsonc` (doctor's read-only calls). All are git-ignored and start with a "generated, do not commit"
line.

### `.wa/installation.json` (git-ignored)

```text
schemaVersion: 1
installationId          ^[a-z][a-z0-9-]{1,40}[a-z0-9]$
workerName, databaseName, databaseId, accountId?
workerUrl?, customDomain?
settings: { clubName, registrationMode, turnstile: boolean, membersSheet: boolean }
createdAt, updatedAt
lastDeploy?: { at, version, build, url?, bookmark? }
```

No secret values, ever.

### `migrations/.reviewed`

One reviewed migration file name per line (0001 to 0006 today). The destructive-statement rule
skips them when no base is given (research R10).

### `.github/workflows/ci.yml`, `deploy.yml`

These are described in contracts/workflows.md.

## Worker configuration (vars and secrets)

| Name | Kind | Set by | Notes |
|---|---|---|---|
| `ENVIRONMENT`, `INSTALLATION_ID`, `APP_VERSION`, `BUILD_ID` | var | template | `APP_VERSION` and `BUILD_ID` are new in 009 (version endpoint) |
| `COUNTRY_FILE_URL`, `MEMBERS_CSV_COLUMN` | var | template / setup | defaults |
| `IP_HASH_SALT` | secret | setup or deploy, once | 32 random bytes as hex; never replaced |
| `TURNSTILE_SECRET_KEY` | secret | setup (optional) | the site key goes in `settings` |
| `MEMBERS_CSV_URL`, `INVITED_CSV_URLS` | secret | setup (optional) | |

## CI secrets and variables (GitHub)

| Name | Kind | Used by |
|---|---|---|
| `RADIO_KIT_TOKEN` | secret | both workflows' kit step (read-only token for `m1dst/radio-kit`) |
| `RADIO_KIT_REF` | variable, optional | kit ref while the dependency is a local link (default `main`) |
| `CLOUDFLARE_API_TOKEN` | secret | deploy only |
| `CLOUDFLARE_ACCOUNT_ID` | secret or variable | deploy only |
| `WA_INSTALLATION_ID` | variable | deploy only |
| `WA_CUSTOM_DOMAIN` | variable, optional | deploy only |

## HTTP (new)

| Route | Response | Cost |
|---|---|---|
| `GET /api/v1/health` | 200 `{ ok: true }` / 503 `{ ok: false }` | one `SELECT 1` |
| `GET /api/v1/version` | `{ version, build }` (`{ version: "dev", build: null }` when unset) | none |

Both have `Cache-Control: no-store`.
