# Data Model: Entrant Avatars

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

One migration, `migrations/0015_avatars.sql`, forward-only. Rollback: restore the D1 backup or
Time Travel bookmark taken before applying it (as for every migration); the tables are new, so
reverting the code alone leaves them unused and harmless.

## `avatars`

An entrant's photo: at most one waiting and at most one approved per player.

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PRIMARY KEY | Also the photo's public **version** once approved (R7). Never reused: AUTOINCREMENT. |
| `player_id` | INTEGER NOT NULL | References `players (id)` ON DELETE CASCADE. |
| `state` | TEXT NOT NULL | `'waiting'` or `'approved'` (CHECK). |
| `type` | TEXT NOT NULL | `'image/png'`, `'image/jpeg'` or `'image/webp'` (CHECK); both renditions share it. |
| `large` | BLOB NOT NULL | 256 × 256; `length(large) BETWEEN 1 AND 48000` (CHECK). |
| `small` | BLOB NOT NULL | 64 × 64; `length(small) BETWEEN 1 AND 8000` (CHECK). |
| `sha256` | TEXT NOT NULL | Hex SHA-256 of `large`; in the audit detail (R13). |
| `submitted_at` | INTEGER NOT NULL | Unix seconds. |
| `approved_at` | INTEGER | Set when approved; NULL while waiting. |
| `approved_by` | TEXT | The organiser actor (`organiser:<callsign>`); NULL while waiting. |

Constraints and indexes:

- `UNIQUE (player_id, state)`: one waiting and one approved at most.
- `CHECK ((state = 'waiting') = (approved_at IS NULL))`.
- Index on `(state, submitted_at)` for the organisers' waiting list.

Dimensions and the container check (R3) can't be expressed in SQL; the service checks them on
the way in and again on the way out.

### State transitions

```text
            save (entrant)                approve (organiser)
  (none) ───────────────▶ waiting ───────────────────────────▶ approved
              ▲   │                                              │
   save again │   │ withdraw (entrant) / reject (organiser)      │ remove (entrant or organiser)
   (replaces) └───┤  → row deleted                               │  → row deleted
                  ▼                                              ▼
               (none)                                          (none)
```

- **Approve** deletes the player's current approved row (if any) and inserts the waiting row's
  picture as a new approved row (new id = new version), then deletes the waiting row, in one batch
  guarded by `id = ? AND state = 'waiting'` (R8).
- **Account deleted**: both rows deleted. **Suspended**: rows kept, never served.

## `avatar_notices`

What an organiser did to an entrant's photo, shown on the entrant's account page (FR-016d).

| Column | Type | Rules |
|---|---|---|
| `player_id` | INTEGER PRIMARY KEY | References `players (id)` ON DELETE CASCADE. One notice at most. |
| `kind` | TEXT NOT NULL | `'rejected'` or `'removed'` (CHECK). |
| `reason` | TEXT NOT NULL | `length(reason) BETWEEN 1 AND 300` (CHECK), as other organiser reasons. |
| `at` | INTEGER NOT NULL | Unix seconds. |

Written (upserted) by reject and by an organiser's remove; deleted when the entrant saves a photo,
dismisses the notice, or the account is deleted.

## Audit actions (`audit_log`)

Added to `AUDIT_ACTIONS`: `avatar.submit`, `avatar.withdraw`, `avatar.approve`, `avatar.reject`,
`avatar.remove`. Target: the entrant's callsign. Detail: `{ id, type, bytes: { large, small },
sha256 }`; never the picture. Organiser decisions carry the reason.

## Rate limit

`LIMITS.avatar = { name: 'avatar', max: 10, windowSeconds: 86400 }` in `apps/worker/src/identity.ts`,
in the existing `rate_limits` table (pruned daily by the existing job).

## Derived, not stored

- **Callsign badge**: three characters and a colour class from the base callsign (R10).
- **Avatar version in views**: `avatars.id` of the approved row, joined into board rows, the
  entrant page, results rows and `/me` (R7).

## Changes to existing data paths

| Where | Change |
|---|---|
| `entrants/deletion.ts` `deleteAccount` | Deletes `avatars` and `avatar_notices` rows in its batch. |
| `entrants/export.ts` `exportFor` | Adds `avatar: { approved, waiting }` with data URIs and dates. |
| Suspension (`entrant.suspend` / `restore`) | Bumps the player's contests if it doesn't already, so lists drop or regain the photo. |
| `organisers/attention.ts` `statusReport` | Adds `avatarsWaiting` and an `avatars-waiting` attention item. |
| `public/boards.ts`, `public/entrant.ts`, `public/results.ts`, `entrants/account.ts` | `LEFT JOIN avatars a ON a.player_id = p.id AND a.state = 'approved'` (and `p.status = 'active'`), returning `avatar: a.id` or null. |
