# Contract: organiser CLI `npm run refdata -- <group> <command>`

Common options: `--env local|remote` (default `local`), `--json` (machine output), `--reason
"<text>"` (required where marked R), `--yes` (skip the confirmation asked before writing to the
live database with `--env remote`), `--as <organiser>` (audit identity; default `$WA_ORGANISER`,
else `organiser`), `--config <wrangler config>` (default `./wrangler.jsonc`, else the Worker's test
config). Local state is the same database `wrangler d1 … --local --config <file>` uses. Exit codes: 0 success, 1 refused or failed (message names what to do), 2 usage error.
The CLI opens the D1 binding with wrangler's `getPlatformProxy` (local Miniflare database, or the
club's database through remote bindings with `--env remote`) and uses the same prepared-statement
store as the Worker; it never renders values into SQL text (research R14). Every write records an `audit_log` row with the organiser identity from the installation
manifest. Feature 008 folds these commands into its admin CLI unchanged.

| Command | Effect |
|---|---|
| `status` | Country-file version in use and staging stage, last check and refusals; each list's revision, size and last sync (status, counts); each shipped list's name, version, entry count and source; pending rescore requests |
| `country check` | Run the scheduled check now (fetch, then remaining stages locally with no CPU limit) |
| `country import <file>` | Run the stages on a local file (same acceptance rules); `source_url` = `import:<filename>` |
| `country versions` | Stored versions with counts and which contests use them |
| `country diff <a> <b>` | Change summary between two stored versions |
| `country why <call> [--version <v>]` | Entity, continent, zones and the alias or exact call that decided it; with two versions, whether it changed (SC-008) |
| `members sync [--file <csv>] [--url <csv url>] [--column <name>]` | Run the membership sync now from a downloaded CSV or a published link (default `$MEMBERS_CSV_URL`; the Worker's secret isn't readable locally); prints the report |
| `members confirm <run>` | Apply a held run (R) |
| `members why <call> [--at <date>] [--list <name>]` | Periods, the syncs and overrides that opened or closed them, and whether the call is a member at the date (SC-008) |
| `list show <name> [--at <date>]` | Entries at the date (organiser view, includes callsigns); shipped lists too |
| `list add <name> <call> [--group G] [--from <date>]` (R) | Addition override; prints the normalised callsign or refuses an invalid one |
| `list remove <name> <call> [--from <date>]` (R) | Removal override |
| `list withdraw <override-id>` (R) | Withdraw an override; the next sync decides |
| `list overrides <name>` | Active and withdrawn overrides |
| `list import <name> --group G <file>` (R) | Replace that club's entries from a text or CSV file (callsign column) |
| `list diff <name> <revA> <revB>` | Values added and removed between revisions |
| `contest pin <id> <version>` (R) | Pin a **draft** contest's country file; refused for open contests (amendments are 007) |

Dates are `YYYY-MM-DD` (UTC midnight) or ISO times. Output is en-GB; tables in text mode.
