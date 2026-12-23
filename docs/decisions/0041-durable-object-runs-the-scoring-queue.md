# ADR-0041: A Durable Object runs the scoring queue

**Status:** Accepted (owner, 2026-12-23), after all four checks below passed · **Date:**
2026-12-23 · **Amends:** ADR-0013 (scoring's cadence only) and constitution Principle I (1.2.0) ·
**Prototype:** branch `spike/adr-0041-scoring-runner` · **Implementation:** spec 039 (release A #54, release B #56)
(`specs/039-scoring-runner/`), in two releases: #54 (release A, the class with nothing calling it)
and the release B pull request (the wake-ups, the cron kick, the lease, the read guard and `doctor`)

## Context

Re-scoring (005, ADR-0014) moves only when the cron fires: one `scoring` step every 5 minutes, when
no 003 job is due (ADR-0013). Each step fits a Worker's 10 ms of CPU, so it maps 500 contacts cold
or 1,000 warm. `docs/FREE_TIER_BUDGET.md` gives the result: about 144,000 to 288,000
contact-contest maps a day, with SC-005 restated to 140,000.

So, for an organiser:

- After a rules amendment, a list or alias edit, a disallowance or a country-file update, nothing
  changes on the boards for up to 5 minutes, even for one entrant.
- A large re-score takes hours, or days, unless the organiser runs `npm run scoring -- step` on
  their own machine.

A Durable Object can set an alarm for "now", so it can run step after step with no cron in
between. Cloudflare's Durable Objects limits page (checked 2026-12-23, modified 2026-12-22) gives
"CPU per request: 30 seconds (default)" with no plan qualifier. The same page's FAQ says Durable
Objects "have the same per invocation CPU limits as any Workers do", and Workers Free allows
10 ms. **Which limit applies to an alarm on the Free plan is not settled by the documentation**,
so this ADR plans for both.

The Free plan figures for Durable Objects that do not depend on that question (pricing page,
checked 2026-12-23):

| Resource | Free plan |
| --- | --- |
| Requests (alarm invocations count) | 100,000 a day, reset at 00:00 UTC |
| Duration | 13,000 GB-s a day, billed at 128 MB: about 28 hours awake a day |
| Storage backend | SQLite-backed classes only |
| Over a limit | operations fail with an error; nothing is billed |

## Decision

1. **One class, one instance.** A SQLite-backed Durable Object class, `ScoringRunner`, declared in
   the committed `wrangler.jsonc.example` (no ids, so Principle II holds). The Worker reaches the
   single instance by name (`scoring`).
2. **D1 stays the only store.** The object runs the existing `scoringStep()` against the `DB`
   binding, unchanged. Its own storage holds nothing but its alarm and a daily invocation count.
   `scoring_jobs`, `rescore_requests` and every result stay in D1, so losing the object loses no
   work.
3. **Woken when work is queued.** Any path that creates scoring jobs or a re-score request calls
   the object's `kick()` over RPC in `ctx.waitUntil`. `kick()` sets an alarm for now if none is
   set. A kick that fails is logged and ignored; the cron (6) picks the work up. (The prototype
   is kicked by the cron only, so work starts within 5 minutes; kicks from request paths are for
   the feature.)
4. **The alarm drains the queue.** `alarm()` runs scoring steps while its query budget allows. If
   `scoringStep()` returns `again`, it sets the next alarm 1 s later; otherwise it sets none, and
   the object sleeps (an idle object accrues no duration). An alarm runs under
   `blockConcurrencyWhile`: it waits on D1, and a kick arriving then would otherwise race its
   state. A kick therefore waits for at most one alarm.
5. **Step size follows the measured limit.**
   - If an alarm gets 30 s of CPU on Free, one alarm runs up to 1 s of CPU worth of steps (a fixed
     share, well inside the limit, so one bad job cannot stall the queue).
   - If it gets 10 ms, one alarm runs one step at today's sizes (`CONTACTS_PER_STEP`,
     `COLD_CONTACTS_PER_STEP`). The gain is then latency and frequency, not step size.
   - Check 1 showed 30 s. Measured (check 3): a step is 15,000 contacts at most and makes up to 29
     queries; an alarm stops before a step could take it past 40 queries (the documented limit is
     50), so it runs one full step, or a scan and then a step.
6. **The cron stays the fallback, and never races the object.** When `scoring` is due, the cron
   kicks the object instead of running a step itself, so another due job (QRZ, say) gets that run.
   It runs a step itself only if the kick fails, if the object was woken over 15 minutes ago and
   has not stepped since, or if the object has used the day's alarms (8). The kick's answer says
   which; the object keeps when it was woken and last stepped in its own storage, so no heartbeat
   row is needed in D1. At most one runner works on the queue at a time.
7. **Every existing guard still applies.** `scoringMayRun()` pauses scoring at 90,000 rows
   written a day (`SCORING_ROWS_PER_DAY`), whichever runner calls it.
8. **Its own daily ceiling.** The object stops setting alarms after 20,000 invocations in a UTC day
   (20 % of the 100,000), leaving the rest of the queue to the cron. The count lives in the
   object's storage.
9. **Only scoring moves.** Country-file, sync, prune, snapshot, newsletter, digest and QRZ jobs
   stay on the cron as ADR-0007 and ADR-0013 describe.

## Before acceptance

The ADR was to become Accepted, and the constitution amendment take effect, only after these
checks. All four passed on 2026-12-23:

1. **CPU on Free, measured.** Done 2026-12-23 (`docs/FREE_TIER_BUDGET.md`, "Durable Object CPU on
   the Free plan"): alarms and RPC calls get the 30 s default. An alarm ran 11.4 s of CPU on its
   first attempt, and an RPC call was stopped at 32 s, while the Worker itself failed at about 2 s.
   Decision 5's first case applies.
2. **D1 from the object.** Done 2026-12-23 (`docs/FREE_TIER_BUDGET.md`, "D1 from a Durable
   Object"): RPC calls and alarms read and write D1 through `this.env.DB`, and the Worker sees their
   rows. The documented Free limit of 50 queries per invocation is assumed to apply to the object
   too, so a step keeps to batched reads and writes; at about 10 ms per round trip, query count, not
   CPU, bounds a step's wall time.
3. **Capacity, measured.** Done 2026-12-23 (`docs/FREE_TIER_BUDGET.md`, "Re-score capacity
   through the runner"): 21,620 contacts re-scored in 2 alarms, about 1.7 s, where the cron takes
   about 2 to 3½ hours. Rows read (about 2 per map) are the new daily ceiling: about 1.2 million
   maps on half the account's reads. SC-005, restated when the runner ships: "a change re-mapping
   20,000 contacts is applied within a minute; at least 1,000,000 contact-contest maps within 24
   hours".
4. **Setup and deploy.** Done 2026-12-23 (`docs/FREE_TIER_BUDGET.md`, "Setup and deploy with the
   runner"): `npm run deploy` upgraded an installation set up from `main` with every table's data
   unchanged, `npm run setup` built a fresh fork, and `npm run doctor` found no problems on
   either. The `migrations` form with `new_sqlite_classes` works under Wrangler 4.170.0. Nothing
   needed radio-kit: the class is declared in Worked All's own template.

Check 1 showed 30 s, not 10 ms, so the object can run far larger steps than the cron, and the cron
every minute (below) is no longer a close alternative.

## Consequences

- **Faster.** Queued work starts within seconds instead of up to 5 minutes. A re-score that fits
  the day's write budget finishes in one run, without the organiser's local `scoring -- step`.
- **Capacity is then bounded by D1 rows read, not cron runs.** Check 3 measured about 2 rows read
  per map and almost no rows written, so the account's 5 million rows read a day (shared with every
  installation and War Machines) become the ceiling: about 1.2 million maps a day on half of them.
  Re-scores larger than that still span days, or the local rebuild.
- **Resources.** Within the 20,000 invocation ceiling, and at most a few hours of duration on a
  busy day, against 28 hours allowed. D1 rows read and written per contact are unchanged. The cron
  does less work, because it no longer runs scoring steps.
- **One more moving part.** A second entry point in the Worker, a class declaration in the
  template, a new failure mode (a stuck or failing object), and Durable Object support in local
  dev and in the Workers test pool. The cron fallback (6) means a broken object only slows scoring
  to today's pace.
- **Every installation gets it.** Durable Objects are on every Free account, so a club's setup
  needs no extra step; `npm run doctor` reports the object's last step alongside the scheduler
  heartbeat.

## Alternatives

- **Keep ADR-0013 as it is.** No new product. Organisers keep the 5-minute wait and the local
  rebuild for large re-scores.
- **Cron every minute (`* * * * *`).** Five times today's steps (1,440 a day), about 1 minute's
  wait, no new product and no amendment. It keeps 10 ms steps and the same CPU-bound ceiling.
  This is the preferred fallback if check 1 shows 10 ms and the added parts above are not worth the
  latency.
- **Cloudflare Queues.** Also needs a Principle I amendment. Not checked against the Free plan for
  this ADR; a consumer would still run under the Workers CPU limit.
- **Run steps in the request that queued them.** Spends the 10 ms of an organiser's request, and
  still needs something to carry on afterwards.
