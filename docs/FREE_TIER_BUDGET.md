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
- **Cold start.** Loading the country table (about 2 ms since 020, below) is far inside the 1 s
  startup limit.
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
| Load the compiled country table (JSON.parse + index), 266 KB | **3.3 ms** (020: about 2 ms, read-only view) | 2.9 ms | ≤ 3 ms (020) | Once per isolate, on its first request |

Browser upload preview (SC-004): 20,000 QSOs parsed, normalised and scored against the same three
contests take **1.7–1.8 s** on the main thread with Chrome DevTools "Mid-tier mobile" throttling
(4× CPU), and 0.34 s in an unthrottled Web Worker; target < 5 s. (CDP throttling doesn't reach Web
Workers, so the throttled figure is measured on the main thread with the same code.)

Measuring notes: local workerd's clock advances during computation (production freezes it) with
1 ms resolution, so each figure is the median of 15 samples of repeated runs. Baselines are in
`packages/rules-engine/bench/baseline.json`; a metric failing by more than 20% fails `npm run bench`.

## Reference-data stages, measured (003 T030, T033)

One cron trigger (`*/5 * * * *` since 005, ADR-0013; hourly before) runs at most one step per invocation (ADR-0007). With the real
AD1C file (`VER20261130`, 105 KB, 346 entities) the update didn't fit one step per stage, so the
heavy stages were split, never skipped. Measured 2026-12-01 with the CPU budget per step at 8 ms
(2 ms headroom):

| Step | workerd (wall, machine 40–70% busy) | Node (process CPU time) |
|---|---|---|
| check: fetch, peek marker, SHA-256 | 0.35–0.55 ms | — |
| parse 1/3: first half of the file, parse + compile + serialise | 3.8–4.3 ms | 4.1–4.5 ms |
| parse 2/3: second half | 2.7–3.2 ms | 2.7 ms |
| parse 3/3: merge halves, serialise the whole table, store | 4.0–4.2 ms | 3.4–3.9 ms |
| diff 1/2: entities and prefixes (both tables JSON-parsed, no lookup maps) | 6.4–6.7 ms | 4.7–5.6 ms |
| diff 2/2: exact calls, merge, summary | 5.5–6.8 ms | 3.7–5.0 ms |
| apply: 20 contests' changelog entries and rescore requests | < 0.1 ms | — |

