# Research: Log Upload and Multi-Contest Scoring (005)

All decisions below were made on 2026-12-02. War Machines facts come from a survey of
`L:\Projects\Radio\SDARC\WarMachines` (read only; `apps/worker/src/routes/imports.ts`,
`apps/web/src/features/upload/*`, ADR-0011, ADR-0013, ADR-0018). Engine figures come from
`docs/FREE_TIER_BUDGET.md` (002 T079, 003, 004).

## R1. The import protocol moves into radio-kit (`imports`)

- **Decision**:
  - **Extract:** move War Machines' generic batch protocol into the local radio-kit as
    `src/imports` (001 T064, T069). The protocol covers:
    - the token and batch envelope, with a conflict check on a reused token;
    - `alreadyReceived` for a repeated batch;
    - the `imports` and `import_batches` tables;
    - per-batch counters;
    - nonce-guarded completion;
    - replace finalisation by `last_import_id`;
    - `GET /imports/:id` progress and the list of recent imports;
    - the browser's resumable sender (skip received batches, retry transient failures with
      `Retry-After` or backoff).
  - **The product supplies** an `ImportStore` whose `apply(records, ctx)` stores and scores, and a
    `finaliseReplace(scopes, importId)` hook. Scope ids are opaque: War Machines months, Worked All
    contest ids.
  - **Kit tables:** the kit's `test/schema.sql` already holds both import tables in War Machines'
    exact shape. Worked All's migration 0003 creates them unchanged, and keeps `replace_games_json` /
    `affected_games_json` as column names (meaning contest ids) for schema parity.
- **Rationale**: constitution VI (one copy). War Machines' protocol already meets D1's limits: a
  single bound JSON parameter with `json_each`, and one transaction per batch.
- **Alternatives**:
  - A Worked All copy: forbidden by VI.
  - A different protocol: no gain, and breaks War Machines' adoption.

## R2. Contacts are stored once per entrant; contest membership is computed

