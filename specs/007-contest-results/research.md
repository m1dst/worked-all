# Research: Contest Lifecycle and Results (007)

Decisions for the plan, each with the reason and what else was considered. Code references are to
the state after 006 (commit b5fe551).

## R1. Time-based transitions run on every scheduled tick, beside 003's freeze

- **Decision:** a cheap lifecycle step runs at the start of every scheduled invocation, next to
  003's freeze (`runRefdataJobs` step 1), before the one heavy job:
  - It reads the non-draft contests that are due (at most 20 rows).
  - For each, it moves through every overdue transition in order (published → open at `starts_at`,
    open → closed at `ends_at`, closed → judging at the last `uploads_close_at`).
  - Each step is guarded (`UPDATE contests SET status = ?to WHERE id = ? AND status = ?from`) and
    written in one batch with its audit row (actor `scheduled`, detail `{ from, to, dueAt }`), its
    changelog entry ("Opened", "Closed: uploads accepted until …", "Uploads closed: results are
    being prepared") and a contest version bump (006).
- **Rationale:** the transitions take a few queries, so they shouldn't wait behind a heavy job (the
  scheduler runs at most one per invocation). The guard makes a repeated or concurrent run
  harmless. Catching up in order covers missed runs (spec US1 AS5).
- **Alternatives:**
  - A new heavy job in `job_state`: needs another table rebuild for its CHECK constraint, and could
    be delayed by a long re-scoring queue.
  - Deriving status from time at read time: every reader would have to repeat the rule, and
    changelog and audit entries would have no moment to be written.

## R2. Freezing from judging: the existing time gates, plus status checks

- **Decision:**
  - Uploads, hand entry and entrant entry changes already stop at `uploads_close_at` (004
    `entryOpen`, 005 snapshot `OPEN`), and judging starts at that same moment. Those checks stay
    and gain an explicit status check.
  - The paths that ignore time today get status checks for judging and final:
    - organiser entry changes (004 `loadEnterable` refuses only final);
    - group and declaration changes;
    - restore;
    - rules amendments (003 `contest register` on an existing contest).
  - Messages: "Results for <title> are being prepared" (judging) and "<title> is final".
- **Rationale:** FR-003. The organiser's own entry changes in judging would silently change the
  standings; adjustments are the audited way to do that.

## R3. Segment upload deadlines use the time a contact arrived

