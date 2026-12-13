# Data Model: Organiser Activity Dashboard

**Feature**: 030-organiser-dashboard | **Migration**: `0018_activity.sql` (forward-only)

The migration adds no new personal data: callsigns and upload times are already held. Older
Workers never read the new tables, so a code rollback can leave them in place.

## activity_weeks

One row per scheme per ISO week. The row with `contest_id = '*'` counts each upload once across
all schemes.

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT NOT NULL | a contest id, or `'*'` |
| `week` | TEXT NOT NULL | `YYYY-Www`, `CHECK (length(week) = 8)`, as `rank_snapshots` |
| `uploads` | INTEGER NOT NULL DEFAULT 0 | finished uploads touching the scheme (`source <> 'hand'`) |
| `uploaders` | INTEGER NOT NULL DEFAULT 0 | distinct members with an upload that week |
| `accepted` | INTEGER NOT NULL DEFAULT 0 | contacts accepted for the scheme |
| `removed` | INTEGER NOT NULL DEFAULT 0 | contacts a replace removed from it |
| `hand` | INTEGER NOT NULL DEFAULT 0 | contacts entered by hand |
| `improved` | INTEGER NOT NULL DEFAULT 0 | members whose score went up that week (research R10a) |

`PRIMARY KEY (contest_id, week) WITHOUT ROWID`. Every count has `CHECK (… >= 0)`.

## member_activity

One row per member who has finished an upload or entered a contact by hand.

| Column | Type | Rules |
|---|---|---|
| `player_id` | INTEGER PRIMARY KEY | REFERENCES players (id) ON DELETE CASCADE |
| `last_upload_at` | INTEGER | unix seconds; NULL when the member only entered contacts by hand |
| `uploads` | INTEGER NOT NULL DEFAULT 0 | |
| `last_source` | TEXT | `imports.source` of the last upload (as the upload page sends it; later `qrz`, 032), ≤ 60 characters. Re-runs aren't counted (research R3) |
| `hand` | INTEGER NOT NULL DEFAULT 0 | contacts entered by hand |

## import_scheme_counts (staging)

Holds the per-scheme accepted count of an upload while it is being received. Its rows are deleted
when the upload is folded.

| Column | Type | Rules |
|---|---|---|
| `import_id` | TEXT NOT NULL | REFERENCES imports (id) ON DELETE CASCADE |
| `contest_id` | TEXT NOT NULL | |
| `accepted` | INTEGER NOT NULL DEFAULT 0 | |

`PRIMARY KEY (import_id, contest_id) WITHOUT ROWID`. An upload abandoned while receiving leaves
rows behind. The prune job (`refdata/prune.ts`) deletes staging rows whose upload is older than
2 days and not completed.

## settings

New key `activity.quietDays`: an integer from 7 to 365, default 30.

## Audit actions

| Action | Target | When |
|---|---|---|
| `settings.activity_quiet_days` | the new value | changed in Activity or with `admin settings` |
| `organiser.activity_download` | `members.csv` with the filter | the members list downloaded |
| `activity.backfill` | the number of rows written | the admin backfill |

## The fold (R3), in order, in one batch per finished upload

1. `INSERT … ON CONFLICT DO UPDATE` into `activity_weeks` for each staged scheme, plus the `'*'`
   row:
   - `uploads + 1` (or `hand + accepted` for `source = 'hand'`);
   - `accepted + staged`;
   - `removed + COUNT(contact_exclusions WHERE import_id = ? AND contest_id = ?)`;
   - `uploaders + 1` only when no other completed upload of this member in the same week touched
     that scheme.
2. Upsert `member_activity`.
3. `DELETE FROM import_scheme_counts WHERE import_id = ?`.

## Read shapes (per page, one batch)

| Page | Reads | Rows for 300 members, 10 schemes, 52 weeks |
|---|---|---|
| Overview | `contests` open; `activity_weeks` for those schemes and `'*'`; `entries` counts by scheme; `member_activity`; `players` registered this month; `usage_daily` (30); `settings` | ≈ 1,300 |
| Members | `players` active; approved `player_aliases`; `entries` in the shown schemes; `member_activity`; open `list_periods` of `members` | ≈ 1,800 |
| Scheme | its `activity_weeks` (including `improved`); its `entries` | ≈ 400 |
| Nearly there | its `scores` main board; `credits` of at most 20 near members on that board | ≈ 300 + 20 × the set size |