- **Decision**:
  - **Table:** Worked All's `contacts` table holds one row per `(player_id, fingerprint)`. The
    fingerprint is radio-kit's `qsoFingerprint` (the plain string
    `station|call|YYYYMMDDTHHMMSS|band|mode`).
  - **Columns:** the §7.2 fields only, plus:
    - `station_source`;
    - `custom_json` (values for contests' custom fields);
    - `hand_entered`;
    - `first_import_id` and `last_import_id`.
  - **No contest column:** which contests a contact belongs to is decided by each contest's
    period, bands and modes when scoring.
  - **Replace:** replacing for contest C writes `contact_exclusions(player_id, fingerprint,
    contest_id)` for the entrant's contacts in C's period that weren't in the replacing upload. A
    later upload of the same contact deletes its exclusion (the entrant wants it again).
- **Rationale**: one upload feeds every open contest (master goal 6; spec Assumptions). Spec US3
  AS2 requires that replacing for one contest doesn't remove a contact from another contest.
- **Alternatives**:
  - A contest id per contact (War Machines' `game_id`): contacts belong to several contests at
    once.
  - Deleting contacts on replace: breaks US3 AS2.

## R3. What the browser sends, and the server re-checks

- **Decision**:
  - **Browser:** sends a contact if it falls in the period, bands and modes of at least one
    contest that is open to the entrant (status `open`, or `closed` before `uploads_close_at`)
    and passes station resolution. Whether its entity or list membership counts isn't decided
    here (spec FR-006).
  - **Server:** re-checks every record:
    - shape (radio-kit `isQsoInputShape`);
    - normalisation;
    - station resolution with approved aliases;
    - no more than 1 hour in the future;
    - inside at least one open contest's window.

    Failures are refused, with codes `MALFORMED_RECORD`, `INVALID_*`, `STATION_MISMATCH`,
    `INVALID_DATETIME` and `OUTSIDE_OPEN_CONTESTS`.
- **Rationale**: constitution IV. Keeping contacts whose country might count later lets a new
  country file add credits; 003 FR-004 can only re-score contacts that are stored.

## R4. Batches of 250, bodies up to 128 KB

- **Decision**:
  - **Size:** at most 250 records per batch and 400 batches per import (100,000 contacts).
  - **Body limit:** imports accept bodies up to 128 KB. 250 records of 32-character fields are
    about 75 KB; the other endpoints keep 16 KB.
  - **Fallback:** if the T-bench shows a cold-start batch over 8 ms CPU with three heavy contests,
    the server-side limit and the client drop to 125 (one constant, shared).
- **Rationale**: docs/FREE_TIER_BUDGET.md recommends 250. Measured costs:
  - mapping 500 contacts × 3 contests costs 3.3–3.7 ms;
  - a cold country-table load costs 3.3–4.75 ms.

  A cold 250-contact batch is therefore about 4.75 + 1.8 + ~1 ms of other work, which is under
  8 ms.

## R5. Batches map and keep winners; totals are computed at "finish"

- **Decision**: split the work so every request is bounded.
  - **A batch** (`POST /imports`), in one transaction (`db.batch`):
    - validates;
    - inserts contacts;
    - deletes exclusions for re-uploaded contacts;
    - for every contest open to the entrant whose entry is complete, maps the batch's contacts
      with the engine and upserts the **winning** candidate per `(contest, board, entrant, key)`
      into `credits`, using one `json_each` statement per contest:
      `ON CONFLICT … DO UPDATE … WHERE (excluded.qso_at, excluded.fingerprint) < (qso_at, fingerprint)`.
      Only new or improved winners are written.
    - On the entrant's first accepted contact for a contest, it calls 004's `ensureEntry` and
      `markFirstUploadStmt`.
  - **Finish** (`POST /imports/:id/finish`, called after the last batch, once per contest still
    pending):
    - reduces the entrant's winners per board with the engine (`reduceBoard`);
    - upserts `scores`;
    - returns the confirmed result per contest;
    - in replace mode, finalises first and then starts a rebuild job for each replaced contest
      (R8).

    Finish is idempotent.
  - **Ranks:** standings ranks are computed at read time from `scores` with the engine's
    `rankBoard`, which applies `firstToComplete` and tie-breaks (006 shows them; 005 provides
    `standings(contest, board)` and tests it).
- **Rationale**:
  - Reducing 2,000 credits costs 0.31 ms per board, but Members 2022 has 17 boards, so a batch
    that also reduced could exceed the budget.
  - Winners merge commutatively (earliest, then fingerprint), so incremental equals a rebuild for
    any order or split (002 contract invariants 1–2; master acceptance 4).
  - Computing ranks at read time avoids rewriting every entrant's rank on each upload.
- **Alternatives**:
  - Reduce in every batch: over budget for many-board contests.
  - Store every candidate rather than winners only: about 3,750 rows written per batch, so
    millions a day.

## R6. Rebuilding an entrant's contest: chunked jobs with state in one row

- **Decision**:
  - **Table:** `scoring_jobs(id, contest_id, player_id, cause, request_id, status, cursor,
    state_json, old_total, new_total, …)`.
  - **Steps:** a job rebuilds one entrant's results in one contest:
    1. Each step maps the next ≤ 1,000 of the entrant's non-excluded contacts in the contest's
       period (ordered by fingerprint, after `cursor`) and merges their candidates into the
       winners held in `state_json`. Each step writes one row.
    2. The final step diffs `state_json` against `credits` and applies only the changes, then
       reduces and upserts `scores`. It records the total before and after, and marks the job done.
  - **Who runs steps:**
    - the browser, after a replace finish (`POST /scoring-jobs/:id/step`, looped with progress);
    - the scheduled job, for jobs created from re-score requests;
    - the organiser CLI.
  - **Concurrent uploads:** an upload to the same entrant and contest while a job runs still
    upserts winners, and its contacts are in `contacts`, so they're picked up.
  - **Finish skips** contests with an active job; the job's final step writes the score.
- **Rationale**:
  - Removing a winner (replace, a country change, an alias revoked, a deletion) can't be done
    incrementally without every candidate.
  - Rebuilding from contacts is the only correct general method, and must be chunked:
    20,000 contacts × 1 contest is about 46 ms of CPU.
  - Keeping winners in one JSON row keeps rows written per step at 1. A typical WAE entrant has
    hundreds of winners, about 50 KB, well under D1's 2 MB row limit.
- **Alternatives**:
  - Staging rows per winner: rows written equal to the number of winners on every step.
  - Rebuild in one request: over budget.

## R7. Re-score requests become jobs, found in bounded scans

- **Decision**: the scheduled job processes `rescore_requests` (003/004) in order. Each step does
  one of the following:
  - **`entrant`** `{player, cause}`:
    - for `alias`, `group`, `declaration` or `restore`: create a job for each of the player's
      contests with status `open`, `closed` or `judging`;
    - for `deletion`: delete the player's contacts, exclusions and imports, and their credits,
      scores and jobs in non-final contests, in one batch;
    - for `withdrawal`: nothing to compute, because leaderboards read active entries only (004
      `activeEntries`); mark it done.
  - **`list`** `{list, revision, values}`: find entrants with contacts in the contest period whose
    worked base call is among `values` (`json_each`), plus entrants whose own callsign is among
    `values`, and create a job for each (contest, entrant). The search runs in slices of 500
    values per step.
  - **`country`** `{from, to, prefixes, exact}`: find entrants with contacts in the contest period
    whose worked call matches an affected exact call (`json_each`) or prefix (`GLOB 'R9X*'`, 40
    prefixes per query, under 100 bound parameters). It works through the prefix list across steps,
    with a cursor, then creates jobs.

  Over-matching is safe: a rebuild of an unaffected pair changes nothing. When every job of a
  request is done:
  - the request's `done_at` is set;
  - for `country` and `list` requests, the matching changelog entry (003) gets
    `"N entrants' totals changed"` (jobs whose `new_total` ≠ `old_total`).
- **Rationale**: 003 ADR-0009 hand-off; spec FR-018, FR-019. SQL pre-filters bound the work
  without loading two country tables (`reclassify` would need both: 2 × 3.3 ms).

## R8. One cron, every 5 minutes (supersedes ADR-0007's hourly cadence)

- **Decision**:
  - **Schedule:** change the single cron trigger from `23 * * * *` to `*/5 * * * *` (288
    invocations a day). `job_state` keeps each job's own cadence: the country check every 6 h,
    syncs daily, and so on.
  - **Order:** when no other job is due, an invocation runs one scoring step: a re-score request
    scan step, or one job step, oldest first.
  - **ADR:** 0013 records this.
- **Rationale**: re-scoring capacity.
  - An invocation has 10 ms of CPU. A cold country-table load (≤ 4.75 ms) leaves about 4 ms, about
    1,700 contact-contest maps.
  - 288 steps a day give about 500,000 maps a day. Hourly would give 41,000.
  - Still one of the account's five cron triggers. 288 requests a day are negligible against
    100,000.
- **Consequence for the spec**: SC-005 is restated as "work of up to 300,000 contact-contest
  re-maps completes within 24 h". Larger re-scores are reported to the organiser with an
  estimate, and the local rebuild (R10) applies them at once.
- **Measured (005 T049–T050, superseding the estimate above)**: a step also reads and writes
  D1 (contacts, job state, credits), so a step fits 1,000 maps warm (≈ 6–7 ms) and 500 when it
  must first compile the contest (≈ 3–4 ms). That is 144,000–288,000 maps a day; SC-005 is
  restated to 140,000 guaranteed (all steps cold).
- **Alternatives**:
  - A second cron trigger: uses the account's budget for no gain.
  - Piggy-backing steps on entrant requests: unpredictable CPU.

## R9. Daily write allowance guard

- **Decision**:
  - **Ledger:** `usage_daily(day, rows_written)` is incremented by each upload batch, finish and
    scheduled step with D1's own `meta.rows_written` totals (one upsert in the next write, or a
    follow-up statement).
  - **Uploads stop** when the day's total passes 70,000 (`QUOTA_EXCEEDED`, with "uploads resume
    after 00:00 UTC").
  - **Scheduled scoring steps pause** past 90,000. 003's jobs keep running (they're small).
