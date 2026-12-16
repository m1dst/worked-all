# Quickstart: checking contact downloads

## Kit (in `../radio-kit`)

1. `npm test`: the writer's unit and round-trip tests pass, including the fixtures (contracts/kit.md).
2. `npm run bench`: the `qsoToAdif` case shows 100,000 records written well under 1 s.

## Worked All, local

Use the kit through a local link until it is tagged (research R1).

1. `npm test`: the Worker tests cover:
   - start, paging, the cursor with tied times, and `as_of` freezing;
   - another entrant's id → 404, switch off → 403, the limit → 429, the daily guard → 503;
   - the audit rows, and the organiser switch and its audit.
2. `npm run test:e2e -- contact-download` (new `tests/e2e/contact-download.spec.ts`):
   - sign in as the fixture entrant;
   - download, and parse the saved file with `parseAdif`: one record per stored contact, oldest
     first (SC-002);
   - upload that file back in merge mode: 0 added, 0 changed (SC-003);
   - switch off as an organiser: the account page shows the off message, and a started download
     stops with nothing saved;
   - axe at 320 px on both sections.
3. `npm run bench` (new `apps/worker/bench/contact-download.bench-test.ts`): a 1,000-row page cold
   is ≤ 8 ms CPU, and a 100,000-contact download completes (SC-004). Record the results in `docs/FREE_TIER_BUDGET.md`.
4. `npm run build`: the main bundle is still under 150 KB, and the writer sits in its own chunk
   (SC-005).

## Live (after merge, which deploys)

- Download your own log from the Account page, and open it in a logging program.
- On the Organiser page, switch downloads off and back on with a reason. Check both audit rows.
