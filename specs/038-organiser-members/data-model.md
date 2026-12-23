# Data model: Organisers manage registered members

038 adds no table. It reads the account data that 004–035 already keep and changes it only through
the existing suspend, restore and delete paths. Migration `0024_account_actions.sql` widens one
`CHECK` and adds one index.

## Migration 0024_account_actions

Forward-only, with a rollback note like 0021's: an older Worker never writes the new notice kinds
and ignores the index.

| Change | Detail |
|---|---|
| `organiser_notices` rebuilt | `kind` admits `entrant.suspend`, `entrant.restore` and `entrant.delete` as well as the five existing kinds. Rows are copied with their ids, and the `organiser_notices_at` index is recreated (the 0021 pattern, with its `allow-destructive` note). |
| `audit_log_target` index | `CREATE INDEX audit_log_target ON audit_log (target, at)`, for the member page's history (research R6). `audit_log` stays append-only; its triggers are untouched. |

If research R3's check finds that D1 doesn't abort a batch on the precondition statement, this migration
also adds the fallback guard table described there.

## Entities read

### Account (`players`)

| Field | Source | Notes |
|---|---|---|
| callsign | `players.callsign` | Unique. A deleted account keeps it, reserved. |
| status | `players.status` | `active`, `suspended` or `deleted`. |
| registered | `players.created_at` | |
| organiser | `EXISTS organisers WHERE player_id` | |
| last seen | `MAX(sessions.last_seen_at)` | Over every session row still held; `null` once all are pruned ("not known"). |
| live sessions | `COUNT(sessions)` not revoked and not expired | Member page only. |

There are no personal fields (constitution VII).

### State transitions

```text
          suspend (reason)              delete (typed callsign + reason)
 active ───────────────────▶ suspended ─────────────────────────────────▶ deleted
   ▲  ◀─────────────────────────┘                                          │
   │        restore (reason)                                               │
   └──────────── recovery code (existing; restores and issues a code) ─────┘
 active ──────────────── delete (typed callsign + reason) ───────────────▶ deleted
```

- Suspend: from `active` only.
- Restore: from `suspended` only. A `deleted` account is refused, with the recovery-code action
  named instead.
- Delete: from `active` or `suspended`.
- In the site, all three are refused for the organiser's own account.
- In the site, suspend and delete are also refused for any account that is an organiser when the
  batch runs (research R3). Restore isn't: restoring a suspended organiser can only add an
  organiser back. The command line has no organiser guard.
- In both the site and the command line, each action's batch aborts if the account's status has
  changed since it was read. A second, simultaneous action is refused and writes nothing.

### Member page sections

| Section | Source | Limit |
|---|---|---|
| Aliases | `player_aliases` (callsign, status) | all |
| Alias requests | `alias_requests` (callsign, status, requested, decided, reason) | latest 50 |
| Entries | `entrySummaries` (004/005) | all |
| Uploads | `imports` (created_at, completed_at, source, mode, status, received, accepted, duplicate, rejected, removed) | latest 50 |
| History | `audit_log` where `target` = callsign and `action` is in the R6 list (at, actor, action, reason) | latest 50 |
| Deletion preview | `entries` joined to `contests` (research R7) | all |

Never read: `credentials`, `sessions.token_hash`, `qrz_links` key columns, `qrz_records`,
`contacts`, `avatars` image data (FR-005).

## Entities written (unchanged paths)

| Action | Writes, in one batch |
|---|---|
| Suspend | precondition (status active; not an organiser, on the site); `players.status = 'suspended'`; every session revoked; public contest versions bumped; `audit_log` `entrant.suspend`; `organiser_notices` `entrant.suspend` |
| Restore | precondition (status suspended); `players.status = 'active'`; versions bumped; `audit_log` `entrant.restore`; notice `entrant.restore` |
| Delete | precondition (status active or suspended; not an organiser, on the site); the statements of `deleteAccountStmts`, which are `deleteAccount`'s today, its `entrant.delete` audit row included; notice `entrant.delete` |
| Recovery restoring a deleted account | as today (`issueRecovery`), plus notice `entrant.restore` |

### Audit and notice rows

- `audit_log.actor`: `organiser:<CALLSIGN>` from the site, `organiser:<name>` from the command line
  (as today), `entrant:<id>` for self-delete.
- `organiser_notices.text`: at most 300 characters. "G4ABC's account was suspended by M0XYZ:
  <reason>". "by M0XYZ" becomes "from the command line" when the actor is the command line's
  default actor, as in 024's grant notices. The reason is cut to fit.
