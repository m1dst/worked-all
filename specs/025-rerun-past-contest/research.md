# Research: Re-run a Finished Contest from Members' Logs

Findings come from the code on `main` at 9305abf (2026-12-11). Paths are repository-relative.

## R1. Reuse the upload path's checks, not its HTTP route

- **Finding:**
  - The browser parses ADIF (`apps/web/src/upload/preview.ts`, `previewRecords`) and sends
    `QsoInput` records in batches of 125.
  - The worker re-checks every record in `createScoringStore(...).prepare`
    (`apps/worker/src/scoring/store.ts:102-207`): shape, `normalizeQso`, the future-time limit,
    `resolveStation` with approved aliases, `couldCount` against **open** contests'
    windows, `qsoFingerprint`, custom values, `ensureEntry`, and dropping duplicates within the batch.
  - Rows are written by `upsertContactsStmt` (`store.ts:326-340`), an `INSERT … SELECT FROM json_each`
    upsert keyed on `contacts (player_id, fingerprint)`. It never overwrites, only fills empty columns.
  - Organiser commands already run worker modules in Node through radio-kit's `openD1`, locally or
    remotely (`scripts/scoring.ts`, `scripts/admin/preview.ts`).
- **Decision:**
  - A new worker service, `apps/worker/src/rerun/`, takes parsed `QsoInput` records for one
    entrant. It runs the same record checks by calling the store's shared pieces, with **one
    difference**: the window check is against the **target contest** instead of "contests open now".
  - Rows are written with the same `upsertContactsStmt`.
  - The command parses the ADIF in Node with the same `parseAdif` and `recordToQsoInput(…, { extended: true })` the
    browser uses (`previewRecords` is pure and is reused for the refusal report).
- **Rationale:** FR-012 says "the same checks a normal upload uses"; constitution VI says one copy.
  The only thing a closed contest needs differently is which window counts.
- **Alternatives considered:**
  - **Calling `POST /imports` as each member.** Rejected: it needs each member's session, and a
    closed contest refuses every record (`OUTSIDE_OPEN_CONTESTS`).
  - **Reopening uploads for the contest for a while.** Rejected: FR-004 says uploads stay closed,
    and anyone could upload meanwhile.
  - **A separate import parser.** Rejected: it would drift from the upload's rules.

## R2. The received time of an imported contact

- **Finding:** the engine treats a contact as late when its received time (`contacts.created_at`)
  is on or after its period's `uploadsCloseAt` (`packages/rules-engine/src/score/map.ts:128-129`).
  Contacts imported now would be late for any contest whose periods have their own upload
  deadlines. Scrabble 2026's periods don't, but the feature is general.
- **Decision:** an imported contact is stored with `created_at` equal to its own contact time
  (`qso_at`), as if it had been uploaded straight away. `entries.first_upload_at` is set to the
  earliest imported contact's time. `updated_at` is the import time.
- **Rationale:** the spec says "as if they had uploaded them during the contest". The value
  depends only on the logs, so re-running gives byte-identical rows (constitution IV).
- **Alternatives considered:**
  - **The import time.** Rejected: it makes every contact late wherever periods have deadlines.
  - **The contest's `uploadsCloseAt` minus a second.** Rejected: it is late for period deadlines
    that fall before the contest's own.

## R3. Registering a contest whose dates have passed, and its lists

- **Finding:**
  - `contest register` accepts `draft|published|open|closed` (`apps/worker/src/contests/register.ts:19`).
  - Reference-data versions (the country file and each list) are recorded **only when a contest is
    registered or becomes `open`** (`apps/worker/src/refdata/contest-policy.ts:88-104`).
  - The policy freezes once `uploads_close_at` passes (`freezeStmt`; then `REFDATA_FROZEN`).
  - The timed steps open→closed→judging run on cron or `results advance`
    (`apps/worker/src/lifecycle/transitions.ts:30-41`).
- **Decision:**
  - The quickstart's order is:
    1. load the lists so they include every entrant (and their groups);
    2. `contest register <file> --status open`, which records today's list and country-file
       versions;
    3. `results advance`, which moves the contest to judging because its dates have passed;
    4. import.
  - The dry run reads the **recorded** versions when the contest exists, and the current versions
    when it doesn't yet. So it can be run before registering, to find missing list entries while
    they can still be fixed.
  - Registering as `open` accepts no uploads: uploads need `now < uploads_close_at`
    (`scoring/snapshot.ts:29`), which has passed.
- **Rationale:** it uses the existing registration and lifecycle unchanged. Constitution V's
  "frozen once uploads close" holds: the versions are the ones applied at registration.
- **Alternatives considered:**
  - **`--status closed`.** Rejected: it records no versions, so the contest would have no
    reference data to score with.
  - **A new "past" status.** Rejected: it adds a lifecycle state for one use.

## R4. Entries during judging

