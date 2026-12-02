# Research: Organiser Operations (008)

Decisions for the plan, each with the reason and what else was considered. Code references are to
the state after 007 (commit 36725f8).

## R1. `admin` runs the existing commands in-process

- **Decision:**
  - Each existing runner (`scripts/{contest,refdata,entrants,scoring,archive,results}.ts`) is
    changed to export `main(argv)` and to run itself only when executed directly (an `isMain`
    check). Its behaviour is otherwise unchanged.
  - `scripts/admin.ts` maps a group to a runner and passes the rest of the arguments, so
    `admin entrants show G4OED` is `entrants show G4OED` exactly:

    | Group | Runner and its own group |
    |---|---|
    | `entrants`, `recovery`, `aliases`, `entries`, `registration`, `allowlist`, `settings` | `entrants` |
    | `country`, `members`, `lists` | `refdata` |
    | `contest register`, `contest pin` | `refdata` |
    | `contest explain`, `contest score` | `contest` |
    | `scoring` | `scoring` |
    | `archive` | `archive` |
    | `results` | `results` |

  - New commands (`status`, `contest new|check|rules|preview|amend|publish`, `backup`, `restore`)
    live in `scripts/admin/`.
- **Rationale:** FR-001 ("exactly the same; the originals keep working"). In-process avoids a
  second `tsx` start-up per command and keeps exit codes and output identical. The commands'
  tests stay as they are.
- **Alternatives:**
  - Spawning the old scripts: slower, and output buffering differs on Windows.
  - Rewriting everything under one parser: a large change with no benefit to organisers.

## R2. One option vocabulary

- **Decision:** the existing runners already share `--env local|remote`, `--as`, `--config`,
  `--persist-to`, `--json` and `--yes`, and every write needs `--reason`. `admin` passes them
  through, and its own commands use the same parser (`scripts/admin/args.ts`, as in `results`).
  Help comes from a table: group → one line, and command → arguments and one line. Unknown names
  are matched by edit distance for "did you mean".
- **Rationale:** FR-002 and FR-003.

## R3. `admin status` reads a handful of small queries

- **Decision:** read only, one D1 batch of bounded queries, plus a scan of the local backups
  folder:

  | Fact | Where |
  |---|---|
  | Contests: status, next step and due time | `contests` plus 007 `nextTransition` |
  | Re-scoring | `rescore_requests` not done; `scoring_jobs` pending or running |
  | Today's allowance | `usage_daily` for today; 005's pause threshold (70,000 rows) |
  | Country file | latest `country_file_versions` (version, applied time); `country_file_staging` row |
  | Members sync | latest `sync_runs` per list; runs `held` (awaiting confirmation) |
  | Alias requests | `alias_requests` with status `requested` |
  | Recovery codes | `credentials` of kind `recovery_code`, unused and unexpired |
  | Last backup | newest manifest in `data/private/backups/` for the chosen environment |

  Each fact carries `needsAction` (a staged country file, held syncs, pending requests, uploads
  paused, a backup older than 30 days or none, an overdue transition). There are no recovery
  requests to count: 004 has the organiser issue codes on request, so status lists issued codes
  not yet used.
- **Rationale:** FR-005.

## R4. `contest new` moves a preset by whole years

