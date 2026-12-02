# Data Model: Contest Lifecycle and Results (007)

Migration `0005_results.sql`. Existing tables are changed only by adding columns. Constraints quoted
here are the ones the tasks must implement.

## Changed tables

### `contacts` (005)

| Column | Type | Rule |
|---|---|---|
| `received_at` | INTEGER NULL | When the contact was first stored (epoch seconds). Set on insert, never updated; a re-upload of the same fingerprint keeps the first value. NULL for contacts stored before 0005, read as "before any deadline" (research R3). |

### `contact_exclusions` (005)

| Column | Type | Rule |
|---|---|---|
| `adjustment_id` | INTEGER NULL REFERENCES `adjustments (id)` | Set for an organiser's disallowance. Rows with it are kept when the entrant re-uploads the contact (R4). |

## New tables

### `adjustments`

One row per adjustment, never deleted (undo sets the `undone_*` columns).

| Column | Type | Rule |
|---|---|---|
| `id` | INTEGER PK | |
| `contest_id` | TEXT NOT NULL → `contests` | |
| `player_id` | INTEGER NOT NULL → `players` | The entrant adjusted. |
| `kind` | TEXT NOT NULL | `CHECK (kind IN ('disallow', 'points', 'disqualify'))` |
| `board` | TEXT NULL | Required for `points`; for `disqualify`, NULL means the whole contest; NULL for `disallow`. `CHECK ((kind = 'points' AND board IS NOT NULL) OR kind <> 'points')` |
| `fingerprint` | TEXT NULL | Required for `disallow` only. `CHECK ((kind = 'disallow') = (fingerprint IS NOT NULL))` |
| `amount` | INTEGER NULL | Required for `points`, non-zero, `BETWEEN -100000 AND 100000`; NULL otherwise. |
| `public_reason` | TEXT NOT NULL | `CHECK (length(public_reason) BETWEEN 1 AND 200)` |
| `private_note` | TEXT NULL | `CHECK (private_note IS NULL OR length(private_note) <= 500)`; never in a public response. |
| `phase` | TEXT NOT NULL | `CHECK (phase IN ('judging', 'correction'))` |
| `published_in` | INTEGER NULL | Results revision that first included it; NULL while judging or a pending correction. |
| `made_by`, `made_at` | TEXT, INTEGER NOT NULL | |
| `undone_by`, `undone_at`, `undo_reason` | NULL until undone | Undo only while `published_in` IS NULL. `undo_reason` ≤ 200. |

Index `adjustments_contest (contest_id, player_id)`. At most 100 per contest (enforced by the
command). **Active** = `undone_at IS NULL` and (`phase = 'judging'` or `published_in` IS NOT NULL).

### `result_revisions`

| Column | Type | Rule |
|---|---|---|
| `contest_id` | TEXT NOT NULL → `contests` | |
| `revision` | INTEGER NOT NULL | 1 at finalisation, +1 per correction; `CHECK (revision BETWEEN 1 AND 10)` |
| `kind` | TEXT NOT NULL | `CHECK (kind IN ('final', 'correction'))` |
| `published_at`, `published_by` | INTEGER, TEXT NOT NULL | |
| `reason` | TEXT NOT NULL | The organiser's reason (audit). |
| `note` | TEXT NULL | Public changelog note for a correction, ≤ 300. |
| `versions_json` | TEXT NOT NULL | Reference-data versions in force (003). |
| `engine_version`, `rules_hash` | TEXT NOT NULL | |

PK `(contest_id, revision)`. **A revision exists for readers only once this row exists** (R7). The
current revision is the highest.

### `result_rows`

| Column | Type | Rule |
|---|---|---|
| `contest_id`, `revision`, `board`, `player_id` | PK | `WITHOUT ROWID` |
| `rank` | INTEGER NOT NULL | ≥ 1; shared ranks as the engine's `rankBoard` |
| `callsign` | TEXT NOT NULL | As at finalisation (stays if the account is later deleted). |
| `grp` | TEXT NULL | Club or group as at finalisation. |
| `total` | REAL NOT NULL | After adjustments, ≥ 0. |
| `adjustment` | INTEGER NOT NULL DEFAULT 0 | Sum of the board's points adjustments. |
| `breakdown_json`, `bonuses_json` | TEXT NOT NULL | As in `scores`. |

### `award_results`

| Column | Type | Rule |
|---|---|---|
| `contest_id`, `revision`, `award_id`, `place`, `seq` | PK | `seq` orders entrants sharing a place. `WITHOUT ROWID` |
| `title`, `board` | TEXT NOT NULL | From the rules document. |
| `player_id`, `callsign` | NULL when not awarded | |
| `score` | REAL NULL | |
| `segment` | TEXT NULL | The board's segment, for per-segment winners. |

### `certificates`

| Column | Type | Rule |
|---|---|---|
| `ref` | TEXT PK | 12 characters Crockford base32, `CHECK (length(ref) = 12)` (R10) |
| `contest_id`, `revision` | NOT NULL | The revision it was first issued in. |
| `player_id`, `callsign` | NOT NULL | |
| `kind` | TEXT NOT NULL | `CHECK (kind IN ('award', 'participation'))` |
| `award_id`, `place` | NULL for participation | |
| `superseded_in` | INTEGER NULL | Revision in which its content changed or it lapsed. |

Index `certificates_entrant (contest_id, player_id)`.

## Not stored

- **Transitions** are audit-log entries (`contest.transition`, detail `{ from, to, dueAt }`) and
  changelog entries (003's `changelog_entries`). No table is needed.
- **Award decisions** (the preview's reasons) are computed on demand by the engine (R6), not stored.

## State: contest status (003's `contests.status`)

```text
draft ──(organiser: contest register)──▶ published
published ──(scheduled, at starts_at)──▶ open
open ──(scheduled, at ends_at)──▶ closed
closed ──(scheduled, at uploads_close_at)──▶ judging
judging ──(organiser: results finalise)──▶ final
final ──(organiser: results correct)──▶ final (new revision)
```

Transitions never go backwards. `results advance` makes an overdue scheduled transition now.

## Relationships

- `adjustments.player_id` → `players`. Deleting an account keeps adjustments of final contests,
  which are part of the published record. Adjustments of contests not yet final are removed with
  the entrant's results (004 and 005 deletion).
- `result_rows`, `award_results` and `certificates` → (`contest_id`, `revision`) of
  `result_revisions`. They're never updated except `certificates.superseded_in`.
