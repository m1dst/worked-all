# Contract: the `qrz` scheduled job

**Schedule entry** (after `scoring`):

```ts
{ job: 'qrz', due: (c) => qrzDue(c), next: (now) => now + 5 * 60_000 }
```

`qrzDue` is true when all of these hold:

- `QRZ_KEY_SECRET` is set;
- `uploadsOpen` is true;
- at least one scheme is open for uploads;
- a site link that is not paused has `next_due_at ≤ now` or `check_due_at ≤ now`.

It is one indexed query.

## One run

1. Load up to 2 due links, ordered by `min(next_due_at, check_due_at)`. Open each sealed key, AAD =
   link id.
2. Work out each link's next request from `pull_state`:
   - first pull: `BETWEEN:first_from+today`, then pages by `AFTERLOGID`;
   - later pulls: `MODSINCE`/`AFTERLOGID` per research R1;
   - check: `TYPE:LOGIDS`.
3. Fetch both requests with `Promise.all`; waiting costs no CPU.
4. For each reply in order, while CPU used < `STEP_CPU_MS`:
   - records:
     1. parse;
     2. give records with no station the link's callsign;
     3. run the scoring store as an import batch (`source 'qrz:<call>'`);
     4. link the logids;
     5. handle edits (R7);
     6. save `pull_state` / `last_logid`;
   - logids: compare against `qrz_records` in the page's id window, and exclude what has gone;
   - errors: record the outcome, and pause or back off (R6).
5. When a link's sequence ends:
   - set `next_due_at`, or `check_due_at` for a check;
   - clear `pull_state`;
   - finish the import (queue its scoring as `/finish` does);
   - audit `qrz.pull` or `qrz.check`.
6. Return `{outcome: 'ok', counts: {links, pages, added, changed, removed}, again: anyStillDue}`.
   Replies that weren't processed are dropped.

The run never logs the key, the sealed key or the reply text.
