# Data model: Switching the primary callsign to an alias

Migration **`0026_primary_callsign.sql`**. It is additive: two new tables and a backfill. It adds no
rows to existing tables, so restoring an older backup still verifies (research R6). The kit's tables (`players`, `player_aliases`, …) are not altered: they are adopted
exactly (spec 004, research R5), so the new per-player state has its own table.

## New: `player_identity`

One row per player. Holds what must not change when the primary does.

| Column | Type | Rule |
|---|---|---|
| `player_id` | INTEGER PRIMARY KEY | `REFERENCES players (id) ON DELETE CASCADE` |
| `fingerprint_callsign` | TEXT NOT NULL | The callsign whose base (`baseCallsign`) is the station part of the fingerprint for records with no station callsign or operator (research R4). The registered callsign; set once, never updated. `length BETWEEN 3 AND 20` |
| `primary_changed_at` | INTEGER | Unix seconds of the last switch; NULL if never switched. Read by the entrant's 24-hour limit (FR-016) |

- **Backfill**: `INSERT INTO player_identity (player_id, fingerprint_callsign) SELECT id, callsign
  FROM players`. No account has switched yet, so the code computes the same base as today and
  existing fingerprints are unchanged.
- **New players**: no row is written at registration, so the kit's registration is untouched. A
  missing row means the account has never switched, so readers use the current primary. The switch
  batch inserts the row from the old primary (`INSERT OR IGNORE`) before it changes `players`.

## New: `account_notices`

What an organiser did to the entrant's account that the entrant should see. Modelled on
`avatar_notices`.

| Column | Type | Rule |
|---|---|---|
| `player_id` | INTEGER PRIMARY KEY | `REFERENCES players (id) ON DELETE CASCADE` |
| `kind` | TEXT NOT NULL | `CHECK (kind IN ('primary-switched'))` |
| `detail_json` | TEXT NOT NULL | `{"from": "<old>", "to": "<new>"}`; `length <= 200` |
| `reason` | TEXT NOT NULL | the organiser's reason; `length BETWEEN 1 AND 300` |
| `at` | INTEGER NOT NULL | Unix seconds |

- Written only when an organiser switches the primary (FR-015). A later switch replaces the row.
- Deleted when the entrant dismisses it.

## Queued once by the scheduled run (research R6)

Not in the migration. `queueAliasListRescore`, unless the setting `scoring.alias-lists-040` exists,
writes for each contest with `status IN ('open', 'closed', 'judging')`:

- `changelog_entries`: `kind 'list'`, text "Club lists now also count an entrant's approved other
  callsigns.", `detail_json {"version": "aliases@040"}`, `at` = now.
- `rescore_requests`: `kind 'list'`, `detail_json {"list": "aliases", "revision": "040"}`, no
  `values`.

and then `settings ('scoring.alias-lists-040', '{"at": <now>, "contests": <n>}')`, all in one batch.

## Changed rows in a switch (research R3)

| Table | Change |
|---|---|
| `players` | `callsign` := new primary; `updated_at` := now |
| `player_aliases` | the new primary's row: `callsign` := old primary (stays `approved`). Any revoked row holding the old primary is deleted first |
| `player_identity` | row inserted from the old primary if missing, then `primary_changed_at` := now |
| `alias_requests` | new row: old primary, `status 'approved'`, `decided_by` = actor, `reason` "Primary callsign switched to <new>" |
| `audit_log` | `action 'entrant.primary'`, `actor` `entrant:<id>` or `organiser:<CALL>`, `target` = old primary, `reason` (organiser's, or NULL), `detail_json {"player": id, "from": old, "to": new}` |
| `rescore_requests` | one `entrant` request per open, closed or judging contest entered, cause `alias` (`playerRescoreStmt`) |
| contest versions | `bumpPlayerContestsStmt` |
| `account_notices` | upsert, organiser switches only |

Never changed by a switch: `result_rows`, `award_results`, `fun_award_results`, `certificates`,
`archive_rows`, `bingo_cards`, `contacts`, `credits`, `scores`, `entries` (including `grp`),
`sessions`, `credentials`, `qrz_links`, audit rows already written.

## Validation rules

- The new primary must be an `approved` `player_aliases` row of the same player (FR-004).
- The old primary must still be `players.callsign` at the time of the batch (FR-017).
- The player must not be `deleted`. Suspended players: organiser switches only.
- Entrant switches: `primary_changed_at` NULL or `<= now - 86400` (FR-016).
- An organiser switch needs a reason of 1 to 300 characters (FR-002).

## State

An account's callsigns form one set with exactly one primary at a time:

```text
{primary: 2E0WHQ, approved: [M9WHQ]}  --switch(M9WHQ)-->  {primary: M9WHQ, approved: [2E0WHQ]}
                                      <--switch(2E0WHQ)--
```

Revoking an alias removes it from the set (existing behaviour). The primary cannot be revoked; to
drop it, switch first, then revoke the old one.