- **Decision:**
  - Read a preset (`contests/presets/<id>.json`) or a registered contest's rules.
  - Set the new `id`, `title` (default: the old title with its year replaced) and every ISO date
    (`period.start`, `end`, `uploadsCloseAt`, every segment's dates and deadline) moved by `year -
    oldYear` years. 29 February becomes 28 February, with a note.
  - Validate it with the engine's `validateContest`, and write it to
    `data/private/contests/<id>.json` (git-ignored), or `--out`. A club's own contest is
    installation data (constitution II), unlike the historical presets, which constitution VIII
    requires committed. `--out` must be a path git ignores (`git check-ignore`), the same check as
    backups; otherwise the command refuses.
  - `contest check` prints the validator's issues with JSON pointers.
  - `contest rules` prints `rulesViewToMarkdown(renderRules(...))` with the installation's
    reference data, the same as the site.
  - `contest publish <id>` moves a draft to published: refdata `contest register --status
    published` with the stored rules, after confirmation.
- **Rationale:** FR-006–FR-008.
- **Alternatives:**
  - A template system: unnecessary; presets are already complete documents.
  - Writing to `contests/<id>.json` and committing it like the presets: rejected, because it puts a
    club's installation data in the repository (constitution II).

## R5. Previews score locally with the 005 pipeline, writing nothing

- **Decision:** `scripts/admin/preview.ts` scores a `Contest` document from either or both
  sources:
  - **`--logs <files|folder>`:** parse ADIF with radio-kit, normalise and resolve stations as the
    upload does. Each file is one entrant (STATION_CALLSIGN or the file name), with an
    `EntrantContext` from the installation's lists.
  - **`--stored`:** read every relevant player's contacts from D1 in pages (`contacts` within the
    contest's period, minus exclusions), with `engineQsoOf` (which carries `created_at` as
    `receivedAt`).
    - Entrants are the contest's active entries when the contest is registered.
    - Otherwise they are every player with contacts in the period who passes the entry rules,
      evaluated with 004's `buildContext`.
  - Both go through the engine's `mapQso`, `winnersOf` and `reduceBoard` (005's `reduceAll` and
    `mapForContest`), then 006's `rankScores` and 007's `explainAwards`.
  - Adjustments in force are applied with 007's `adjust()` when previewing a registered contest's
    stored contacts, so "current rules" equals the live board (SC-003).
  - Reasons not counted: `evaluateQso` on each unmatched contact, counted by code.
  - The compiled contest uses the versions in force for a registered contest, or the latest
    country file and the lists' current revisions for an unregistered one.
- **Writes:** none. The command opens the database and only reads; a test wraps the binding and
  fails on any write.
- **Rationale:** FR-009–FR-011; constitution I (heavy work locally).
- **Alternatives:** the Worker scoring a preview (CPU limits; a write path we don't want); a copy of
  the database (slow and unnecessary when reads suffice).

## R6. Amendments: one audited batch, every entry re-scored by jobs

- **Decision:** `contest amend <id> <file> --reason` (in `scripts/admin/amend.ts`, using
  `apps/worker/src/contests/amend.ts`).
  - **Validate:**
    - the document is valid and has the contest's id;
    - the contest is published, open or closed;
    - the rules hash differs;
    - status consistency, at the command's time:
      - a start that has passed stays passed;
      - an end that has passed stays passed;
      - an open contest's new end must be after its start;
      - a contest whose reference data froze (`contest_refdata.frozen_at`) keeps its
        `uploadsCloseAt`.
  - **Show:**
    - a section diff of the two documents (period and segments, contacts filter, entity and
      dimensions, points and aggregate, bonuses, leaderboards, awards, entry), summarised in plain
      lines. The public summary is at most 500 characters: lines are joined until the next would
      not fit, then "and N more changes"; the full line list goes in the audit detail;
    - a line diff of the two generated rules texts;
    - the projected standings: an R5 preview of the new rules against stored contacts beside the
      current live boards (rank and total changes per entrant, award winners before and after).
  - **Apply after confirmation:**
    1. refdata's `registerContest(policy)` with the new document and the current status (refreshes
       list policies; it refuses a frozen contest itself);
    2. one batch:
       - update `contests` (rules, hash, times, `updated_at`);
       - insert `contest_amendments` (old and new hash, the old rules document, reason, summary,
         who and when);
       - add a changelog entry (kind `amendment`, text "Rules amended: <summary>");
       - add the audit row;
       - 006's `bumpScoresStmt`;
       - 005's `createJobsStmts` for every entry of the contest, whatever its status (cause
         `organiser`; ≤ 200 players, one statement). Withdrawn entries keep their credits and
         `rebuildContest` rebuilds them (005), so re-scoring only active ones would leave
         withdrawn entrants under the old rules and fail SC-004. This is what the country-file
         re-scan already does.
  - **Afterwards:** the Worker's scheduled scoring runs the jobs. `--now` in the command runs them
    locally at once, as `results adjust` does. Compiled contests are cached by rules hash, so the
    next request compiles the new rules.
  - **The rules page:** `public/contest.ts` `rulesView` passes the contest's amendments to
    `renderRules({ changelog })` (the engine already renders `ChangeEntry` kind `amendment`). The
    rules cache version includes `rules_hash`, so the page follows.
- **Rationale:** constitution V ("an audited command that records the reason, the old and new rules
  hashes, and a public changelog entry shown on the rules page; results are then rebuilt") and
  FR-012–FR-015.
- **Why not a re-score request:** 003's `rescore_requests.kind` allows only country, list and
  entrant, and widening it means another table rebuild. Jobs for all entrants are bounded at 200 and
  use the same machinery. 005's "N entrants' totals changed" changelog note isn't produced for
  amendments; the amendment's own entry says what changed.

## R7. Backup and restore move into radio-kit `ops`, product-neutral

- **Decision:** radio-kit gains `src/ops/backup.ts`, `restore.ts` and `backup-crypto.ts`,
  re-derived from War Machines' tested scripts (read, not changed) and made product-neutral:
  - **Product parameters:**
    - `format` (`worked-all-backup/1`);
    - `productVersion`;
    - `fileStem`;
    - `migrationsDir`;
    - optional `tables` (default: every user table from `sqlite_master`, excluding `_cf_%`,
      `sqlite_%` and `d1_migrations`).
  - **Export:** `wrangler d1 export <db> --output <file> (--local --persist-to … | --remote)`, then
    a SHA-256 of the SQL and the manifest. Whether `d1 export` accepts `--local --persist-to` is
    verified first (T023's first step) with the installed Wrangler. If it doesn't, local exports
    dump through `openD1` instead (the schema from `sqlite_master`, then `INSERT` rows per table
    in pages), producing the same SQL shape.
    **Checked 2026-12-02 (T023), Wrangler 4.170:**
    - `d1 export` has no `--persist-to`, so local exports use the `openD1` dump.
    - `d1 execute --file` refused a 300 KB statement. The compiled country file is far larger, so
      restore doesn't execute the dump: it parses each `INSERT` and binds its values through
      `openD1`, which has no statement-size limit.
    - Wrangler's export writes newlines as `replace('…
…','
',char(10))`; the parser evaluates
      that as SQLite would.

    The manifest holds:
    - format, version, kit version;
    - database name and environment;
    - `createdAt`, `sizeBytes`, `sha256`;
    - `rowCounts` (one `COUNT(*)` per table through `openD1`);
    - `migrations` (the rows of `d1_migrations`).
  - **Encryption** (`--encrypt`): AES-256-GCM with a key from scrypt(passphrase, random salt;
    N=2^15, r=8, p=1), a header with the magic bytes, salt, IV and tag; plaintext removed. The
    passphrase is read with no echo and never stored. Minimum 12 characters. Without
    `--encrypt`, a backup of the remote database prints a warning that the file holds personal
    data unencrypted (constitution VII), suggesting `--encrypt`.
  - **Restore steps:**
    1. read and decrypt; verify sha256 against the manifest;
    2. refuse a backup from a newer site: one whose manifest `migrations` include a name not in
       the local migrations folder (listing those names). The package version is never bumped per
       release, so it can't tell; it's shown for information only;
    3. classify the target: "non-empty" if any product-named key table (Worked All: `players`,
       `contests`, `contacts`) has rows;
    4. a non-empty target needs `--force-overwrite` and the typed database name (or `--confirm
       <name>`); it gets an automatic pre-restore backup;
    5. drop every user table in foreign-key order (children first, from `PRAGMA
       foreign_key_list`), and `d1_migrations`;
    6. execute the dump (`wrangler d1 execute --file`);
    7. apply later migrations (`wrangler d1 migrations apply`);
    8. verify row counts and migrations.

    Steps 1–4 change nothing. If step 5, 6, 7 or 8 fails, the report says the database may be
    incomplete and prints the pre-restore backup's path, the exact command to restore it
    (`npm run admin -- restore --file <pre-restore file> --force-overwrite --confirm <name>`),
    and the point-in-time route from the runbook. An empty target has no pre-restore backup, and
    the advice is to restore again.
  - **Worked All:** `scripts/admin/backup.ts` and `restore.ts` call the kit with Worked All's
    parameters. They also run as `npm run backup` and `npm run restore`. Backups go to
    `data/private/backups/` by default; the command refuses an output folder that git doesn't
    ignore (`git check-ignore`).
- **Rationale:** constitution VI (one copy, in the kit); FR-016–FR-020. A product-neutral table
  list removes War Machines' hard-coded `COUNTED_TABLES` and `DROP_ORDER`.
- **Kit process:**
  - commit in `L:\Projects\Radio\SDARC\radio-kit` locally, with tests (encryption round trip,
    tamper detection, FK ordering, manifest, a local export and restore round trip);
  - no push, tag or release;
  - Worked All keeps its `file:` link (memory: radio-kit repo private);
  - War Machines is untouched; switching it to the kit's version is the owner's decision,
    recorded as a follow-up in `docs/OPERATIONS.md` so the duplicate isn't forgotten.
  - Using unreleased kit code is a recorded exception to constitution VI ("released with a
    version, and adopted by consumers deliberately"), by the owner's decision, until the kit's
    first tag. Worked All then pins that tag.
- **Alternatives:** keeping a copy in Worked All (violates VI); D1 Time Travel only (any minute in
  the last 7 days on the Free plan, 30 on Workers Paid; it's the documented second path, not a
  replacement for an off-platform copy). These limits are re-checked against Cloudflare's
  documentation when the runbook is written.

## R8. Budgets and safety

- **Backup:** a remote `wrangler d1 export` reads every row once (about 100,000 contacts plus
  credits and scores is about 0.3 million rows), under 7% of the daily 5 million.
  - Cloudflare documents that a database is briefly unavailable while it is exported, so the
    runbook says to take backups at quiet times.
  - The row counts add one query per table, about 45.
- **Restore** writes every row: a season's database is about 300,000 rows, over the Free plan's
  100,000 writes a day.
  - Restoring a full season to the live database therefore needs a quiet day, or the platform's
    point-in-time recovery, which restores inside D1 rather than replaying rows through the
    command (whether it counts against the write allowance is checked against Cloudflare's
    documentation when the runbook is written).
  - The command estimates rows from the manifest and warns when the total exceeds the day's
    remaining allowance.
  - Local restores have no such limit.
- **Preview:** reads every contact of the contest's entrants once (≤ about 100,000 rows) in pages of
  1,000 (no query returns more; tested). Locally, no CPU limit.
- **Status:** about 10 small queries.
- **Amendment:** one batch plus up to 200 job rows, then normal re-scoring (005's capacity: about
  140,000 contact checks a day).

## R9. The runbook

- **Decision:** `docs/OPERATIONS.md` for organisers:
  - **Season calendar:** before opening (new, check, rules, preview, publish, backup), during the
    season (status weekly; country-file confirmations; members sync; amendments with preview),
    the close (automatic; backup), judging (adjust, awards, finalise), and after (correct,
    archive, backup off the computer).
  - **What to do when:** a failed upload, a changed country file, recovery, deletion, removal from
    past results, results corrections, a lost passphrase, and restoring.

  It links the existing guides (entrants, reference-data, scoring, archive, results).
- **Rationale:** FR-021, SC-001.