- **Finding:**
  - `enter()` refuses `judging` and `final` for everyone (`apps/worker/src/entries/service.ts:62-70`;
    007 FR-003: "from judging on, nobody changes entries").
  - For organisers it **skips the eligibility check** (line 163).
  - Withdrawal uses the same guard.
- **Decision:**
  - The rerun service adds entries through a new `enterForRerun`. It shares `enter()`'s internals
    (group, declarations, statements), and is allowed in `closed` or `judging` but never `final`.
  - It **always runs the eligibility check** against the contest's recorded list versions, as an
    entrant's own entry would.
  - Its audit action is `rerun.import`, not `entry.enter`.
  - Removal on request uses the existing judges' disqualification (`results adjust … disqualify`)
    before finalising, and a results correction after (FR-021). No new removal path is needed.
- **Rationale:** a past contest is necessarily in judging by the time it is imported. The import is
  the organiser's one audited exception to 007 FR-003, and it is limited to this service.
- **Alternatives considered:**
  - **Hold the contest in `closed`.** Rejected: cron moves it to judging at the next run, because
    `uploads_close_at` has passed.
  - **Use `entries add` with eligibility skipped.** Rejected: FR-006 needs ineligible entrants
    reported and blocking.

## R5. Accounts that can't be signed in to until claimed

- **Finding:**
  - `players` can exist without a `credentials` row, and sign-in needs a live `access_key`
    (radio-kit `auth.ts:76`).
  - `recovery issue` (`apps/worker/src/entrants/recovery.ts`) works on an active account. Redeeming
    (`POST /auth/recover`) issues a new access key shown once (`routes/auth.ts:253-295`).
- **Decision:**
  - The import creates a `players` row (status `active`) with **no credential** for each entrant
    who has no account. It records the player in a new `rerun_entrants` table (`created_player = 1`).
  - Claiming is the existing recovery flow, unchanged.
  - An entrant whose account was deleted is reported and blocks the import unless the organiser
    passes `--restore <CALL>`, which goes through `issueRecovery`'s restore path without issuing a
    code.
- **Rationale:** FR-010 and SC-004. No key ever exists that the organiser could know. Constitution
  VII's "recovery requires organiser approval" holds.
- **Alternatives considered:**
  - **Generate a key and discard it.** Rejected: a verifier would exist for a key nobody can
    prove they never saw.
  - **Status `suspended`.** Rejected: recovery refuses suspended accounts, and leaderboards hide them.

## R6. The free plan's daily write budget

- **Finding:**
  - The free plan allows 100,000 rows written a day.
  - A stored contact costs about 2.9 rows (`docs/FREE_TIER_BUDGET.md:178`).
  - Uploads stop at 70,000 rows a day (`UPLOAD_ROWS_PER_DAY`, `apps/worker/src/scoring/limits.ts:25`),
    and `usage_daily` keeps the day's total (`scoring/usage.ts`).
  - Scrabble 2026's 41,153 contacts are about 119,000 rows, more than one day allows.
- **Decision:**
  - The import writes in chunks of 125 contacts and records each chunk's `rows_written` in
    `usage_daily`, as uploads do.
  - Before each chunk it checks the day's total against `UPLOAD_ROWS_PER_DAY`. When the next chunk
    would cross it, it stops cleanly and reports how far it got and when the budget resets (UTC
    midnight).
  - Running the same command again the next day carries on: rows already stored are skipped by
    their fingerprint.
  - Scrabble 2026 therefore takes **two days** of imports. Members' own uploads share the same
    budget, as on any busy day.
  - The spec's SC-005 is updated to match.
- **Rationale:** constitution I. Going over the platform limit makes every write on the site fail
  until midnight.
- **Alternatives considered:**
  - **A temporary paid plan.** Rejected: constitution I.
  - **Storing only each month's best contact.** Rejected: FR-012 requires storing contacts as a
    normal upload would; explanations and rebuilds need the full set.

## R7. Scoring after the import, and activity

- **Finding:**
  - Uploads score incrementally and run `finishContest`, which also writes the recent-activity
    lines (`scoring/finish.ts:143-147`).
  - Full rebuilds (`rebuildContest`, `applyRebuild`, `apps/worker/src/scoring/rebuild.ts`) write
    `credits` and `scores` in 500-statement chunks. They write no activity and refuse `final`.
- **Decision:**
  - The import stores contacts only; it writes no credits or activity.
  - When every entrant's contacts are in, the import runs `rebuildContest` + `applyRebuild` for
    the target contest, which is the same code as `npm run scoring -- rebuild --apply`.
  - The dry run uses `rebuildContest` on an in-memory view (stored contacts plus the ones it would
    add), so its scores are the rebuild's.
- **Rationale:**
  - FR-013 and SC-002: one scoring path.
  - FR-016: nothing reaches the activity feed.
  - A rebuild of 21 entrants' credits is a few thousand rows, inside the day's scoring budget.
- **Alternatives considered:** incremental `upsertWinnersStmt` per chunk. Rejected: it spends
  writes on intermediate credits that the final rebuild replaces anyway.

## R8. Contacts belong to the member, not the contest

