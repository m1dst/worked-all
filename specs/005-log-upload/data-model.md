# Data Model: Log Upload and Multi-Contest Scoring (005)

All times are INTEGER Unix seconds (UTC). The migration is `migrations/0003_scoring.sql`
(forward-only; to roll back, restore the backup taken before applying it).

## Kit-required tables (radio-kit `test/schema.sql`, War Machines' definitions, unchanged)

- **`imports`**: an upload.
  - Columns: `id` TEXT PK (32 hex), `player_id` → players, `client_token`, `mode` (`merge`|`replace`),
    `replace_games_json`, `source`, `status` (`receiving`|`completed`), `batch_count`,
    `records_received`, `records_accepted`, `records_duplicate`, `records_rejected`,
    `records_removed`, `affected_games_json`, `completion_nonce`, `created_at`, `updated_at`,
    `completed_at`.
  - `UNIQUE (player_id, client_token)`.
  - In Worked All, `replace_games_json` holds the contest ids chosen for replace, and
    `affected_games_json` the contest ids the upload touched. The names are kept for kit parity.
- **`import_batches`**: one row per batch received.
  - Columns: `import_id` → imports, `batch_index`, `record_count`, `accepted`, `duplicate`,
    `rejected`, `received_at`.
  - PK `(import_id, batch_index)`.

## Worked All tables

### `contacts` (FR-009, FR-010; research R2)

| Column | Type | Rules |
|---|---|---|
| `player_id` | INTEGER NOT NULL → players | |
| `fingerprint` | TEXT NOT NULL | radio-kit `qsoFingerprint`; `PRIMARY KEY (player_id, fingerprint)`, `WITHOUT ROWID` |
| `station_call` | TEXT NOT NULL | Resolved station callsign |
| `station_source` | TEXT NOT NULL CHECK IN (`station_callsign`,`operator`,`assumed`) | |
| `operator` | TEXT | ADIF OPERATOR when present (normalised) |
| `worked_call` | TEXT NOT NULL | Normalised worked callsign |
| `qso_at` | INTEGER NOT NULL | |
| `band` | TEXT NOT NULL | TX band |
| `band_rx` | TEXT | Cross-band satellite contacts |
| `mode` | TEXT NOT NULL | Normalised mode |
| `submode` | TEXT | |
| `grid` | TEXT | Worked station's locator, as logged |
| `my_grid` | TEXT | |
| `prop_mode`, `sat_name` | TEXT | |
| `pota_ref`, `sota_ref`, `wwff_ref`, `iota`, `sig`, `sig_info` | TEXT | ≤ 32 characters each |
| `state`, `cnty` | TEXT | |
| `tx_pwr` | TEXT | |
| `custom_json` | TEXT NOT NULL DEFAULT `'{}'` | `{ <contest id>: { <field id>: value } }`; ≤ 10 fields per contest, values ≤ 40 characters |
| `hand_entered` | INTEGER NOT NULL DEFAULT 0 | 1 for the single-contact form |
| `first_import_id`, `last_import_id` | TEXT | → imports |
| `created_at`, `updated_at` | INTEGER NOT NULL | |

Index: `contacts_player_time (player_id, qso_at)` only. D1 counts every index entry as a row
written, so the table is `WITHOUT ROWID` and has no worked-call index (the re-score scans filter
each entrant's contacts instead); changed after the 005 T050 bench (4.9 → about 3 rows written per
contact).

There are no comment, name, QTH, address, email or raw-ADIF columns (constitution VII, SC-009).

### `contact_exclusions` (replace, research R2)

`player_id`, `fingerprint`, `contest_id`, `created_at`, `import_id`.
PK `(player_id, contest_id, fingerprint)`. Deleted when the same contact is uploaded again.

### `credits` (FR-012; research R5)

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT NOT NULL → contests | |
| `board` | TEXT NOT NULL | Leaderboard id |
| `player_id` | INTEGER NOT NULL | |
| `key` | TEXT NOT NULL | Engine credit key |
| `fingerprint` | TEXT NOT NULL | Winning contact |
| `qso_at` | INTEGER NOT NULL | |
| `call` | TEXT NOT NULL | Worked callsign |
| `points` | REAL NOT NULL | |
| `dims_json` | TEXT NOT NULL | Engine `CandidateCredit.dims` |
| `bucket` | TEXT | For `best` aggregates |
| `multiplier_label` | TEXT | |

