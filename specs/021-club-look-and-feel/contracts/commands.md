# Organiser commands (021)

These are added to the existing `settings` group: `npm run entrants -- settings …`, also listed
under `npm run admin -- settings`. They accept the usual `--env local|remote`, `--as <name>`
and `--yes` options. Every write needs `--reason "<why>"`.

| Command | Effect | Refuses |
|---|---|---|
| `settings club-url <url> --reason "…"` | sets `club.url` | anything other than http(s); more than 200 characters; credentials |
| `settings club-url --clear --reason "…"` | deletes `club.url` | — |
| `settings logo set <file> --reason "…"` | reads the file, checks it with the kit, stores `club.logo` | SVG; types other than PNG, JPEG or WebP; content that doesn't match an allowed type; more than 60,000 bytes; a missing file |
| `settings logo clear --reason "…"` | deletes `club.logo` | — |
| `settings logo show` | prints "PNG, 12,345 bytes, set 2026-12-05 10:00 UTC", or "No logo set" | — |
| `settings invite <email\|url> --reason "…"` | sets `club.invite` | an invalid email address or URL |
| `settings invite --clear --reason "…"` | deletes `club.invite` | — |
| `settings source-url <url> --reason "…"` | sets `site.sourceUrl` | as `club-url` |
| `settings source-url --clear --reason "…"` | deletes `site.sourceUrl` | — |

Messages name the problem, for example: `logo.svg is an SVG; use PNG, JPEG or WebP (SVG can carry
scripts)` or `logo.png is 81,920 bytes; the limit is 60,000`.

Exit codes follow the existing commands: 2 for a usage error, 1 for a refusal.

## Setup options

`npm run setup -- … --club-logo <file> --club-url <url>`

- Both are optional. They are applied after the database steps, with the same checks; a bad value
  stops setup before any write and names the option.
- `--update-settings` isn't needed: these options always set the value given.
- They are stored in the database only (with an audit row), not in the manifest; setup's step 8
  line reports "club.logo (PNG, n bytes)" and "club.url".
