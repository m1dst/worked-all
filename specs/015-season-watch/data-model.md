# Data Model: Season Watch

## Scheduler heartbeat (D1, new: `scheduler_heartbeat`)

| Column | Type | Rule |
|---|---|---|
| `id` | INTEGER PRIMARY KEY | `CHECK (id = 1)`: one row |
| `at` | INTEGER NOT NULL | Unix seconds of the last recorded scheduled run |

- **Written** at the start of every scheduled run, before the freeze. This happens only when the
  stored `at` is at least 900 s older than `now` (research R2), so at most 96 rows a day.
- **Read** by status: `jobsStopped = !row || now - at > 3600`. With no row at all, a site that has
  never run its schedule reports it too. On a fresh installation, the first run within 5 minutes
  writes the row.
- **Pruning:** none needed, since there is one row.

## Job state (D1, changed: `job_state.failures`)

| Column | Type | Rule |
|---|---|---|
| `failures` | INTEGER NOT NULL DEFAULT 0 | Consecutive failed runs of this job. Set in the same statement as `last_status` |

- **Failed** outcomes: `error`, `failed` and `refused` (research R9). Any other outcome sets it to 0.
- **Status:** `failures >= 3` gives `job-failing:<job>`, with `last_reason` (already scrubbed by
  003).

**Migration**: `migrations/0008_watch.sql`:
- `CREATE TABLE scheduler_heartbeat …`;
- `ALTER TABLE job_state ADD COLUMN failures INTEGER NOT NULL DEFAULT 0`.

Its rollback note (`check:rollback-note`): drop the table. The column is harmless to older code,
because SQLite 3.35+ can `DROP COLUMN`, and the older Worker never reads it.

## Audit action (changed: `backup.taken`)

Added to `AUDIT_ACTIONS`. It is written by `admin backup --env remote` after the backup file and
manifest are written:
- actor: the organiser;
- target: the database name;
- reason: null;
- detail: `{ "encrypted": boolean }`.

No path and no file name.

## Status action (in memory; `StatusReport.actions`)

| Field | Type | Rule |
|---|---|---|
| `code` | string | Stable for an unchanged condition, with no counts ([contracts/status-actions.md](contracts/status-actions.md)) |
| `text` | string | Today's sentence, as in `needsAction` |
| `command` | string | The `npm run …` command that deals with it, with ` --env remote` when remote |

`needsAction` stays equal to `actions.map((a) => a.text)`. `StatusReport` also gains:

- `scheduler: { lastRunAt: string | null; stopped: boolean }`
- `jobs: { job; lastStatus; lastRunAt; failures; failing: boolean }[]`
- `lastBackup.source: 'file' | 'audit'`

## Watch notice (GitHub issue)

| Part | Content |
|---|---|
| Title | `Season watch: <n> thing(s) need you` (updated with the body) |
| Body line 1 | `<!-- worked-all-watch:notice -->` |
| Body line 2 | `<!-- codes: <sorted codes, comma-separated> -->` |
| Body | A heading, then each action's text and its command, the time checked (UTC), and the site's version |

**States** (research R4):

```text
none ──actions──▶ open ──new code──▶ commented (alert) ─┐
                   │  ◀──same/subset: edit (no alert)───┘
                   └──no actions──▶ closed ("resolved" comment)
```

## Season summary (GitHub issue, one per year)

| Part | Content |
|---|---|
| Title | `Season summary <year>` |
| Body line 1 | `<!-- worked-all-watch:summary:<year> -->` |
| Comments | One per week: `Week to <date>`, a table per active contest, and the health line |

`SummaryReport` (in memory, `scripts/admin/summary.ts`):
- `contests: { id; title; status; entrants; uploadsWeek; contactsWeek; contactsTotal; daysToClose }[]`
- `health: { countryVersion; countryAgeDays; backupAgeDays; busiestDay: { day; rowsWritten; share; high } }`

## Watch configuration

| Name | Where | Meaning |
|---|---|---|
| `WA_WATCH` | repository variable | `off` switches the watch off. Anything else, or unset, means on |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `WA_INSTALLATION_ID` | existing secret and variables (009) | Read the installation's status |
| `RADIO_KIT_TOKEN` | existing secret | `npm ci` while radio-kit is private |
| `GITHUB_TOKEN` | per run | Issues, and keepalive |