- **Decision:**
  - **Storage:** none new. 005's `contacts.created_at` is already the time a contact was first
    stored: the upsert (`scoring/store.ts` `upsertContactsStmt`) never updates it on conflict, so a
    re-upload keeps the first value.
  - **Engine:** `EngineQso` gains an optional `receivedAt`, and `mapQso` fails a contact for a
    segment whose `uploadsCloseAt` is before it, with the reason `segment-uploads-closed`
    ("Uploads for Period 1 closed on 7 May"). This is a 002 change, test-first, with a new engine
    version.
  - **Paths:** every scoring path (finish, jobs, rebuild, explanations) passes `created_at` as
    `receivedAt`. The browser preview passes the current time.
  - **Validation:** the engine's semantic check requires `segment.end ≤ segment.uploadsCloseAt ≤
    period.uploadsCloseAt`, so the contest's own uploads-close time (used by 004's entry gate,
    005's upload gate and 003's version freeze) is always the last one. All twelve historical
    presets already satisfy it.
  - **Engine version:** the change bumps `ENGINE_VERSION`. 005's `staleScores` then lists every
    stored score as computed by the older engine. Nothing re-scores automatically; after deploying,
    the organiser runs `npm run scoring -- rebuild --all`: for contests without segment deadlines
    the only differences are the engine version, and applying the rebuild records the new one
    (docs/results.md).
- **Rationale:**
  - Contacts are stored once per entrant and count in several contests, so a batch can't simply be
    refused for one contest.
  - Recording arrival and judging it in the engine keeps incremental scoring equal to a rebuild
    (constitution IV).
  - Re-uploading a contact keeps its first `created_at`, so re-sending can't get round a deadline.
- **Alternatives:** filtering in the Worker only, which would have to be repeated on every path
  and in the preview; refusing at intake, which is wrong for contacts that also count elsewhere.

## R4. Disallowing a contact reuses 005's exclusions and re-scoring

- **Decision:**
  - A `disallow` adjustment inserts a `contact_exclusions` row (player, contest, fingerprint) with
    a new `adjustment_id` column, and queues a re-scoring job for the entrant (cause `organiser`).
  - Every scoring path already skips excluded contacts (`jobs.ts`, `rebuild.ts`, `contacts.ts`,
    `routes/scoring.ts`), so the next earliest qualifying contact wins each freed credit.
  - The entrant's explanation reads the adjustment: "Disallowed by the organiser: <public reason>".
  - Undo deletes the exclusion and queues the job again.
  - **Promptly:** the Worker runs queued jobs on its 5-minute tick, too slow for FR-011's 1 minute.
    So `results adjust disallow` and `results undo` run the entrant's job to completion locally
    (005's `stepJob` in a loop, as `npm run scoring -- step` does) before returning. The queued
    job is the fallback if the command is interrupted.
  - **Deletion:** when an entrant deletes their account, 005's deletion step removes their
    adjustments in contests that aren't final (and, as today, all their exclusions). Adjustments in
    final contests stay: they're part of the published record.
  - 005's clearing of exclusions on re-upload (`clearExclusionsStmt`) skips rows with an
    `adjustment_id`.
- **Rationale:**
  - Constitution V asks that adjustments be explicit records "layered on top of computed results,
    never silent edits to computed scores". The adjustment row is the record. The scores are then
    computed normally from the remaining contacts, so a rebuild reproduces them (SC-002).
  - No new scoring code is needed.
- **Alternatives:** deleting credits directly, which a rebuild wouldn't reproduce and couldn't
  promote the next contact.

## R5. Points adjustments and disqualifications apply at read time

- **Decision:**
  - `scores` keeps exactly the engine's output.
  - A pure function `adjust(rows, adjustments)` applies the active `points` and `disqualify`
    adjustments: totals change by the sum of a board's points, never below zero, carried as an
    `adjustment` figure beside the breakdown; disqualified entrants are dropped from the board (or
    every board).
  - Every read model calls it before ranking: 006's `scoreRowsByBoard`/`scoreRows` users (boards,
    standings, home, entrant, snapshot), 005's `standings()`, the award preview and finalisation.
  - Adjustments are read once per contest (≤ 100 rows, one query). Each adjustment and undo bumps
    the contest version, so 006's caches follow within a request.
- **Rationale:** this is constitution V's "layered on top" literally. The rebuild comparison stays
  scores-to-scores, so it is unaffected. One function on every path keeps the leaderboard, the
  entrant page and the awards consistent (FR-011).
- **Alternatives:** writing adjusted totals into `scores`. That breaks rebuild equality and mixes
  judges' decisions into computed data.

## R6. The award preview explains every decision

- **Decision:**
  - The engine's `allocateAwards` (002 `score/awards.ts`) gains an optional decision log, specified
    by failing tests first (constitution VIII). For each award it lists:
    - each place awarded (with shared places);
    - each entrant skipped, with the reason (`holds-award` naming the award, or `below-minimum`);
    - each place not awarded, with the reason (`no-eligible-entrant`).
  - The allocation itself is unchanged; the existing goldens must still pass.
  - Disqualified entrants never reach the engine. The preview reports them from the adjustments
    ("disqualified from Overall: <public reason>").
- **Rationale:** FR-014 and SC-003. Explaining inside the engine guarantees the explanation and the
  allocation can't disagree.

## R7. Finalising runs in the organiser's command and publishes in one last batch

- **Decision:**
  - `npm run results -- finalise` runs in local Node, as constitution I asks for heavy work, against
    the club's D1 (local, or remote through the existing ops connection). Steps:
    1. Refuse unless the contest is in judging with no pending re-scoring work.
    2. Rank every visible board from the adjusted scores (R5), with 006's `rankScores`, and
       allocate the awards (R6).
    3. Write `result_rows`, `award_results` and `certificates` for the new revision in chunked
       batches (`json_each` inserts). Nobody reads them yet: readers only use revisions with a
       `result_revisions` row.
    4. In one final batch:
       - insert the `result_revisions` row (versions, engine version, rules hash);
       - set the contest's status to `final`;
       - add the changelog entry "Results published" and the audit row;
       - bump the contest and Hall of Fame versions.
  - A run interrupted before step 4 is cleaned up by the next run (it deletes rows of the
    unpublished revision number first).
- **Constitution IV:** awards are computed by the engine in the organiser's command against the
  club's database, never on an entrant's device, as 005's rebuild already does. That's the
  principle's intent: server-authoritative, not client-trusted.
- **Rationale:**
  - D1 batches are atomic but bounded in size. Publishing by writing the revision row last gives
    all-or-nothing visibility (FR-015) without one huge batch.
  - Local Node has no CPU limit.
- **Size:** 200 entrants × 17 boards = 3,400 result rows, plus at most 150 award rows and at most
  250 certificates, about 3,800 rows written (`WITHOUT ROWID` tables with no secondary index on
  the big table). That's under 4% of the daily allowance (SC-007).
- **Alternatives:**
  - Finalising in a Worker request: thousands of rows and 17 rankings won't fit 10 ms CPU or
    45 queries.
  - A multi-step scheduled job: possible, but the organiser wants to see the preview and confirm
    in one sitting.

## R8. A final contest reads only its recorded results

- **Decision:**
  - Once final, the public read models switch source:
    - the board, standings, entrant score card, home teaser and Hall of Fame read the current
      revision's `result_rows` and `award_results`;
    - the entrant grid and map still read credits, which no longer change.
  - Nothing re-scores a final contest:
    - 005's re-score scan already skips final (`rescore-scan.ts`). Its scoring jobs don't check the
      status, so `stepJob` gains a guard: a job for a final contest is marked done without
      writing. Corrections re-score locally instead (R9);
    - reference-data versions froze when uploads closed (003);
    - a test applies a new country file, a list revision and a new engine version, and compares the
      results bytes (SC-004).
- **Rationale:** FR-016. Reading the record, not live scores, is what makes the results immune to
  later software changes, including an engine upgrade a rebuild would pick up.
- **Movement** is not shown for final tables. Weekly snapshots already skip final contests (006).

## R9. Corrections publish a new revision

- **Decision:**
  - After final, `results adjust` records adjustments as *pending corrections* (`phase =
    'correction'`, `published_in` NULL). They change nothing public.
  - `results correct <contest> --reason` then:
    1. re-scores the entrants with pending disallowances locally (005's `rebuildEntrant` and
       `applyRebuild` for those entrants);
    2. builds revision N+1 as in R7, from the scores and every adjustment published so far plus the
       pending ones;
    3. marks those adjustments `published_in = N+1`;
    4. publishes with the changelog note given.
  - Every earlier revision's rows stay; the Results page links them (FR-019, FR-022).
- **Rationale:** "Completed contests are immutable" (constitution V) holds for every published
  revision; a correction is a new, audited publication.
- **Deletion after final** changes nothing (spec FR-020, 004, constitution V). 005's deletion step
  already keeps scores and credits for final contests.

## R10. Certificates are a print page; references are random and carried across revisions

- **Decision:**
  - **The page:** an SPA route with a print stylesheet: `@page { size: A4 landscape; margin: 12mm }`,
    the site's system font stack, the theme's colours with a black-and-white-safe border, and no
    images except the site's own inline SVG mark. Navigation, header and footer are hidden in print.
  - **The reference:** 12 characters of Crockford base32 from 60 random bits
    (`crypto.getRandomValues` in the CLI) per certificate. It is stored and unique.
  - **Across revisions:** a certificate whose content (entrant, kind, award, place) is unchanged
    keeps its reference. A changed one gets a new reference, and the old one verifies as
    "superseded by revision N".
  - **`superseded_in`** is metadata about a certificate, set when a later revision is published.
    It never changes a published result.
- **Rationale:** FR-026–FR-029. HTML and CSS print needs no PDF library, so the Worker stays small.
  Random references can't be enumerated from public data. Carrying them over avoids reprinting
  unchanged certificates after a correction.
- **Alternatives:** a PDF generated in the Worker (too heavy for the bundle and the CPU limit);
  an HMAC of the content (guessable inputs, and no secret to rotate safely).

## R11. Results endpoints are split for size and cached like 006

- **Decision:**
  - **Results summary:** `GET /contests/:id/results` returns the revision list, podiums,
    adjustments, per-segment winners and the board list.
  - **Board tables:** `GET /contests/:id/results/boards/:board?revision=N` returns one board's table.
  - **Earlier revisions:** `GET /contests/:id/results/revisions/:n` returns the summary of an
    earlier revision.
  - All of these are cached with 006's `cachedJson`, keyed by the contest version. Finalising and
    correcting bump it.
- **Rationale:** the whole record of 17 boards is about 0.5 MB, too big for one response and for
  006's 1 MB cache cap with headroom. One board is about 30 KB.

## R12. Certificate visibility

- **Decision:**
  - `GET /certificates/:ref` is public for award certificates.
  - A participation certificate is returned only to its entrant's session; anyone else gets
    NOT_FOUND, not "forbidden", so its existence isn't revealed.
  - `GET /verify/:ref` is public. For a participation certificate it shows what the leaderboard
    already shows (contest, callsign, score, rank), which is public anyway once results are final.
- **Rationale:** FR-027 and FR-029.

## R13. The organiser command: `npm run results`

- **Decision:** a new `scripts/results.ts` in the style of `entrants`, `scoring` and `archive`
  (radio-kit `ops`):
  - **Options:** `--env local|remote`, `--as`, `--reason`, `--yes`, `--json`.
  - **Read commands:** `status`, `adjustments`, `awards`.
  - **Write commands:** `advance`, `adjust disallow|points|disqualify`, `undo`, `finalise`,
    `correct`.
  - **Contacts:** a contact to disallow is named by the entrant's callsign and the contact's
    fingerprint, as shown by `scoring explain` (005) and in the entrant's "Your contacts".
- **Rationale:** FR-030 and FR-031. The organiser interface is the command line until 008.

## R14. Public reasons are checked for other stations' callsigns

- **Decision:** before saving an adjustment, the CLI warns (and asks to confirm) when the public
  reason contains a token that radio-kit's `validateCallsign` accepts and that isn't the entrant's
  callsign. Private notes are never sent to public endpoints, which a test checks.
- **Rationale:** constitution VII and FR-025. A reason like "contact with G0ABC not in their log" is
  an easy mistake.

## R15. Budgets

- **Per request:**
  - the results summary reads the revision row, awards (≤ 150) and adjustments (≤ 100);
  - a board table reads its ≤ 200 rows by primary-key prefix;
  - a certificate reads one row by primary key.

  All are cached (R11), so a hit reads ≤ 3 rows.
- **Scheduled:** the lifecycle step adds one query a tick when nothing is due.
- **Daily writes:** finalisation is about 3,800 rows (R7). Each correction is another about 3,800,
  and there are at most 10 revisions.
- Benches extend 006's `public.bench-test.ts` with the results endpoints and measure finalisation
  rows written.
