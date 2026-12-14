# Quickstart: validating QRZ Logbook Sync

## Prerequisites

- radio-kit v0.9.0 is pinned. Migration 0022 is applied locally
  (`npx wrangler d1 migrations apply DB --local --config <your wrangler config>`).
- `.dev.vars` contains `QRZ_KEY_SECRET` (any 32 random bytes, base64) and `IP_HASH_SALT`.
- A QRZ stub: the tests serve recorded replies through `deps.fetch`. Fixtures are in
  `apps/worker/test/qrz/fixtures/` (OK page, short page, empty, AUTH, HTML error, LOGIDS).

## 1. Automated

```powershell
Set-Location L:\Projects\Radio\SDARC\WorkedAll-032
npm run typecheck; npm run lint; npm test
npx vitest run apps/worker/test/qrz          # links, relay, job, edits, golden, no-key search
npm run bench                                # "QRZ page 125" cold ≤ 8 ms
npm run build                                # main bundle ≤ 150 KB
$env:WA_E2E_PORT='8792'; npx playwright test tests/e2e/qrz.spec.ts
```

Expected results:

- The golden tests show a pull and an upload of the same records with identical credits, for
  US1, US2 and US3 (with an alias), and for US4 after an edit and a deletion.
- The no-key test finds the key nowhere in D1 dumps, logs or audit rows after every kind of pull
  (SC-005).

## 2. Device pull by hand (local)

1. Sign in as a synthetic member and go to the upload page.
2. Choose "Pull from QRZ", add a key with "On this device", and press Pull. The stub's records
   appear in the preview.
3. Send. The upload history shows a `qrz:<call>` import.
4. Press Pull again. One request is made and "Nothing new" is shown.

## 3. Daily pull by hand (local)

1. Add a site key, then set its `next_due_at` to now with SQL.
2. Run the scheduled handler (`curl "http://localhost:8787/__scheduled?cron=*/5+*+*+*+*"`).
3. The Account page now lists the pull.

## 4. Real QRZ check (once, before release, with the owner's key)

This step is run by the owner or with the owner present, against a test logbook. Confirm each
"verify" item in research R1, R2, R7 and R9:

- the reply encoding;
- the empty reply;
- whether `MODSINCE` covers inserts and combines with `AFTERLOGID`;
- `TYPE:LOGIDS` paging;
- the refusal reasons;
- CORS.

Record the findings in research.md and adjust the fixtures to match.