- **Finding:** `contacts` are keyed by player and shared by every contest. An upload counts for
  every open contest whose window and rules it fits.
- **Decision:**
  - The import stores only contacts inside the target contest's window (plus the same
    `couldCount` rules).
  - The dry run lists every **other** non-final contest whose window overlaps those contacts. The
    import refuses while there is one, unless the organiser passes `--also-counts-for <id>` for each.
  - For Scrabble 2026 on SDARC's site no other contest covers 2026, so nothing is expected.
- **Rationale:** it avoids silently changing another contest's standings.
- **Alternatives considered:** a contest-scoped contact store. Rejected: it is a schema change
  across scoring for one use.

## R9. Upload history and the audit trail

- **Decision:**
  - Each entrant's import is recorded as one kit `imports` row (`mode 'merge'`, `status
    'completed'`, `source 'Organiser re-run: <contest id>'`). The member then sees it in their
    upload history once they claim the record. `contacts.first_import_id` points to it.
  - Each run (not a dry run) writes one `audit_log` row with action `rerun.import`, added to
    `AUDIT_ACTIONS` (`apps/worker/src/refdata/audit.ts`). It holds the organiser, reason, contest,
    the SHA-256 fingerprints of the entrant list and each log, and the counts created.
  - A stop for the daily budget writes the row for the part done.
- **Rationale:** FR-015, and the member's own data view stays complete.

## R10. The public "re-run" note

- **Decision:**
  - New table `contest_reruns (contest_id, note, first_imported_at, last_imported_at)`, written by
    the import.
  - The public contest response gains `rerun: { note }`, and the Overview and Results tabs show it.
  - The default note is "Played on the club's earlier scoring service in <year>; re-run on this
    site from the members' logs." The organiser can replace it with `--note "…"` (up to 300
    characters).
- **Rationale:** FR-018, kept as data rather than in the rules document, which is frozen.

## R11. Matching the published results

- **Decision:**
  - The optional `--expect <file>` is a JSON list of `{ callsign, period, score, board? }`.
    `period` is a period id or its 1-based position, so the club's `league.json` (`month: 1…11`)
    can be used as it is. `board` defaults to the first board.
  - The report counts matches and lists each difference. An entrant or period the site scores but
    the file doesn't list is reported as "not in the published results".
- **Rationale:** FR-007 and SC-001, checked in the dry run before anything is written.

## R12. The local rehearsal (T034, 2026-12-11)

Run on the owner's computer against a fresh local D1, with the private Scrabble 2026 logs, the real
country file and the members list, through `admin contest rerun` (counts only; no callsigns).

- **Dry run:** 21 entrants, all eligible; 41,132 contacts to store, 21 refused; **147 of 147**
  published rows match; it estimated 329,991 rows in 5 runs. About a second.
- **Real runs**, one per simulated UTC day at the 70,000-row upload guard:

  | Run | Rows | Contacts stored | Entrants rebuilt (finished) | Time |
  |---|---|---|---|---|
  | 1 | 69,918 | 34,416 | 0 | 8 s |
  | 2 | 69,610 | 6,716 | 10 | 5 s |
  | 3 | 69,046 | 0 | 0 (one large entrant's credits) | 4 s |
  | 4 | 68,757 | 0 | 2 | 5 s |
  | 5 | 51,864 | 0 | 9 | 5 s |

  329,195 rows in all: the estimate was within 0.3%. No run passed the guard.
- **Stored:** 41,132 contacts, 81,526 credits, 252 scores; 21 records, no credentials, no activity
  rows. The stored year-board breakdowns match the league: **147 of 147**.
- **A second run:** 3 rows (the note's timestamp, the contest's version bump, the audit row); no
  contact, credit or score written.
- **Finalising:** `finalise` moved the contest to final with 35 certificates.

**Finding:** the writes are about 330,000 rows, not the 119,000 planned (R6). The credits the rebuild
writes (about two a contact: the year board and the month's, at 3 rows each) were missing from the
first estimate. At the 70,000-row upload guard that is **five UTC days, not two**, so SC-005's
"within three days" isn't met. Each step runs under the budget (contact chunks, credit slices,
each entrant's scores), so no day passes the guard. The rows per kind were measured in workerd and
are now `ROWS_PER_CONTACT` 2.05, credits 3, scores 3 (apps/worker/src/rerun/run.ts).

**Finding (live order):** a contest registered open after its uploads closed records its versions
at registration, later than its `uploads_close_at`. The scheduled freeze set `frozen_at =
uploads_close_at`, so `versionsInForce` filtered those versions out and scoring found no country
file. The freeze now uses the later of the close and the contest's first recorded version (its
opening); contests opened before their close are frozen at the close as before
(`apps/worker/test/rerun/live-order.test.ts`).

The rehearsal was repeated in the live order (lists added and the contest registered on
12 December 2026, after its close; the freeze; `results advance` to judging): the same 329,194 rows
over five runs, 147 of 147, and finalising gives 35 certificates.
