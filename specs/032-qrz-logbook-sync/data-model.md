# Data Model: QRZ Logbook Sync

Migration `0022_qrz.sql`. It is forward-only. The rollback is to drop both tables and rebuild
`job_state` without `qrz`, and that is documented in the PR.

## qrz_links

There is one row per linked QRZ logbook.

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | |
| `player_id` | INTEGER NOT NULL | → `players(id)` ON DELETE CASCADE |
| `callsign` | TEXT NOT NULL | The member's registered callsign or one of their approved aliases, at the time the link is added or moved. UNIQUE (`player_id`, `callsign`) (FR-001). |
| `storage` | TEXT NOT NULL | CHECK IN ('device', 'site') |
| `key_hash` | TEXT NOT NULL UNIQUE | R5. 64 hex. Used to spot duplicates across all members. |
| `key_tail` | TEXT | Site links only: the last 4 characters of the key, shown on the account page (US2-2). NOT NULL if and only if `storage='site'` (CHECK); length = 4. A device link stores none (FR-003); the browser shows the tail from its own copy. |
| `sealed_key` | TEXT | NOT NULL if and only if `storage='site'` (CHECK). `v1.<iv>.<ct>`, ≤ 512 chars. |
| `seal_version` | INTEGER | 1. Raised by rotation. |
| `first_from` | TEXT NOT NULL | `YYYY-MM-DD`: the earliest start date of the schemes open for uploads when the link was added (FR-008a). |
| `last_logid` | INTEGER NOT NULL DEFAULT 0 | The highest QRZ log id pulled (FR-006). Site links only; device links keep theirs in the browser. |
| `pull_state` | TEXT | NULL when idle. Otherwise JSON `{phase: 'new'\|'changed'\|'check', after: n, since?: date, started: ms}` for a pull or check in progress. ≤ 256 chars. |
| `last_pull_at` | INTEGER | ms |
| `last_outcome` | TEXT | CHECK IN ('ok', 'empty', 'refused', 'failed', 'unreadable') or NULL |
| `last_added` | INTEGER NOT NULL DEFAULT 0 | Contacts added by the last completed pull. |
| `last_changed` | INTEGER NOT NULL DEFAULT 0 | Contacts replaced or removed by the last pull or check. |
| `failures` | INTEGER NOT NULL DEFAULT 0 | Consecutive failures, for back-off (R6). |
| `paused` | TEXT | CHECK IN ('refused', 'alias') or NULL |
| `paused_at` | INTEGER | Set together with `paused`. |
| `next_due_at` | INTEGER | Site links only: the next daily pull (R6). |
| `check_due_at` | INTEGER | Site links only: the next weekly deletion check. |
| `created_at` | INTEGER NOT NULL | |

Indexes:

- `(storage, paused, next_due_at)` for the job;
- `(player_id)`.

**State**:

```text
added ──► active ──(QRZ refuses)──► paused:refused ──(member re-enters key)──► active
            │  └──(alias revoked)──► paused:alias ──(moved to another callsign)──► active
            │                              └──(30 days, site key)──► deleted
            └──(remove / sync off / account deleted)──► deleted (row and its qrz_records)
```

Switching a link between device and site is done in place: `sealed_key` is set or cleared,
`next_due_at` is set or cleared, and the change is audited.

## qrz_records

There is one row per **stored** contact pulled from QRZ. Dropped records leave no row (FR-008f).

| Column | Type | Rules |
|---|---|---|
| `link_id` | INTEGER NOT NULL | → `qrz_links(id)` ON DELETE CASCADE |
| `logid` | INTEGER NOT NULL | `app_qrzlog_logid` |
| `player_id` | INTEGER NOT NULL | Repeated from the link so lookups need no join. |
| `fingerprint` | TEXT NOT NULL | The contact (`contacts.player_id`, `fingerprint`) it produced. |

The primary key is (`link_id`, `logid`), WITHOUT ROWID. There is an index on (`player_id`,
`fingerprint`).

Rules:

- Two logbooks holding the same contact give two rows with one fingerprint. The contact counts once
  (US3-3).
- An old contact is excluded only when no other row and no non-QRZ import still points at its
  fingerprint (R7).
- A contact uploaded from a file and later pulled gains a row from then on (edge case).

## job_state

Rebuilt with `'qrz'` added to the `job` CHECK list. Rows are kept. 031's `newsletter` is already in
the list once 0021 has run.

## Existing tables used, unchanged

- `imports`: one per page of records (one batch each, so a page completes on its own and the
  number of pages needn't be known in advance). `source = 'qrz:<callsign>'`, mode `merge`. A
  whole-log device pull may use `replace`, as in 005.
- `contacts`, `credits`, `contact_exclusions`: written only through the scoring store and the
  exclusion statements replace already uses.
- `rescore_requests`: kind `entrant`, `detail_json.cause = 'qrz'`.
- `audit_log`, with these actions:
  - `qrz.link.add`, `qrz.link.remove`, `qrz.link.move`, `qrz.link.storage`;
  - `qrz.pull`, with detail `{link, trigger, fetched, added, changed, removed, outcome}`;
  - `qrz.check`, `qrz.pause`, `qrz.rotate`.

  The key is never stored here, and neither is its tail.
- `settings`: none new. The club callsign is used for the User-Agent.

## Browser storage (device links)

`localStorage["wa.qrz.<registered callsign>.<link id>"] = {key, lastLogid, lastPullAt}` (the page
knows the member by callsign, not by id). It is removed on
"Remove", on sign-out (the existing sign-out clears the `wa.qrz.` prefix) and on a 404 for the link.
If storage throws, the panel works with a typed key and says it won't be remembered (US1-6).

## Validation

- A key is 8–64 characters from `[A-Za-z0-9-]` after trimming; anything else gives
  `VALIDATION_FAILED`.
- A member has at most one link per callsign they hold (count of registered + approved aliases).
  Beyond that the answer is `QRZ_LINK_LIMIT` (US3-6).
- A key whose hash already exists gives `QRZ_KEY_LINKED` (edge case). The answer doesn't say whose.