- **Rationale**: spec FR-021, SC-007. War Machines has no such guard; Worked All's busiest days
  (season start) could exceed 100,000.

## R10. The organiser's rebuild runs locally, byte for byte

- **Decision**: `npm run scoring -- rebuild <contest|--all> [--apply] [--env local|remote]`
  (`scripts/scoring.ts`) runs in Node:
  1. Read the contest's rules, its versions in force (003 `versionsInForce`), its entries and every
     contact through `openD1` (prepared statements).
  2. Compute winners and scores for every entrant with the same engine code.
  3. Compare canonical JSON (radio-kit `canonicalJson`) with the stored `credits` and `scores`, and
     report "identical" or each difference.
  4. With `--apply` (and the remote confirmation), write the differences in batches and record
     `scoring.rebuild` in the audit log.

  Commands `scoring jobs` and `scoring requests` show progress. `scoring step` runs pending steps
  locally against a remote database.
- **Rationale**: master spec §4 and constitution V (rebuildable projections); spec FR-020, SC-008.

## R11. Reference data for the browser preview

- **Decision**:
  - **Bootstrap:** `GET /scoring/bootstrap` (signed in) returns, for each contest open to the
    entrant:
    - its rules document and rules hash;
    - its versions in force (country file id and list versions);
    - the entrant's context (004 `entrantContextFor`);
    - entry status;
    - the entrant's current winners `{board, key, qsoAt, fingerprint}`.
  - **Country file:** the browser fetches the compiled table with
    `GET /refdata/country/:version`. The version is immutable, so the response is
    `Cache-Control: public, max-age=31536000, immutable`, and the Worker's static asset cache does
    the rest.
  - **Lists:** `GET /refdata/lists/:name/:revision` returns a list snapshot to signed-in entrants
    only (003 FR-019). Shipped lists come through the same endpoint.
  - **Same engine, same results:** the preview reduces the union of current winners and new
    candidates with the same engine and versions, so its numbers equal the server's (SC-003).
