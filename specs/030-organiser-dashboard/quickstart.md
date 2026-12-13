# Quickstart: checking the Organiser Activity dashboard

## Locally, by the tests

```sh
npm test -- apps/worker/test/activity                  # fold, endpoints, statement and row counts, 404s
npm test -- scripts/activity                           # backfill: dry run, write, guard stop, audit
npm test -- apps/web/src/activity                      # pages, filters, CSV, chart tables
WA_E2E_PORT=8790 npm run test:e2e -- tests/e2e/activity.spec.ts
npm run rehearse                                       # the season rehearsal's Activity step
```

## By hand, on the e2e server

1. Start it with `npx tsx scripts/e2e-server.ts --port 8790`, register an organiser
   (`npm run admin -- organisers add <CALL> --reason "…"`), and upload two logs as two members into an open
   scheme.
2. Open `/organiser/activity`. Check:
   - taking part is 2, and uploaded in 7 days is 2;
   - this week's uploads are 2;
   - the scheme row shows 2 uploaded;
   - the Free plan card shows today's rows.
3. Move the test clock on 31 days (`X-WA-Test-Now`). Check:
   - both members are **Gone quiet** under Members;
   - a third member who entered without uploading shows **Entered, never uploaded**;
   - a callsign on the members list that isn't registered shows **Not registered**.
4. Change "Gone quiet after" to 60 days with a reason. Both members are Active again, and the audit
   log has `settings.activity_quiet_days`.
5. Press Download. The CSV matches the table, and the audit log has
   `organiser.activity_download`.
6. Sign in as a member who isn't an organiser. `/organiser/activity` and every
   `/api/v1/organiser/activity*` give 404.

## Every figure against a query (SC-002)

The rehearsal step compares each headline figure with a direct SQL query of `imports`, `entries`,
`players` and `list_periods` on the rehearsal database.

## The live site

Before anyone opens Activity, run the backfill as a dry run first:
`npm run admin -- activity backfill --env remote`. Then run it with `--reason` once the owner
approves, because it writes to the live database.