PK `(contest_id, board, player_id, key)`; index `credits_player (player_id, contest_id)`.
Since migration 0014: `WITHOUT ROWID`, PK `(contest_id, player_id, board, key)` and no other
index, so a credit is 1 row written instead of 3.

A credit is replaced only by an earlier contact, or by an equally early one with a smaller
fingerprint (engine `compareCredits`).

### `scores` (FR-012; read by 006 with the engine's `rankBoard`)

`contest_id`, `board`, `player_id`, `total` REAL, `entities` INTEGER, `credits` INTEGER,
`reached_at`, `completed_at`, `breakdown_json`, `bonuses_json`, `versions_json`, `engine_version`
TEXT NOT NULL, `rules_hash` TEXT NOT NULL, `computed_at`.
PK `(contest_id, board, player_id)`; index `scores_board (contest_id, board, total DESC)`.

### `scoring_jobs` (research R6, R7)

| Column | Type | Rules |
|---|---|---|
| `contest_id`, `player_id` | | One active job per pair: partial unique index on `(contest_id, player_id) WHERE status IN ('pending','running')` |
| `cause` | TEXT NOT NULL CHECK IN (`replace`,`country`,`list`,`alias`,`group`,`declaration`,`restore`,`custom`,`organiser`) | |
| `request_id` | INTEGER | → rescore_requests (when created from one) |
| `status` | TEXT NOT NULL CHECK IN (`pending`,`running`,`done`,`failed`) | |
| `cursor` | TEXT | Last fingerprint processed |
| `state_json` | TEXT | Winners so far `{ "<board>|<key>": [qsoAt, fingerprint, call, points, dims, bucket?, label?] }` (≤ 2 MB) |
| `contacts_done` | INTEGER NOT NULL DEFAULT 0 | Progress |
| `old_total`, `new_total` | REAL | Main board's total before and after, for the changelog count |
| `created_at`, `updated_at`, `finished_at` | | |
| `error` | TEXT | ≤ 300 characters, no personal data |

### `import_finishes`

`import_id` → imports, `contest_id`, `job_id` (the replace rebuild, if any), `finished_at`.
PK `(import_id, contest_id)`. Records which contests of an upload `POST /imports/:id/finish` has
handled, so "the next pending contest" doesn't depend on timestamps. Added during implementation
(US3), when two uploads finishing in the same second exposed the timestamp rule.

### `rescore_scans` (research R7)

`request_id` PK → rescore_requests, `cursor` (an offset into the prefix or value list),
`jobs_created`, `updated_at`. This is the progress of turning one request into jobs.

### `usage_daily` (research R9)

`day` TEXT PK (`YYYY-MM-DD` UTC), `rows_written` INTEGER NOT NULL, `uploads` INTEGER NOT NULL.

### `job_state` (003): rebuilt to add the job `scoring`

The CHECK list gains `scoring`. SQLite can't change a CHECK, so the table is copied, dropped and
renamed, as 0002 did for `rescore_requests`.

### `audit_log` (003): new actions

- `scoring.rebuild`: organiser `--apply`.
- `import.completed`: a replace upload finished. The detail holds the count only.
- `contact.hand-entered`.

## Relationships and rules

- **Contest windows:** a contact belongs to contest C for an entrant when all of these hold:
  - C's period and band/mode filters admit it;
  - the entrant has an entry in C with status `active`;
  - no exclusion exists for (entrant, C, fingerprint).

  Incomplete or withdrawn entries produce no credits (004 FR-018). A withdrawn entry keeps its
  credits; 006 hides it through `activeEntries`.
- **Incremental equals rebuild:** credits hold, for every key, the minimum by `(qso_at,
  fingerprint)` over all candidates of the entrant's contributing contacts, whatever the arrival
  order. Scores are `reduceBoard(winners)`.
- **Versions:** each `scores` row records what produced it (constitution V; the spec's "scoring
  state per contest"): `versions_json` (the country-file and list versions in force at
  `computed_at`), `engine_version` and `rules_hash`. The organiser's rebuild reports any row whose
  engine or rules differ from the current ones.

## State transitions

- **Import:** `receiving` → `completed` (the last batch arrives; the nonce-guarded update).
  Finish is then allowed. In replace mode, finish writes exclusions and jobs.
- **Scoring job:** `pending` → `running` (first step) → `done` (final step applied).
  - `failed` after 3 errors on the same step. It is visible to the organiser and retried from the
    CLI.
- **Rescore request (003):** `done_at` NULL → set when its scan has finished and all its jobs are
  done.