- **Rationale**: spec FR-003, FR-005.

## R12. Preview in a Web Worker

- **Decision**:
  - **Worker:** a module Web Worker (`apps/web/src/upload/preview.worker.ts`) does all the heavy
    work:
    - parsing with radio-kit `parseAdif` and `recordToQsoInput`;
    - normalising (`normalizeQso`), resolving stations (`resolveStation`) and fingerprinting
      (`qsoFingerprint`);
    - enriching and mapping with the rules engine against each contest;
    - posting progress at least once a second.
  - **Separate chunk:** the engine and dxcc code load as a separate chunk only on the upload page,
    so the main bundle stays within 150 KB gzipped.
  - **Main thread:** keeps only summaries and the records to send.
- **Rationale**: 002 measured 20,000 contacts in 0.34 s in an unthrottled Worker and 1.7–1.8 s on
  a 4× throttled main thread (target 10 s, SC-001).
- **Alternatives**: the main thread (janky on phones); a server preview (CPU budget, constitution I).

## R13. Custom values and hand entry

- **Decision**:
  - **Filling values:** custom values (`customFields` with a list) are filled in the preview and
    sent in each record's `custom` object (≤ 10 fields, values ≤ 40 characters, validated against
    the contest's list on the server).
  - **Later changes:** values changed later (`POST /contacts/:fingerprint/custom`) update the
    contact and create a job for each affected (contest, entrant), since a changed value can remove
    a credit.
  - **Hand entry:** a hand-entered contact (`POST /contacts`) is a one-record import with source
    `hand` and `hand_entered = 1`, through the same path.
- **Rationale**: spec FR-022, FR-023, master §7.3.

## R14. Explanations

- **Decision**: `GET /contests/:id/me/contacts?cursor=&filter=` returns pages of 100 contacts, each
  with `explainQso` for every board visible to the entrant. The engine's `WinnerLookup` is backed by
  that entrant's `credits` rows.
- **Rationale**: spec FR-025. A page costs about 100 maps plus the country table, within budget.

## R15. Request budget

Each handler's worst case (cold isolate, 3 contests, one of them Members 2022 with 17 boards):

| Request | Plan | Gate |
|---|---|---|
| Batch | ≤ 8 ms CPU, ≤ 20 queries | measured |
| Finish | one contest per call: reduce ≤ 17 boards | ≤ 8 ms |
| Job step | ≤ 1,000 contact-contest maps | ≤ 8 ms |

Benches record the figures in `docs/FREE_TIER_BUDGET.md`. The fallbacks are the 125-record batch
(R4) and 500-contact job steps.
