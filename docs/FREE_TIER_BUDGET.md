# Free-tier budget

Constitution I: every request must fit Cloudflare's Workers **Free** plan. This document records
the limits we design to and the engine's measured costs against them.

## Limits designed to

**Verified 2026-12-01** against the official Cloudflare documentation (002 T085). Every figure the
constitution records still holds. Re-verify before each release (constitution I) and add a line to
the history below.

| Limit (Free plan) | Value | Source (page modified) |
|---|---|---|
| CPU time per HTTP request (and per Cron Trigger) | **10 ms** (error 1102 when exceeded; waiting on D1 or fetch doesn't count) | [Workers limits][wl] (2026-11-25) |
| Worker requests | 100,000 a day, reset at 00:00 UTC (error 1027 when exceeded) | [Workers limits][wl], [Workers pricing][wp] (2026-11-18) |
| Memory per isolate | 128 MB | [Workers limits][wl] |
| Worker startup time | 1 s (error 10021) | [Workers limits][wl] |
| Worker size | 64 MiB uncompressed; no compressed limit | [Workers limits][wl] |
| Subrequests per request | 50 | [Workers limits][wl] |
| Cron Triggers per account | 5 | [Workers limits][wl] |
| Workers per account | 100 | [Workers limits][wl] |
| Environment variables | 64 per Worker, 5 KB each | [Workers limits][wl] |
| Request body | 100 MB (set by the domain's Cloudflare plan, not Workers) | [Workers limits][wl] |
| D1 queries per Worker invocation | **50**; a `db.batch()` counts as **one** | [D1 limits][dl] (2026-11-30) |
| D1 bound parameters per query | 100 | [D1 limits][dl] |
| D1 SQL statement length | 100 KB | [D1 limits][dl] |
| D1 row, string or BLOB size | 2 MB | [D1 limits][dl] |
| D1 query result size | 50 MB (new from 2026-11-04) | [D1 limits][dl] |
| D1 query (and whole batch) duration | 30 s | [D1 limits][dl] |
| D1 columns per table | 100 | [D1 limits][dl] |
| D1 database size / account storage / databases | 500 MB / 5 GB / 10 | [D1 limits][dl], [D1 pricing][dp] (2026-10-30) |
| D1 rows read | 5 million a day, reset at 00:00 UTC | [D1 pricing][dp] |
| D1 rows written | 100,000 a day, reset at 00:00 UTC; over either daily limit, D1 queries fail until the reset | [D1 pricing][dp] |
| D1 Time Travel | 7 days | [D1 limits][dl] |

[wl]: https://developers.cloudflare.com/workers/platform/limits/
[wp]: https://developers.cloudflare.com/workers/platform/pricing/
[dl]: https://developers.cloudflare.com/d1/platform/limits/
[dp]: https://developers.cloudflare.com/d1/platform/pricing/

What these mean for the design (features 003–009):

- **Rows written is the scarce daily resource.** 100,000 a day covers about 100,000 stored QSOs or
  credits on a quiet day. A full rebuild of a busy contest must be spread over days or done
  incrementally. Uploads should store only what scoring needs.
- **Batch statements.** A `db.batch()` counts as one query, so an upload batch can write many rows
  within the 50-query limit; each statement still has 100 bound parameters and 100 KB at most.
- **Cron.** Five triggers per account cover country-file refresh, membership sync and backups with
  room to spare. A cron run has the same 10 ms CPU limit as a request.
- **Cold start.** Loading the country table (3.3 ms, below) is far inside the 1 s startup limit.
  Whether loading it at module scope keeps it out of the first request's 10 ms isn't stated in the
  docs; feature 005 must measure it in a deployed Worker before relying on it.

## Rules engine, measured (002 T079, T080)

Measured 2026-12-01 on the maintainer's Windows 11 workstation with the real AD1C country file
(`VER20261130`). Workload: 500 realistic QSOs (varied countries, bands, modes, locators) against
three open contests: Worked All Europe 2027, Squares 2023, and Members 2022 (the heaviest preset,
with 17 leaderboards). Run with `npm run bench` (workerd and Node) and `npm run bench:preview`
(browser).

| What | workerd | Node | Budget | Notes |
|---|---|---|---|---|
| Map 500 QSOs × 3 contests (enrich, evaluate every board) | **3.3–3.7 ms** | 3.6–4.4 ms | < 4 ms | Per upload batch |
| Reduce 2,000 winning credits on one board | 0.31 ms | 0.40 ms | < 1 ms | Per entrant and board touched |
| Compile a contest (uncached) | 0.01–0.03 ms | 0.01–0.03 ms | < 5 ms | Cached per isolate |
| Load the compiled country table (JSON.parse + index), 266 KB | **3.3 ms** | 2.9 ms | (reported) | Once per isolate, on its first request |

Browser upload preview (SC-004): 20,000 QSOs parsed, normalised and scored against the same three
contests take **1.7–1.8 s** on the main thread with Chrome DevTools "Mid-tier mobile" throttling
(4× CPU), and 0.34 s in an unthrottled Web Worker; target < 5 s. (CDP throttling doesn't reach Web
Workers, so the throttled figure is measured on the main thread with the same code.)

Measuring notes: local workerd's clock advances during computation (production freezes it) with
1 ms resolution, so each figure is the median of 15 samples of repeated runs. Baselines are in
`packages/rules-engine/bench/baseline.json`; a metric failing by more than 20% fails `npm run bench`.

## What this means for the website (features 005, 009)

1. **Cold start is the tight case.** A first request on a new isolate pays for loading the country
   table (3.3 ms) *and* scoring its batch (up to 3.7 ms at 500 QSOs × 3 heavy contests), about
   7 ms of the 10 ms before D1 and JSON work. Options, in order of preference:
   - **Upload batches of 250 QSOs** (not War Machines' 500): halves the scoring cost per request.
   - Make the compiled country table smaller or faster to load (radio-kit 001 T045's 2 ms target
     isn't met yet: 3.3 ms measured).
   - Load the table lazily only when a contest needs country fields.
2. **Turn off esbuild's `keep_names` in the production Worker build** (`wrangler.jsonc`:
   `"keep_names": false`). Profiling showed that wrapping every new function for its name
   dominated the engine's cost before the hot path was rewritten to create no closures. The
   engine now avoids it, but other code may not.
3. **Hot-path rule for engine code:** no closures, object spreads or array copies per QSO per
   board. Shared checks are computed once per QSO and reused across boards (research R11).

## History

- 2026-12-01: Free-plan limits verified against the four Cloudflare pages above (002 T085); all
  constitution figures unchanged. Added D1's 50 MB result, 100 KB statement and 2 MB row limits,
  the 1 s startup limit, and batch-counts-as-one-query.
- 2026-12-01: first measurements. Map 500×3 went from 7.3 ms to 3.3–3.7 ms in workerd after
  removing per-board closures, caching shared checks per QSO, memoising country lookups,
  building enrichment as a class, and skipping failure details in `mapQso`.