A new file is therefore in use about 7 hours after the 6-hourly check that finds it (well inside
SC-001's 48 hours). Before splitting: parse in one step 6.9–9.1 ms CPU, diff in one step
9–12.8 ms (workerd). Gains came from not building lookup maps to diff, native `sort()`,
sorting only results, a parser fast path for plain prefixes, and a merge that extends the first
half's records in place. workerd figures are wall-clock and inflate with load from other
applications (see 002's SC-003 note); Node's `process.cpuUsage()` is the load-independent check.

Other reference-data budgets (003 T066, T075, T076; `npm run bench`, project `bench-worker`):

| What | Measured | Budget |
|---|---|---|
| Plan a members sync of 1,000 rows (read CSV, validate callsigns, plan) | 1.6–1.7 ms workerd; 0.8–1.0 ms Node CPU | ≤ 2 ms |
| `refDataFor`, cold: load the compiled country table | 2.30 ms workerd (020, 2026-12-04: the kit loads it as a read-only view; was 3.75–4.75 ms) | ≤ 4 ms (radio-kit's own target, settled by the owner in 020: ≤ 3 ms) |
| `refDataFor`: snapshot of a 5,000-member list | 1.05–1.15 ms | ≤ 2 ms |
| Rows written on a normal day (country file unchanged, 10 member changes, one invited club) | **179** | ≤ 10,000 (SC-006) |
| Rows written on a country-update day (new file applied to 20 open contests) | 171 | ≤ 10,000 |
| Rows written on the very first day (first file, 5,000 members, one club) | 20,614 | < 100,000 |
| Most D1 queries in one invocation | 29 | ≤ 45 |

Rows written are D1's own `rows_written` figures (index updates included), from 24 simulated
hourly invocations in Miniflare (`apps/worker/bench/daily-budget.bench-test.ts`).

## 004 entrant endpoints, measured (004 T079)

`apps/worker/bench/endpoints.bench-test.ts` (`npm run bench`, project `bench-worker`) calls each
endpoint end to end through the Worker in workerd with 5,000 members and 100 invited-club
callsigns loaded. CPU is the wall time less the time spent waiting for D1 (I/O, which isn't billed
as Worker CPU), averaged over 30 requests because workerd's clock ticks in whole milliseconds.
Measured 2026-12-02:

| Endpoint | CPU (mean) | Wall incl. local D1 (median) | D1 queries | Budget |
|---|---|---|---|---|
| `POST /auth/register` | 0.70 ms | 9 ms | 8 | ≤ 5 ms CPU, ≤ 10 queries |
| `POST /auth/login` | 0.50 ms | 6 ms | 6 | ≤ 5 ms, ≤ 10 |
| `POST /contests/:id/entry` | 0.57 ms | 10 ms | 10 | ≤ 5 ms, ≤ 10 |
| `POST /contests/:id/entry/declarations` | 0.43 ms | 8 ms | 8 | ≤ 5 ms, ≤ 10 |
| `POST /contests/:id/entry/withdraw` | 0.37 ms | 8 ms | 8 | ≤ 5 ms, ≤ 10 |

Entering never loads the country table: eligibility reads only the entrant's own list periods
(one indexed query) and the engine's `checkEntry` (research R8). Settings are read on each request
(one small query; no cache, so an organiser's change applies at once). Sign-in leftovers are
cleared by 003's weekly prune, at most 1,000 rows of each kind per run.

## 005 uploads and scoring, measured (005 T049–T051)

`apps/worker/bench/scoring.bench-test.ts` runs each request end to end through the Worker in
workerd, with 5,000 members loaded and three open contests: WAE 2027, Worked All Squares 2023 and
Worked All Members 2022 (17 boards), the last two moved to 2027. CPU is wall time less D1 waiting
time, reported as the **median** of 6–15 runs because this machine's timings vary by up to 50%
between runs; "cold" first empties the per-isolate caches (country table, list snapshots,
compiled contests). Measured 2026-12-02:

| Request | CPU (median) | D1 queries | Budget |
|---|---|---|---|
| Upload batch of 125, cold | 5–6 ms | 20 | ≤ 8 ms, ≤ 20 |
| Upload batch of 125, warm | 4 ms | 17 | ≤ 8 ms, ≤ 20 |
| Finish (Members, 17 boards), cold / warm | 2–3 ms / 1–2 ms | 24 / 21 | ≤ 8 ms, ≤ 45 |
| Job step, 500 contacts (cold size) | 3–4 ms | 18 | ≤ 8 ms, ≤ 45 |
| Job step, 1,000 contacts (warm size) | 6–7 ms | 17 | ≤ 8 ms, ≤ 45 |
| *(not budgeted)* a first batch that also enters 3 contests | 21–34 ms | 38 | see below |

What it took to get there, with the figures before each change:

- **Batches of 125, not 250** (research R4's fallback): a cold 250-record batch took ≈ 9 ms.
  `RECORDS_PER_BATCH` is 125, `MAX_BATCHES` 800 (100,000 contacts) and the per-entrant limit
  1,000 batches an hour.
- **Adaptive job steps** (R15's fallback, only where needed): 1,000 contacts when the contest is
  already compiled in the isolate, 500 when the step compiles it (`COLD_CONTACTS_PER_STEP`).
- **One D1 batch for an upload's context** (`scoring/snapshot.ts`): versions in force, list
  revisions, the entrant's list periods, entries and aliases for every open contest. A batch went
  from 41 queries (75 cold) to 17 (20 cold).
- **List snapshots cached per isolate by version** (a revision never changes) and read in one query.
- **List membership indexed** in the engine (`listMember` scanned every entry): mapping 250
  contacts for Worked All Members with 5,000 members went from 10.1 ms to 1.4 ms (Node). Results
  are unchanged; the engine's goldens pass.
- **Entering happens before the batches.** A batch that also enters the entrant in three contests
  (004 `ensureEntry`) costs 21–34 ms and 38 queries, over budget. The upload page enters the
  contests the log counts in (`POST /contests/:id/entry`) before sending; the server's auto-entry
  stays as a fallback for other clients.

### Rows written (SC-007, `busy-day.bench-test.ts`)

A stored contact costs **2.9 rows written** (8 entrants, 8,648 contacts, 3 contests, uploads and
finishes): D1 counts every index entry. Before the `contacts` table became `WITHOUT ROWID` with a
single secondary index it cost 4.9. Uploads stop at 70,000 rows a day, so the Free plan accepts
**≈ 24,000 new contacts a day** (≈ 12 logs of 2,000); later uploads get "uploads resume at 00:00
UTC" and continue the next day. SC-007 was restated to this.

### Re-score capacity (SC-005, `rescore-capacity.bench-test.ts`)

One scoring step per 5-minute cron invocation (288 a day), 500 maps cold or 1,000 warm:
**≈ 144,000 contact-contest maps a day if every step is cold, ≈ 288,000 if all are warm.** SC-005
was restated to 140,000 guaranteed; larger re-scores show the organiser an estimate (`npm run
scoring -- requests`), and `npm run scoring -- step` finishes them locally with no CPU limit.

### Browser preview (005 SC-001, `npm run bench:preview`)

The upload page's real preview (`previewLog`, the compiled country table as the site serves it,
three contests) of a 20,000-contact log on the main thread at 4× CPU throttling: **2.3 s**
(target < 10 s); it gives the same new-credit counts as 002's pipeline.

## 006 public pages, measured (006 T036, T037)

`apps/worker/bench/public.bench-test.ts` serves each public page end to end through the Worker in
workerd: 200 entrants in each of three contests (WAE 2027, Worked All Squares 2023 and Worked All
Members 2022 with 17 boards, moved to 2027), one of them with a real 1,200-contact log, and two
archived schemes. Every page is cached in D1 by a version (research R2), so four states matter:

- **cold:** a new isolate with nothing cached, so the page is built;
- **after a write:** the first view after a score write in the page's contest, in a warm isolate;
  the page is rebuilt, and so is anything it shares (the contest's standings);
- **stored:** a new isolate; the version and the stored JSON are read;
- **memo:** the same isolate again; only the version is read.

Measured 2026-12-02 (CPU median of 15; rows read the most of 15):

| Page | Cold | After a write | Stored / memo | Budget |
|---|---|---|---|---|
| Home | 0–1 ms, 26 queries, 3,176 rows | 0 ms, 16 queries, 1,977 rows | 2 / 1 queries, 8 / 7 rows | ≤ 8 ms, ≤ 45; ≤ 3 queries on a hit |
| Contest overview (Members) | 4 ms, 9 queries, 4,208 rows | 3–4 ms, 9 queries, 4,212 rows | 3 / 2 rows | as above |
| Activity (Members) | 0 ms, 5 queries, 54 rows | 0 ms, 56 rows | 3 / 2 rows | as above |
| Leaderboard, 200 entrants | 0 ms, 6 queries, 604 rows | 0 ms, 606 rows | 3 / 2 rows | as above |
| Entrant (WAE) | 2 ms, 22 queries, 3,551 rows | 0–1 ms, 10 queries, 622 rows | 3 / 2 rows | as above |
| Entrant (Members, 17 boards) | 7 ms, 22 queries, 7,662 rows | 5 ms, 10 queries, 3,822 rows | 3 / 2 rows | as above |
| Entrant (Members), standings already rebuilt | | 2 ms, 8 queries, 19 rows | | as above |
| Rules (Members) | 1–2 ms, 12 queries, 2,720 rows | 0 ms, 1 query, 8 rows | 9 / 8 rows | as above |
| Hall of Fame | 0–1 ms, 4 queries, 133 rows | 1 ms, 135 rows | 8 / 7 rows | as above |

**A day of 10,000 views and 200 score writes (SC-004).** Pessimistically, every write is in the
17-board contest and is followed by views of every shared page of it (home, overview with the
standings, activity and all 17 boards): 16,547 rows a write. Every other view is counted as an
entrant page rebuilt from the cached parts (19 rows). Together, **at most 3.5 million rows read a
day (70% of 5 million) and 14,000 cache rows written (14% of 100,000)**. Realistic days read far
less: most views are hits (2–9 rows), and only pages someone opens after a write are rebuilt.
Uploads and scoring (005) also read rows; they were not measured here.

What it took to get there, with the figures before each change:

- **Entrant pages share the contest's standings** (`standings:<contest>`, ranks and totals only) and
  keep their own part (breakdowns, grid and map, `progress:<contest>:<board>:<player>`) cached by
  the entrant's own score. Before, every score write in the contest made each entrant page
  re-rank all 17 boards: 14,015 rows and 6–12 ms per rebuild, and nearly every entrant-page view
  was a rebuild (about 15 million rows a day). Now a rebuild after a write costs 19 rows.
- **Ranking skips breakdowns** it never reads (`rankScores(…, { breakdowns: false })`), and a
  contest's scores and active entrants are read once for all boards (`scoreRowsByBoard`), not
  joined per board: 10,201 rows down to 3,800 for 17 boards.
- **The home page's top five comes from the board's own cached page**, so the two share a rebuild.
- **Recent activity walks its index newest first** (`CROSS JOIN` keeps `activity` as the outer
  loop; new index `activity_at`): the home page's activity read 8,230 rows, now about 10.
- **The contest overview counts entrants per board from the shared standings**, not with a
  join of scores, entries and players per board (10,201 rows).

**Browser timing (SC-001, `tests/e2e/public.spec.ts`).** On the phone project with 4G-like
throttling (9 Mbit/s, 170 ms latency) and 4× CPU, the leaderboard showed **274 ms** after one click
from the home page and **335 ms** on a full page load (target 2 s).

## 007 results, measured (007 T046)

`apps/worker/bench/results.bench-test.ts`: Worked All Members 2022 (17 boards) moved to 2027, with
200 entrants, taken through the lifecycle and finalised, then corrected once. Measured 2026-12-02:

| What | Cost | Budget |
|---|---|---|
| Lifecycle step on a quiet tick (nothing due) | 1 D1 query | added to every scheduled run |
| Finalising (organiser's command): 3,400 table rows, 201 certificates | 4,013 rows written (4.0%), 15 queries | ≤ 10% of 100,000 a day |
| A correction (revision 2) | 3,409 rows written (3.4%) | ≤ 10% |
| Results summary, cold / stored / memo | 1 ms, 6 queries, 3,612 rows / 3 queries, 5 rows / 2 queries, 4 rows | ≤ 8 ms, ≤ 45; ≤ 3 queries on a hit |
| A board's final table (200 rows), cold / stored / memo | 1 ms, 7 queries, 407 rows / 3 queries / 2 queries | as above |
| A final leaderboard, read from the record | 1 ms, 6 queries, 406 rows / 2 / 1 queries | as above |
| A certificate / a verification (not cached) | 0–1 ms, 4 / 3 queries, 6 / 5 rows | ≤ 8 ms, ≤ 45 |

Finalising and corrections run in the organiser's command, not in a request (constitution I); a
revision is written in chunks and published by one batch. A final contest's pages read its
recorded results, so later engine or reference-data changes cost nothing there.

## 008 organiser operations, measured (008 T031)

Every 008 command runs in the organiser's command on their own computer, never in a Worker request
(constitution I). Measured 2026-12-02 on a synthetic season-sized local database (200 entrants,
100,000 contacts, 100,418 rows in 48 tables):

| What | Cost | Budget |
|---|---|---|
| `admin status` | 1 D1 batch of 10 small queries (≤ 12, tested) plus a local folder scan | none to speak of |
| `admin backup` | 5 s; every row read once by the export plus one `COUNT(*)` per table: about 0.2 million rows read (4% of 5 million) | under 2 minutes (SC-007); ≤ 10% of a day's reads |
| `admin restore` | 194 s locally; writes every row again (about 100,000) | a season is over a day's 100,000 writes on the live site: the command warns first, and point-in-time recovery is the other route |
| `contest preview --stored` | 7 s; reads each entrant's contacts once, in pages of at most 1,000 rows (tested) | ≤ 100,000 rows read (2%) |
| `contest amend` | one batch (≈ 6 statements plus a job per entry), then normal re-scoring; `--now` re-scored 200 entrants in 31 s here | as 005's re-scoring capacity |
| Rules page after an amendment | one more query (the amendments) when its cache is rebuilt | ≤ 45 |

A remote backup blocks the live database while Wrangler exports it (Cloudflare's documentation),
so the runbook says to take backups at quiet times.

## 009 installation and deploys

Setup and deploy run on the organiser's computer or a GitHub runner, never in a Worker request.
What they put on the account, and what the site's two new endpoints cost:

| What | Cost | Free-plan limit |
|---|---|---|
| An installation | 1 Worker, 1 D1 database; nothing paid is enabled (SC-007) | 100 Workers and 10 databases per account; setup counts databases before creating one |
| `GET /api/v1/health` | 1 query (`SELECT 1`), tested | within the 10 ms and per-request query limits |
| `GET /api/v1/version` | no query, tested | as above |
| A deploy's smoke checks | about 10 requests: health, three or more version reads, home page, `/api/v1/config` | 100,000 requests a day |
| `npm run doctor` | read only: a handful of Wrangler reads plus one `usage_daily` row | none to speak of |
| Settings, country file and first contest at setup | a few hundred rows written once (the country file is the bulk) | 100,000 rows written a day |

Doctor reports today's rows written against 100,000 and the database's size against 500 MB, with
advice from 80%.

Limits re-checked on 3 December 2026 against Cloudflare's pages:
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/): 100 Workers per
  account, 10 ms CPU per request, 100,000 requests a day on Free.
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/): 10 databases per account,
  500 MB per database, 5 GB per account, Time Travel 7 days on Free.
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/): 5 million rows read and
  100,000 rows written a day on Free.

## 010 rules playground

The playground scores in the visitor's browser: **no Worker CPU per contact**. Its server reads are:

| What | Cost | Cache |
|---|---|---|
| `GET /api/v1/playground` | one version query; when it changes, 3 queries to rebuild (country version, list versions, public contests) and one write | `public_cache`, then the isolate memo |
| `GET /api/v1/contests/:id/document` | one version query; 1 query to rebuild | by the rules hash and status |
| The country table | the existing immutable `GET /refdata/country/:version` | browser and CDN, immutable |
| Signed-in lists | the existing private immutable `GET /refdata/lists/:name/:rev` | browser |

**Measured 2026-12-03:**
- **Speed (SC-002):** five synthetic logs of 4,000 contacts each (20,000) against WAE 2027's three
  boards scored in 250 ms in Node on this computer (`apps/web/bench/playground.bench-test.ts`).
  With 005's measured 5x phone factor that is about 1.2 s on a mid-range phone, under the 10 s
  target.
- **Bundle (SC-006):** the main chunk is 95.0 KB gzipped (94.6 KB after 009). The page is its own
  chunk (17.9 KB) and its worker another (28.7 KB). Presets and sample logs load only when chosen.

## 011 Callsign Bingo and per-period rules

**Measured 2026-12-03** (`apps/worker/bench/bingo-segments.bench-test.ts`, workerd). The contests
are WAE 2027, `bingo-2028` and the twelve-month `monthly-2028`, both moved to 2027, with batches of
125 (005's size):

| Step | CPU (median) | D1 queries | Budget |
|---|---|---|---|
| Upload batch, cold | 5 ms | 20 | ≤ 8 ms, ≤ 20 |
| Upload batch, warm | 4 ms | 17 | ≤ 8 ms, ≤ 20 |
| Finish, Bingo, warm | 1 ms | 22 | ≤ 8 ms, ≤ 45 |
| Finish, monthly (13 boards), warm | 1 ms | 20 | ≤ 8 ms, ≤ 45 |
| Finish, monthly, cold | 1–2 ms | 23 | ≤ 8 ms, ≤ 45 |

- **Cards cost no extra query on upload.** The open contests' seeds and the entrant's stored cards
  are one more statement in the upload's single context batch (a batch counts once). A card not yet
  stored is drawn in memory, and it is stored once, by the entry path.
- **Stored once:** a card is one `bingo_cards` row per entrant per contest, written on first need.
  The seed is one `contest_seeds` row per contest, written in the publish batch.
- **The reveal costs nothing extra:** `/rules` and `/cards` add a "revealed" flag to their version
  query, so the first request after uploads close rebuilds once. The contest overview's version
  adds the hour, because "this month" changes with time: at most one rebuild an hour per contest
  page.
- **Found while measuring:** contests compile in id order, so a contest sorting before WAE loaded
  the members list alone, and WAE then loaded its invited list in a second query (21 > 20). The
  upload now preloads every open contest's missing lists in one query (`preloadLists`), so the
  order no longer matters.
- **Bundle:** the main chunk is 96.1 KB gzipped (95.0 KB after 010): the card table and the months
  list are on entrant pages. The card checker is its own lazy chunk (1.4 KB, with the engine's card
  code shared with the playground's).

## 012 scheme library

The heaviest of the new presets is the Kilometre Club: a great-circle distance per contact.

**Measured 2026-12-03** (`apps/worker/bench/kilometre.bench-test.ts`, workerd). The contests are
WAE 2027 and `kilometre-2028`, moved to 2027. Batches are 125 contacts, every one with both
locators:

| Step | CPU (median) | D1 queries | Budget |
|---|---|---|---|
| Upload batch, cold | 4 ms | 20 | ≤ 8 ms, ≤ 20 |
| Upload batch, warm | 3 ms | 17 | ≤ 8 ms, ≤ 20 |
| Finish, warm | 2 ms | 20 | ≤ 8 ms, ≤ 45 |

The other presets use the same paths as earlier ones. The `suffixLetter` field is one string
operation per contact.

## 015 season watch

The watch itself runs on GitHub's free scheduled runs, not on Cloudflare. On the site it adds:

| What | Cost | Budget |
|---|---|---|
| Scheduler heartbeat | one upsert per scheduled run, writing a row at most every 15 minutes | ≤ 96 rows a day (0.1 % of 100,000); tested |
| Job failure count | none: set in the job's existing `job_state` update | 0 extra rows |
| `backup.taken` audit entry | one row per backup | about one a month |
| The daily status read and weekly summary | one D1 batch each, through Wrangler | reads only (5 million a day) |

The cron's frequency is unchanged, and no request path changes.

## 016 Parks & Peaks

Parks & Peaks adds the entrant's own references and a bonus credit for each place activated.

| What | Cost | Budget |
|---|---|---|
| Own references | 3 nullable columns on `contacts` (migration 0009): no extra row per contact | 0 extra rows |
| Bonus credits | at most one `credits` row per place activated, per entrant, per leaderboard: tens a season | well inside 100,000 rows a day |
| A contact sent again | its stored optional fields are read by the query that already counts the batch's stored contacts | 0 extra queries |
| Upload requests | the page sends smaller batches when contacts carry many optional fields, so each stays ≤ 128 KB | the server's limits are unchanged |

**Measured 2026-12-04** (`apps/worker/bench/parks-peaks.bench-test.ts`, workerd). The contests are
WAE 2027 and `parks-peaks-2028`, moved to 2027. Batches are 125 contacts. Half are with UK
stations, two in three carry a worked reference, and four in five carry an own reference from four
parks:

| Step | CPU (median) | D1 queries | Budget |
|---|---|---|---|
| Upload batch, cold | 4 ms | 20 | ≤ 8 ms, ≤ 20 |
| Upload batch, warm | 3 ms | 17 | ≤ 8 ms, ≤ 20 |
| Finish, warm | 1–2 ms | 20 | ≤ 8 ms, ≤ 45 |

The Kilometre Club bench gives the same figures as in 012. A first version read the stored optional
fields in a query of its own, which took a cold batch to 21 queries; the bench caught it, and the
read moved into the existing count.

## 021 club look and feel

- **Logo:** one request on a first visit (`/api/v1/club/logo?v=…`, up to 60,000 bytes, one D1 read).
  After that it is cached for a year until it changes.
- **Config:** `/config` stays at one D1 read; the logo's value is left out of it.
- **Fonts:** two static woff2 files (Inter and Roboto, latin, 48 KB and 43 KB), cached for a year
  under `/assets`. Static assets cost no Worker CPU.

## 024 organisers in the site

- **Requests:** every organiser request reads the role once (one indexed row). The organiser page and
  the header count run the status report, one D1 batch of 14 reads (the season watch runs the same
  one). `apps/worker/test/organisers/organisers.test.ts` holds the organiser page, the count, a rules
  check, a draft and a contest view to **at most 20 D1 queries each**.
- **Rules:** checking and storing a rules document is the engine's validation (documents are under
  9 KB; the body limit is 64 KB). The rules-page preview and the amendment's diff are computed in the
  organiser's browser, so they cost no Worker CPU.
- **Not in a request (constitution I):** finalising, corrections and the amendment's projected
  standings stay on the command line. A disallowance queues one entrant's re-scoring for the
  scheduled job.
- **Email:** optional, through Resend's API (ADR-0036; free plan 100 emails a day, 3,000 a month,
  one subrequest each) or Cloudflare's `send_email` binding (free to verified addresses only). There is at most one digest per
  organiser per day, sent by a light scheduled job (one status batch and up to about 10 sends), plus
  a note per organiser-list change.

## 025 re-running a past contest

- **Not in a request (constitution I):** the re-run is an organiser command in local Node, over
  D1. The dry run reads only (about a second for 41,000 contacts).
- **Rows written, measured in workerd:** a contact is 2 rows (its row and one index entry), a credit
  1 (since migration 0014: `credits` has no rowid and no other index; it was 3 before), a score row 3, and an entrant's set-up about 16 (player, import, entry, rerun_entrants, the
  version bump). A contest with a board per period writes about two credits a contact (the overall
  board and the period's).
- **The daily guard:** every step (a chunk of 125 contacts, a slice of 500 credits, an entrant's
  scores) runs only if it fits under `UPLOAD_ROWS_PER_DAY` (70,000) with what has been written that
  day. The run stops before the first step that wouldn't fit and carries on the next day, leaving
  room for scoring and sign-ins.
- **Scrabble 2026, rehearsed locally (T034):** 41,132 contacts, 81,526 credits and 252 scores. That
  is 329,195 rows over five runs of at most 69,918 each, about 5 s a run. The dry run's estimate was
  within 0.3%. A second run writes 3 rows.
- **After migration 0014 (credits without rowid):** a credit is 1 row, measured in workerd
  (`apps/worker/test/migration-0014.test.ts`). The Scrabble 2026 dry run now estimates about
  164,000 rows over **three** runs: about 83,000 for the contacts and 80,500 for the credits.

## 026 fun awards

- **Not in a request (constitution I):** fun awards are worked out only by organiser commands in
  local Node (`results fun`, `awards`, `finalise`, `correct`). The preview reads only and writes
  nothing.
- **Rows written:** about three per winner when a revision is published: its fun-award row (a
  table without rowids, so no extra index entry), its certificate and the certificate's index
  entry, plus the settings row and its audit row when switched on. A contest like Scrabble 2026
  writes fewer than 100 (tested in `apps/worker/test/fun/finalise.test.ts`).
- **Reads in a request:** the Results response adds two queries to its existing batch; a
  certificate adds one for its figure. The print-all page reads the current revision's fun
  certificates, one view each, at most 17 kinds' winners.

## 027 entrant avatars

| What | Cost | Notes |
|---|---|---|
| A badge | none | Drawn by the page from the callsign: no request, no row |
| A photo in a list (leaderboard, results) | one Worker request and one D1 row read per photo, only for a browser without that version | `loading="lazy"`, fixed sizes; a year's cache at the current version (research R6, R14) |
| A first visit to a 200-entrant board, every entrant with a photo | at most 200 requests, about 600 KB | Later visits cost nothing until a photo changes |
| The version beside each row | no extra query | A join in the board, entrant and results queries; a 200-row board makes the same number of queries with photos as without (`avatars-views.test.ts`, SC-006) |
| Saving a photo | one batch (4 statements), at most 10 a day per entrant | About 56 KB per photo; the check reads each byte once (radio-kit `inspectRaster`) |
| Storage | at most 56 KB approved plus 56 KB waiting per entrant | 1,000 entrants with photos ≈ 112 MB of a 500 MB database |
| Status report | no extra statement | The waiting count rides in the alias-requests query (budget 15 statements) |

The daily allowance is 100,000 requests; a club site has tens of visitors a day.

## 028 country flags

| What | Cost | Notes |
|---|---|---|
| A flag picture | no Worker request, no row | `/flags/<code>.png` is a static file served without the Worker (`run_worker_first` covers only `/api/*`); a week's browser cache |
| The flag beside a country name | no extra query | Worked out in the Worker from the contest's country file, already loaded |
| The flag beside a callsign | no extra query | `entries.home_entity`, read through joins the board, entrant, results and Hall of Fame queries already make (`apps/worker/test/flags/callsign-flags.test.ts` records the counts) |
| Keeping the home country | one `UPDATE` per score write, no row written when unchanged | `home_entity IS NOT ?3`; a re-run's step budget allows the one extra statement |
| The backfill command | one `UPDATE` per changed entry, once | `entrants home-countries`; a dry run reads only |
| A first visit to a 200-row leaderboard | one picture per country shown, 489 bytes on average, 1.8 KB at most | All 258 pictures total 126 KB. A board of English, Scottish, Welsh, Irish and German entrants adds about 3 KB. FR-020's 50 KB holds for any 27 countries, and about 100 at the average size |
| The main page bundle | +0.6 KB | The flag table (≈ 10 KB) loads only with the upload preview's lazy chunk |

## 029 year on the air

| What | Cost | Notes |
|---|---|---|
| Working out the figures | none on the site | `npm run admin -- wrapped <year>` runs in local Node; it reads every counting contact of each active member, paged 5,000 rows at a time, plus their earlier contacts (Scrabble 2026: about 40,600 rows) |
| Publishing | members + 2 rows written, in batches | One row per member (at most 8 KB of figures, never contacts), one for the club, one for the year; the audit row rides in the same batch. 100 members ≈ 102 rows (SC-003) |
| Measured | 6 members → 8 rows | The rehearsal's season (step 13): 6 stories, a club card of 6 members, 26 contacts and 8 countries |
| The link-preview picture | one row update at publish | Made once a year in local Chromium, 37 KB in the rehearsal; served with a year's cache by version |
| A member's story | one Worker request, 1 statement, no scoring | `GET /api/v1/wrapped/:year/:callsign` reads the callsign or alias and the row together; `no-cache` with an `ETag`, so a revisit is a 304 after the same one read (`view.test.ts`) |
| The club card | one request, at most 2 statements | Cached for 5 minutes |
| A `/wrapped/*` page view | one Worker request, 1 statement | `run_worker_first` now covers `/wrapped/*` so link previews carry the member's name; the rest of the page is the static app (`og.test.ts`) |
| `/home` and `/me` | one more small statement each | `/home` reads the newest edition showing, for the banner (one indexed row; its cache version includes it); `/me` reads the member's choice and years in its existing parallel batch |
| Storage | about 1 KB per member a year, 8 KB at most | The rehearsal's rows were 0.9–1.3 KB; the busiest member stays under 8 KB (`figures.test.ts`), so 100 members are at most 800 KB a year, of a 500 MB database |
| The main page bundle | +0.9 KB | The story, club card and share picture are lazy chunks (1.7, 1.3 and 1.9 KB) |

**2026 estimate:** reading about 40,600 contacts once, from the organiser's computer, and writing
about 100 rows; each view of a story or of a link preview costs one request and one indexed read.

## 030 organiser dashboard

| What | Cost | Notes |
|---|---|---|
| Keeping the summaries (the fold) | 4 more statements in the upload's last request; about 2 + 3 × schemes rows written | One staging row per scheme while the upload arrives, then one weekly row per scheme touched, one overall, one member row, and the staging rows deleted, all in one batch when the upload finishes (`fold.test.ts`). An upload into one scheme adds about 5 rows to the 30-contact upload's 85 |
| Members whose score went up | 1 more statement at the first finish of each scheme | Only when the score went up and it's the member's first rise that week (`improved.test.ts`) |
| The Activity overview | one request, 1 batch; 2,249 rows read for 300 members | Measured with 300 members, a 52-week season and 30 ledger days (`overview.test.ts` checks under 5,000) |
| The member list | one request, 1 batch; 2,413 rows read for 300 members | `members.test.ts` checks under 5,000 |
| A scheme's page | one request, 1 batch; 653 rows read | `scheme.test.ts` |
| Nearly there | one request, 2 or 3 small reads | The board's `scores`, then the credits of at most 20 near members (and their bingo cards); nothing re-scored (`nearly.test.ts`) |
| The CSV download | one request; one audit row written | `members.test.ts` |
| The backfill | none on the site | `npm run admin -- activity backfill` works it out in local Node; with `--reason` it writes about one row per scheme-week and one per member, all or nothing within the day's write budget (`commands.test.ts`) |
| Storage | about 50 bytes a scheme-week and a member | 52 weeks × 10 schemes is 520 rows a year |
| The main page bundle | unchanged | The Activity pages are lazy chunks |

**Estimate:** each upload writes about 5 more rows; an organiser looking at Activity a few times a
week reads a few thousand rows each time, about 1% of the daily read allowance.

## 033 year on the air motion and music

| What | Cost | Notes |
|---|---|---|
| The motion | none on the site | CSS in the story's lazy chunk; nothing new is fetched |
| Uploading the music | about 18 rows written, once | `npm run admin -- wrapped music set` runs locally and writes the chunks, the setting and the audit in one batch, within the day's write budget (`scripts/wrapped/music.test.ts`). The live track is 1.5 MB: 16 chunks |
| Playing a story's music | one request, at most 2 statements; 17 rows read for the whole live track | `GET /api/v1/wrapped/music?v=…` reads the setting, then only the chunks a byte range touches (a 2-byte range reads 2 rows; `music.test.ts`). Cached for a year by version, so a visitor downloads it once |
| `/config` | unchanged: still 1 statement | The music's details ride in the settings read it already makes |
| Storage | the track's size, at most 2 MB | Of a 500 MB database |
| The main page bundle | +0.1 KB (146.3 KB) | The Help credit and the config type; the music and motion are in the story's lazy chunk |
| The story's chunks | about 3.8 KB more, gzipped | Measured against main: the story's script 5.8 → 7.9 KB and its styles 2.5 → 4.1 KB; the member and club pages +0.1 KB (SC-005 allows 15 KB) |

**Estimate:** 20 members each watching their story a few times, and visitors to the club's, is a
few hundred track requests a year, each at most 17 rows read: nothing next to 5 million a day.

## 034 month bonus detail

| What | Cost | Notes |
|---|---|---|
| Scoring an upload | no extra statement | The detail is worked out from the credits already in memory and written in the same `scores` upsert |
| A period table | no extra statement | The detail is read in the same query as the scores (`period-detail.test.ts` compares a month's statement count with the whole-contest table's). A contest with secret bonuses reads its secrets once more on a rebuild |
| Finalise and correct | no extra statement | `result_rows` copies each row's detail inside its insert |
| Storage | at most 2,048 characters a row | Scrabble 2026: 220 month rows of about 120 characters, some 26 KB |
| The one-off backfill | the contest's credits read once; under 500 rows written | `results detail scrabble-2026 --apply`: one guarded update per month row (220 scores and 220 result rows), the version bump and one audit row |

**Estimate:** nothing a day beyond today's; the backfill once.

## 031 weekly newsletter

| What | Cost | Notes |
|---|---|---|
| Gathering an issue | 9,242 rows read for 300 members; a few dozen for 20 | Measured by `gather.test.ts`. Catch of the week is the largest part (about 5,600: 5 keys × the scheme's entrants, by primary key). Done twice a week (Sunday's preview, Monday's send), over a few five-minute runs of 3 sections each |
| Writes | about 10 rows a week | The issue row (created, a few cursor updates, rendered, sent), audit rows, the note; 12 weeks of issues kept |
| Storage | under 160 KB an issue | HTML under 100 KB (checked), text under 50 KB, facts under 64 KB |
| Email | one send a week, plus tests and copies (5 a day each) | One Resend call each, well inside its free 100 a day; the list is one address |
| The organiser pages | one small batch | The newsletter overview reads the settings and two issue rows |
| Status report | no extra statement | The failed-issue check rides on an existing query |

**Estimate:** about 20,000 rows read and 10 written a week for 300 members; negligible beside the
daily allowance.

## 032 QRZ logbook sync

| What | Cost | Notes |
|---|---|---|
| A page of 125 QRZ records, cold | 7 ms CPU median (max 10), 17 queries | `bench/qrz-page.bench-test.ts`: decode, parse and store through the upload path, 5,000 members, three contests. Under 8 ms, so the page stays at 125 (research R3) |
| The same, warm | 3 ms CPU median, 14 queries | |
| The first page for a member | 19 ms CPU, 35 queries | It also enters them in the open contests, as a first upload batch does; reported, not budgeted |

| A `qrz` job run | 2 QRZ requests at most, fetched together; one page stored per run at the cold cost | A reply left over when the 6 ms step budget is spent is dropped and asked for again next run (FR-012c) |
| 100 kept keys, one page of 20 each a day | every link pulled; worst 34 minutes after its due time; never more than 2 QRZ requests a run | `test/qrz/load.test.ts` (SC-004): five-minute runs for a day, each stored page charged 7 ms. A later pull is two runs (new records, then changed ones) |
| Writes per pull | an upload's writes for the page, plus one `qrz_records` row per stored contact and 1–2 `qrz_links` updates | A pull with nothing new: one request, one `qrz_links` update, no import (SC-003) |

Measured 2026-12-13.

## 035 ADIF log download

The browser writes the file. radio-kit's `qsoToAdif` takes 250 ms in workerd for 100,000 contacts,
far over the 10 ms a request may use, so the Worker only hands over pages (ADR-0037).

| What | Cost | Notes |
|---|---|---|
| A page of 1,000 contacts | 1 ms CPU median (max 2), 4 queries | `bench/contact-download.bench-test.ts`, through the route, a 100,000-contact log. Keyset page over `contacts_player_time`, rows as arrays |
| Rows read by a page | 1,001 for 1,000 sent | D1's own count for the page query (the extra row says there is another page). The ledger counts the rows returned |
| A whole 100,000-contact log | 100 pages plus a start; about 100,100 rows read; 1.1 s locally | Typical logs of a few thousand contacts are a handful of requests |
| A start | 2 index lookups (first and last contact), 2 writes (`contact_downloads`, audit), 1 rate-limit write | A member with no contacts spends nothing |
| Writes per page | 2 (`contact_downloads`, `usage_daily`) | About 200 for the largest log |
| Daily cap | 1,000,000 rows read (20% of 5 million) across all downloads | Counted in `usage_daily.download_rows`; starts and pages refused until 00:00 UTC. At most one page per running download goes over |
| Per member | 3 starts an hour (fixed window) | Abandoned downloads count |
| Writing the file in the browser | 100,000 contacts in about 0.25–0.35 s | radio-kit `bench/adif-write.bench-test.ts` (workerd 250 ms, Node 340 ms) |

Measured 2026-12-15.

## Durable Object CPU on the Free plan, measured (ADR-0041 check 1)

Cloudflare's Durable Objects limits page (modified 2026-12-22) gives 30 s of CPU per request with
no plan qualifier, but its FAQ says Durable Objects share the Workers per-invocation limits (10 ms
on Free). A throwaway Worker on this installation's Free account (`worked-all-do-cpu-spike`,
deployed and deleted 2026-12-23) settled it. Each request ran a fixed number of xorshift rounds;
the CPU times are Cloudflare's own, from `wrangler tail`.

| Invocation | CPU (ms) | Outcome |
|---|---|---|
| Worker `fetch` | 9–16 | ok |
| Worker `fetch` | 213–235 | ok (over the documented 10 ms: occasional leeway, not designed to) |
| Worker `fetch` | 1,804–2,020 | `exceededCpu` (error 1102), 3 of 3 |
| Durable Object RPC | 226–3,349 | ok |
| Durable Object RPC | 26,269 | ok |
| Durable Object RPC | 32,000 | `exceededCpu` (error 1101 to the caller) |
| **Durable Object alarm** | 8, 2,139, **11,433** | **ok, first attempt, no retries** |

- **A Durable Object gets the 30 s default on the Free plan, alarms included.** The 10 ms limit
  applies to the Worker's own invocations only.
- **The Free plan accepted a SQLite-backed class** declared with the `migrations` form
  (`new_sqlite_classes`) under Wrangler 4.170.0.
- **A busy object delays calls to it.** While an alarm ran 2.1 s of CPU, an RPC call on another
  instance took 2.2 s instead of milliseconds, so it seems to have waited for the same isolate.
  ADR-0041's 1 s of CPU per alarm bounds how long a `kick()` can wait.

### D1 from a Durable Object (ADR-0041 check 2)

A second throwaway Worker (`worked-all-do-d1-spike`, with its own D1 database `worked-all-do-d1-spike`;
both deployed and deleted 2026-12-23) bound D1 as `DB` and used it from the object's `this.env.DB`.

| Test | From an RPC call | From an alarm | From the Worker (control) |
|---|---|---|---|
| Insert, then read the row back | ok | ok, first attempt | sees the rows both wrote |
| Sequential single queries | 1,000 ok; the 1,001st refused | 1,000 ok; the 1,001st refused | 1,000 ok; the 1,001st refused |
| `db.batch()` of 60 statements | ok | ok | not run |
| Wall time per sequential query | 8–22 ms | 11.5 ms | 7–9 ms |

- **A Durable Object uses the Worker's D1 binding with no extra setup**: declare it in
  `d1_databases` as now; the object reads it from `this.env`.
- **Design to 50 queries per invocation, in the object too.** The refusal is the documented one
  ("Too many API requests by single Worker invocation"), but it came at 1,000, the Paid value. The
  [D1 limits][dl] page (modified 2026-11-30) still gives "1000 (Workers Paid) / 50 (Free)", and
  `limits.subrequests` can't be raised above 50 on Free. As with the CPU leeway above, this
  account enforces more loosely than documented; nothing may rely on it. A batch counts as one
  query, so a bigger scoring step needs batches, not more queries.
- **D1 time is wall time, not CPU.** At about 10 ms a round trip, a step is bounded by its number
  of queries, not by the 30 s of CPU: keep a step to a few batched reads and one batched write.
- **The first calls after deploying a new class can fail.** Two writes in the first seconds got
  `internal error` (1101) and one call 1042, then everything passed. Setup and deploy (check 4)
  should expect this, and the cron fallback (ADR-0041 decision 6) covers it in use.

### Re-score capacity through the runner (ADR-0041 check 3)

A prototype `ScoringRunner` (branch `spike/adr-0041-scoring-runner`, not on `main`) was benched in
workerd by `apps/worker/bench/runner-capacity.bench-test.ts`. Two entrants with 10,810 contacts
each, and a country-file change touching every contact. The runner was cold at the start, with up
to 15,000 contacts a step, 40 queries an alarm, and alarms 1 s apart.

| Alarm | Steps | Maps | Queries | Rows read | Rows written | CPU (this machine) |
|---|---|---|---|---|---|---|
| 1 | scan, then the first job to the end | 10,810 | 8 + 25 | 21,926 | 14 | 154 ms |
| 2 | the second job to the end | 10,810 | 29 | 21,891 | 8 | 90 ms |

- **21,620 contacts re-scored in about 1.7 s**, two alarms. The cron, at 500–1,000 contacts every
  5 minutes, takes 22–44 runs (about 2–3½ hours) for the same change.
- **A step makes up to 29 queries** (the final step of a request: the job's last step and the
  request's completion). The runner allows 30 a step and 40 an alarm, under the documented 50; a
  second step runs in an alarm only after a light first one (a scan).
- **CPU:** 11.3 µs a map here, 154 ms for the heaviest alarm. The Free-plan spike above ran the same
  loop about 5 times slower on Cloudflare than on this machine, so a full alarm is expected to take
  about 0.8 s there, inside the ADR's 1 s and far inside 30 s. That is an estimate, not a
  measurement.
- **Rows read are the new ceiling.** About 2,000 rows are read per 1,000 maps, against 1 written.
  If scoring takes half of the account's 5 million rows read a day, that is **about 1.2 million maps
  a day**, against 144,000–288,000 for the cron. The write guard (90,000 rows) and the alarm
  ceiling (20,000 a day) allow far more for a change like this one.

### Setup and deploy with the runner (ADR-0041 check 4)

Run on 2026-12-23 with throwaway installations in this account (both deleted afterwards):

- **An existing installation, upgraded.** `wa-adr41-upgrade` was set up from `main` (0.1.453), given
  an entrant, then deployed from the branch (0.1.454). `npm run deploy` passed all 8 steps; Wrangler
  created the class from the `new_sqlite_classes` migration. Every table's row count was unchanged
  except `scheduler_heartbeat`, which the cron writes. `npm run doctor`: no problems.
- **A fresh fork.** `npm run setup -- --yes …` from the branch: all 12 steps, then `npm run doctor`:
  no problems.
- **The runner on Cloudflare.** A re-score request queued in each installation's database was
  completed at the next cron run. The cron logged `"runner":"kicked"` and did not step itself (8 ms
  CPU); the `kick` call took 55–83 ms; the runner's alarm ran 1 s later (7 queries, 9 ms CPU). A
  new installation's first cron ran about 8 minutes after its trigger was created (15:40 for a
  trigger made at 15:32), so its first scoring waited that long.
- **Wrangler warns, harmlessly.** Commands that open a local proxy to reach D1 (`setup`, `deploy`,
  the admin CLI) print "You have defined bindings to the following internal Durable Objects… These
  will not work in local development". Publishing is unaffected; locally the cron scores alone.
- **The account's 5 cron triggers.** The fresh setup's first run stopped at step 11: production
  Worked All, War Machines and the upgrade installation held 3 of the account's 5 Free-plan cron
  triggers, and other Workers held the rest. Unrelated to the runner, but every extra installation
  in one account needs a free trigger.

## Scoring runner (039)

The runner (ADR-0041, spec 039) re-scores in rounds 1 s apart while work remains. Its limits, and
what the bench (`apps/worker/bench/runner-capacity.bench-test.ts`, 2026-12-23) measured against them:

| Limit | Value | Measured |
|---|---|---|
| Rounds a UTC day | 20,000 (20% of 100,000 Durable Object requests) | 21 rounds for 205,390 contacts |
| Queries a round | 40 (the documented Free limit is 50; 31 are kept for one step) | at most 31 |
| Rows read by scoring a day | 2,500,000 (half the account's 5 million; owner, 2026-12-23) | about 2,017 per 1,000 contacts re-checked, so about 1,240,000 re-checks a day |
| Rows written | the existing 90,000-row scoring guard | 20 for 20,539 contacts and 155 for 205,390, for a change that moved no credit |
| CPU a round | the Free plan's 10 ms is per request; a round's work is bounded by 15,000 contacts a step | at most 116 ms of wall time on this machine, including local D1 |

- **20,539 contacts** re-scored in 3 rounds, about 2.6 s with the 1 s between rounds (SC-002: within
  1 minute). **205,390 contacts** in 21 rounds, about 25.7 s (SC-002: within 15 minutes).
- **A day:** the read guard is the limit, at about 1.24 million re-checks (SC-003: at least 1 million).
  Rows written and rounds allow far more.
- **Every stepper counts its reads:** the runner, the cron, the uploader's page and `npm run scoring
  -- step` all add their rows read to `usage_daily.scoring_rows_read`, and all pause at the guard
  until 00:00 UTC.
- **Per installation:** the read guard is counted per installation. Two installations in one account
  share the account's 5 million rows read a day, so together they can use all of it.
- **CPU in production** is checked on Cloudflare by the quickstart's check (spec 039 T036). If the
  heaviest round's CPU there is over 5 s, `RUNNER_CONTACTS_PER_STEP` is lowered.

## What this means for the website (features 005, 009)

1. **Cold start is the tight case.** A first request on a new isolate pays for loading the country
   table (3.3 ms) *and* scoring its batch (up to 3.7 ms at 500 QSOs × 3 heavy contests), about
   7 ms of the 10 ms before D1 and JSON work. Options, in order of preference:
   - **Upload batches of 250 QSOs** (not War Machines' 500): halves the scoring cost per request.
     (005 went further, to 125: see the 005 section above.)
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

- 2026-12-23: spec 039, the scoring runner (section above): 20,539 contacts re-scored in about 2.6 s
  and 205,390 in about 25.7 s; at most 31 queries a round; about 1.24 million re-checks a day by the
  new 2,500,000-row read guard, which every scoring step now counts.
- 2026-12-23: ADR-0041 checks 3 and 4 (sections above): through a prototype runner, 21,620 contacts
  re-scored in 2 alarms (about 1.7 s); up to 29 queries a step; rows read (about 2 per map) bound it
  to about 1.2 million maps a day. Setup, deploy and doctor handle the class, fresh and upgraded.
- 2026-12-23: ADR-0041 check 2 (section above): a Durable Object reads and writes D1 through
  `this.env.DB` from RPC calls and alarms. Queries were refused after 1,000 per invocation (Worker and
  object alike), not the documented Free 50; we keep designing to 50.
- 2026-12-23: ADR-0041 check 1 (section above): on the Free plan a Durable Object's RPC and alarm
  invocations get the 30 s default CPU limit (alarm ok at 11.4 s; RPC stopped at 32 s), not the
  Worker's 10 ms.
- 2026-12-13: 032 QRZ logbook sync (section above): at most 2 QRZ requests a run; 100 kept keys a
  day are pulled at most 34 minutes late; one `qrz_records` row per pulled contact.
- 2026-12-13: 031 weekly newsletter (section above): about 9,300 rows read per gather for 300
  members, twice a week; about 10 rows written a week; one email a week.
- 2026-12-13: 030 organiser dashboard (section above): about 5 rows more per upload for the
  weekly summaries; each Activity page is one batch reading under 2,500 rows for 300 members.
- 2026-12-13: 029 Year on the Air (section above): figures worked out locally; members + 2 rows
  per publish; one read per story; `/wrapped/*` now runs the Worker first, one read per page view.
- 2026-12-12: 028 country flags (section above): static pictures, no added reads; one guarded
  `UPDATE` per score write; main chunk +0.6 KB.
- 2026-12-12: 027 entrant avatars (section above): pictures cost one request and one row read per
  photo per browser and version; no extra queries for the version; up to 112 KB of storage per
  entrant.

- 2026-12-11: migration 0014 (credits without rowid): a credit is 1 row written instead of 3, for
  uploads, rescoring and re-runs alike. Every credits query still seeks by the primary key
  (tested). "What to work next" seeks by contest only, so it reads about twice the rows it did:
  accepted. Scrabble 2026's re-run drops from about 330,000 rows over five days to about 164,000
  over three.
- 2026-12-11: 026 fun awards (section above): computed locally; fewer than 100 rows for a revision;
  no new work in requests beyond two reads in the results batch.
- 2026-12-11: 025 re-running a past contest (section above): every write step under the 70,000-row
  guard; Scrabble 2026 is about 330,000 rows over five days, measured locally.
- 2026-12-05: 024 organisers in the site (section above): organiser requests at most 20 D1 queries
  (tested); preview and diff in the browser; finalising stays local; optional email, verified
  addresses only on the free plan.
- 2026-12-04: 016 Parks & Peaks (section above): 3 columns, no extra row per contact; bonus
  credits at most one per place per entrant per leaderboard; upload batches unchanged (cold 20
  queries, warm 17); the upload page keeps each request within 128 KB.
- 2026-12-03: 013 go-live readiness. Nothing new runs in a request. A country-file or list update
  now ends with one UPDATE that re-stamps the reference versions on the score rows its re-score
  didn't touch (research R2 in spec 013). That writes at most one row per entrant per board, once
  per update: for WAE 2027 about 150 rows a month, against 100,000 a day. The launch check reads
  one batch and a few metadata calls.
- 2026-12-03: 012 scheme library (section above): distance scoring within the batch budget (cold
  20 queries, warm 17).
- 2026-12-03: 011 Callsign Bingo and per-period rules (section above): upload batches unchanged
  (cold 20 queries after the one-query list preload, warm 17); finish ≤ 23 queries; cards stored
  once; the seed's reveal costs one rebuild; main chunk +1.1 KB.
- 2026-12-03: 010 rules playground (section above): 0 Worker CPU per contact; two cached reads; 20,000
  contacts in 250 ms; main chunk +0.4 KB.
- 2026-12-03: 009 installation and deploys (section above): one Worker and one database per
  installation; health one query, version none; Free-plan limits re-checked and cited.
- 2026-12-02: 008 organiser operations measured (008 section above): backup 5 s and about 4% of a
  day's reads for a season; restores replay every row, so the live site's second route is
  point-in-time recovery.
- 2026-12-02: 007 results measured (007 section above): finalising 200 entrants × 17 boards writes
  ≈ 4,000 rows; results and certificate requests ≤ 1 ms and ≤ 7 queries.
- 2026-12-02: 006 public pages measured (006 section above): shared standings, per-entrant
  progress, ranking without breakdowns, activity index; 10,000 views a day ≤ 70% of rows read.
- 2026-12-02: 005 uploads, scoring, rows written, re-score capacity and the browser preview
  measured (005 section above); batches of 125; SC-005 and SC-007 restated.
- 2026-12-02: 004 entrant endpoints measured (table above).

- 2026-12-01: Free-plan limits verified against the four Cloudflare pages above (002 T085); all
  constitution figures unchanged. Added D1's 50 MB result, 100 KB statement and 2 MB row limits,
  the 1 s startup limit, and batch-counts-as-one-query.
- 2026-12-01: first measurements. Map 500×3 went from 7.3 ms to 3.3–3.7 ms in workerd after
  removing per-board closures, caching shared checks per QSO, memoising country lookups,
  building enrichment as a class, and skipping failure details in `mapQso`.
