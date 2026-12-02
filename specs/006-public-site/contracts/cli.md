# Contract: Archive CLI (006)

```text
npm run archive -- <command> [options]
```

The common options are those of `npm run entrants`: `--env local|remote`, `--as`, `--config`,
`--persist-to`, `--json` and `--yes`. Audit rows use `organiser:<name>`. Exit codes are 0 for
success, 1 for a refusal, and 2 for a usage error. A missing `--reason` on a write is a usage error.

| Command | Effect |
|---|---|
| `archive validate <file>` | Checks a file against `worked-all/archive@1` (data-model.md) and prints every problem with its JSON path, or "valid: N tables, M rows". Writes nothing |
| `archive import <file> --reason "…"` | Validates, then stores the scheme in one batch, replacing any earlier version. Audited as `archive.import` (scheme id, table and row counts) |
| `archive list` | Schemes with year, tables, rows, and when and by whom they were imported |
| `archive show <id>` | The scheme's tables as stored |
| `archive remove-row <id> <table-position> <CALLSIGN> --reason "…"` | Removes one person's row (FR-028), keeping the others' places as published. Audited |
| `archive delete <id> --reason "…"` | Removes a scheme. Audited |

## Addition to `npm run scoring` (005)

| Command | Effect |
|---|---|
| `scoring snapshot [--contest <id>]` | Takes the weekly rank snapshot now (normally the scheduled `snapshot` job does it on Mondays at 00:00 UTC). For testing and for a fresh season |

Files are read from disk (conventionally `data/private/archive/*.json`, which git ignores) and are
never uploaded anywhere but the club's own database.
