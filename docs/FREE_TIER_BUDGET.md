# Free-tier budget

Constitution I: every request must fit Cloudflare's Workers **Free** plan. This document records
the limits we design to and the engine's measured costs against them.

## Limits designed to

As recorded in the constitution (from War Machines' verified figures): **10 ms CPU per
invocation**, 50 D1 queries per invocation, 100 bound parameters per statement, 100,000 Worker
requests a day, 5 M D1 rows read a day, 100,000 D1 rows written a day, 500 MB per database.

> **Not yet re-verified for Worked All.** Constitution I requires checking these against the
> official Cloudflare documentation before each release (002 T085). Do that, with the date and
> source links, before the first deployment.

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

- 2026-12-01: first measurements. Map 500×3 went from 7.3 ms to 3.3–3.7 ms in workerd after
  removing per-board closures, caching shared checks per QSO, memoising country lookups,
  building enrichment as a class, and skipping failure details in `mapQso`.
