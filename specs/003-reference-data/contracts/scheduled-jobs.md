# Contract: scheduled reference-data jobs

One cron trigger, `*/5 * * * *` (every 5 minutes since 005, ADR-0013; it was `23 * * * *`). Each invocation:

1. **freeze** (always; cheap): `UPDATE contest_refdata SET frozen_at = now WHERE frozen_at IS NULL
   AND uploads_close_at <= now`.
2. **one heavy step**, the first due in this order:
   | Job | Due | Step |
   |---|---|---|
   | `country-stage` | staging row exists | advance one step: parse (3 invocations: each half of the file, then the merge), diff (2: entities and prefixes, then exact calls), apply (research R2; docs/FREE_TIER_BUDGET.md) |
   | `country-check` | every 6 h | conditional fetch (ETag / Last-Modified kept in the job cursor); peek the marker; stage `fetched` with the raw file and its SHA-256, or record not-modified / refusal |
   | `members-sync` | daily, first run after 03:00 UTC | fetch CSV, plan, apply or hold |
   | `invited-sync` | daily, for each club with a CSV secret, one club per run (the cursor remembers the next club) | as members; the 20% hold is per club |
   | `prune` | weekly | delete unreferenced country versions older than 180 days, finished staging, rescore requests done > 90 days ago |
3. log one JSON line: `{event: "refdata_jobs", job, outcome, ms, counts}`; no callsigns, no URLs.

Budgets (gates in `apps/worker/bench/`): each step ≤ 8 ms CPU in workerd with the real country
file; ≤ 45 D1 queries (batches count as one); rows written on a normal day ≤ 10,000 (SC-006).

Failure handling: a step that throws records `last_status = error` and its reason (URLs and
callsigns scrubbed), and is retried at the next due time; a refusal never replaces data in force (FR-003, FR-015).

Configuration (Worker env; set by feature 009 setup, never committed):

| Name | Kind | Meaning |
|---|---|---|
| `MEMBERS_CSV_URL` | secret | published CSV of the membership sheet |
| `MEMBERS_CSV_COLUMN` | var | callsign column name (default `Callsign`) |
| `INVITED_CSV_URLS` | secret | JSON `{ "SWINDON": "<url>", … }`, optional |
| `COUNTRY_FILE_URL` | var | default `https://www.country-files.com/cty/cty.dat` |
