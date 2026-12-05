# Data Model: Public Site (006)

Times are INTEGER Unix seconds (UTC). Migration `migrations/0004_public.sql` (forward-only; to
roll back, restore the backup taken before applying it).

## `contest_versions` (research R2)

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT PK → contests | |
| `scores_version` | INTEGER NOT NULL DEFAULT 0 | Bumped in the same batch as any `scores` write or visibility change |
| `updated_at` | INTEGER NOT NULL | |

Bumped by:
- 005 `writeScoresStmts`: finish, job final step, rebuild apply;
- deletion's results removal;
- 004 `withdraw`, `enter` (restore), `deleteAccount`;
- 006 snapshots.

## `site_versions` (R11)

`name` TEXT PK (`hall-of-fame`, `contests`), `version` INTEGER NOT NULL, `updated_at`. Bumped on
archive changes and contest status changes.

## `public_cache` (R2)

| Column | Type | Rules |
|---|---|---|
| `key` | TEXT PK | e.g. `board:wae-2027:overall`, `entrant:wae-2027:G4OED`, `rules:wae-2027`, `hof`; shared parts `standings:wae-2027` (each board's ranks and totals, by the contest's version) and `progress:wae-2027:overall:<player id>` (an entrant's breakdowns, grid and map, by their own score: T037) |
| `version` | TEXT NOT NULL | The contest's `scores_version`, or a rules hash, or a site version |
| `json` | TEXT NOT NULL | The response body (≤ 1 MB) |
| `created_at` | INTEGER NOT NULL | |

Pruned weekly (003 prune) of rows older than 30 days. Holds only public data.

## `rank_snapshots` (R4)

`contest_id`, `board`, `player_id`, `week` (TEXT `YYYY-Www`), `rank` INTEGER, `total` REAL.
- PK `(contest_id, board, week, player_id)`.
- The last 8 weeks are kept per contest.

## `activity` (R5)

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | |
| `contest_id` | TEXT NOT NULL → contests | |
| `player_id` | INTEGER NOT NULL → players | |
| `at` | INTEGER NOT NULL | When the credit was gained (finish time) |
| `label` | TEXT NOT NULL | Engine `creditLabel`, e.g. "Andorra · 6m · Voice"; ≤ 120 characters; never a worked callsign or time |

- Index `activity_contest (contest_id, at DESC)`, and `activity_at (at DESC)` for the home page's newest lines across contests (T037).
- The last 200 rows are kept per contest.
- Deleted with the player's results (005 deletion step).

## Archive (R10)

### `archive_schemes`

| Column | Type | Rules |
|---|---|---|
| `id` | TEXT PK | `[a-z0-9-]{3,40}`, e.g. `wac-2015` |
| `title` | TEXT NOT NULL | ≤ 120 |
| `year` | INTEGER NOT NULL | 1990–2100 |
| `starts_on`, `ends_on` | TEXT | `YYYY-MM-DD`, optional |
| `source_url` | TEXT | http(s), ≤ 500, optional |
| `note` | TEXT | ≤ 500, optional (shown under the title) |
| `imported_at`, `imported_by`, `reason` | | Audit facts |

### `archive_tables`

`scheme_id` → archive_schemes (ON DELETE CASCADE), `position` INTEGER, `title` TEXT (category or
award, ≤ 120), `columns_json` (extra column headings, ≤ 10, each ≤ 40; raised from 6 on 2026-12-05 for the published Worked All Members 2022 table).
PK `(scheme_id, position)`.

### `archive_rows`

| Column | Type | Rules |
|---|---|---|
| `scheme_id`, `table_position` | | → archive_tables |
| `row` | INTEGER | Order as published |
| `place` | INTEGER | ≥ 1; non-decreasing in row order; ties allowed |
| `callsign` | TEXT NOT NULL | Valid callsign (radio-kit); unique within the table |
| `score` | TEXT NOT NULL | As published (text, so "123" and "1,234 pts" survive), ≤ 40 |
| `extra_json` | TEXT NOT NULL DEFAULT `'[]'` | Values for the table's extra columns, each ≤ 80 |

- PK `(scheme_id, table_position, row)`.
- Limits: ≤ 50 tables per scheme, ≤ 1,000 rows per table.

## Archive file (`worked-all/archive@1`)

```json
{
  "schema": "worked-all/archive@1",
  "id": "wac-2015",
  "title": "Worked All Countries 2015",
  "year": 2015,
  "startsOn": "2015-02-01", "endsOn": "2015-11-01",
  "sourceUrl": "https://…",
  "note": "Optional text shown under the title",
  "tables": [
    { "title": "100W category", "columns": ["Club"], "rows": [
      { "place": 1, "callsign": "G0ABC", "score": "212", "extra": ["Swindon"] }
    ] }
  ]
}
```

Validation (FR-019):
- schema and types;
- id pattern; year range;
- callsigns valid; no callsign twice in one table;
- places ≥ 1 and non-decreasing;
- `extra` length equal to `columns`;
- size limits.

Errors carry a JSON path (`tables[2].rows[14].callsign`).

## Existing tables used

- `scores`, `credits`, `entries`, `players`, `contests`, `changelog_entries` (003–005).
- `job_state` gains the job `snapshot` (table rebuild as 0003 did for `scoring`).
- `audit_log` gains the actions `archive.import`, `archive.remove-row` and `archive.delete`.
