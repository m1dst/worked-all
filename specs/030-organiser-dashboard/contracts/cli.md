# CLI contract: activity

`npm run admin -- activity backfill [--dry-run] [--json] --reason "<why>"`

This runs in local Node with the usual target options (`--env remote` or `--local`). It rebuilds
`activity_weeks` and `member_activity` from completed `imports` (research R13).

- **Dry run** (also the default without `--reason`): prints the weeks and members it would write,
  for example `Would write 412 weekly rows for 7 schemes and 183 members (from 9,240 uploads)`,
  and writes nothing.
- **With `--reason`**: replaces the rows in batches under the daily write guard and audits
  `activity.backfill` with the row count. If it reaches the guard, it stops, says so, and exits 4,
  as the re-run does. It's safe to run again.
- It always notes that, for past uploads, contacts accepted per scheme count the contacts each
  upload stored first, so re-sent contacts aren't counted.
- Exit codes: 0 done, 1 error, 2 usage, 4 stopped for the day's write budget.

`npm run admin -- settings quiet-days <7..365> --reason "<why>"`: a new command in the existing
`settings` group (`scripts/admin/help.ts`), beside `club-name` and the others, audited as
`settings.activity_quiet_days`.
