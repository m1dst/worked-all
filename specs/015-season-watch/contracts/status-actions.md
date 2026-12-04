# Contract: Status actions and their codes

`statusReport(db, now, backups, environment)` returns `actions` in this order. `needsAction` is
their texts. `<env>` is ` --env remote` for a remote status, and empty otherwise. Commands are
written as the organiser types them.

| Code | When | Text (as now, or new) | Command |
|---|---|---|---|
| `jobs-stopped` | New. No heartbeat, or none for more than 3,600 s | `scheduled jobs have not run since <UTC time>` (or `… have never run`) | `npm run doctor` (then docs/OPERATIONS.md "The scheduled jobs stopped") |
| `job-failing:<job>` | New. `failures >= 3` | `<job> has failed <n> runs in a row: <scrubbed reason>` | Per job: `npm run refdata -- country check<env>` (country-check, country-stage); `npm run refdata -- status<env>` (members-sync, invited-sync); `npm run doctor` (others) |
| `bingo-seed:<id>` | As now | As now | `npm run refdata -- contest register <file> --status <s> --reason "…"<env>` |
| `contest-overdue:<id>:<to>` | As now | As now | `npm run admin -- results advance <id><env>` |
| `uploads-paused` | As now | As now | none (it clears at midnight UTC). Command: `—` |
| `country-staged:<marker>` | As now | As now | `npm run admin -- country versions<env>` |
| `country-none` | As now | As now | `npm run refdata -- country check<env>` |
| `members-held` | As now | As now | `npm run admin -- members confirm <run><env>` |
| `aliases-waiting` | As now | As now | `npm run admin -- aliases pending<env>` |
| `backup-none` | No manifest and no `backup.taken` entry | As now | `npm run admin -- backup --env remote --encrypt` (locally `npm run admin -- backup`) |
| `backup-stale` | The newest of the two is older than 30 days | As now | the same |

**Rules**:
- Codes contain only `[a-z0-9:-]` and the ids and markers of contests and country files. They
  never contain a callsign.
- The texts are unchanged for existing actions, so `launch-check`, the rehearsal and the guides'
  tests keep passing.
- `job-failing` and `jobs-stopped` are tested with a fixed time, and with a `job_state` and
  heartbeat set up by the test.
- `jobs-stopped` with no heartbeat at all ("never run") is reported for a remote installation
  only: a local development database has no cron.
