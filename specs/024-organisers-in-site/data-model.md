# Data model: Organisers in the site

Migration `migrations/0010_organisers.sql` (forward-only; rollback by backup, as 0001–0009).

## organisers

| Column | Type | Rules |
|---|---|---|
| `player_id` | INTEGER PK | REFERENCES `players(id)`; one row per organiser |
| `granted_at` | INTEGER NOT NULL | unix seconds |
| `granted_by` | TEXT NOT NULL | `organiser:<CALL>` (site) or the CLI actor (`organiser:<name>`) |
| `email` | TEXT NULL | ≤ 254 chars, one `@`, no spaces or control characters; lower-cased domain |
| `email_set_at` | INTEGER NULL | when the address was last set |
| `email_status` | TEXT NULL | `ok` \| `unverified` \| `failed` (last test or send outcome; error code only) |
| `digest_keys` | TEXT NULL | JSON array of waiting-item keys last emailed to this organiser |
| `digest_sent_at` | INTEGER NULL | last digest time |

Invariants:
- **Who can hold the role:** a row exists only for players with `status = 'active'`. Granting checks
  this. Account deletion deletes the row in the same batch (`entrants/deletion.ts`).
- **The last organiser:** removing a row in the site is refused when it is the last row
  (`last_organiser`). The CLI may remove the last one when given `--force` (FR-002, recovery).
- **Removing the role deletes the address:** the row's deletion removes the email (constitution
  VII).

## organiser_notices

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK AUTOINCREMENT | |
| `at` | INTEGER NOT NULL | |
| `kind` | TEXT NOT NULL | `organiser.grant` \| `organiser.remove` \| `email.failed` \| `digest.failed` |
| `text` | TEXT NOT NULL | plain sentence, callsigns only, never an email address |

Shown to every organiser, newest first, last 60 days. The prune job deletes rows older than 180
days.

## Audit actions (added to `AUDIT_ACTIONS`)

| Action | Target | Detail |
|---|---|---|
| `organiser.grant` | callsign | `{}` |
| `organiser.remove` | callsign | `{ self: boolean }` |
| `organiser.email` | callsign | `{ set: boolean }` (never the address) |
| `members.reject` | `members:<runId>` | `{ adds, removes }` counts |

Existing actions reused unchanged:
- `alias.approve` / `alias.reject`
- `recovery.issue`, `entrant.restore`
- `contest.register`
- `contest.amend`
- `contest.transition`
- `results.adjust` / undo
- `members.confirm`

## Waiting item (computed, not stored)

From the shared status report (`organisers/attention.ts`):

`{ code, text, count?, command, site? }`

- `site`: an in-site path when the site can act on it, for example `/organiser#aliases`.
- `command`: the CLI command, kept for items the site can't handle (backups, country file, jobs
  stopped).
- Key for digests: `${code}:${count ?? 1}`.

## State transitions touched

- **sync_runs:** `held → confirmed` (confirm, existing) and `held → superseded` (reject, new; R5).
- **contests:**
  - `draft → published` (publish);
  - `published|open|closed`: rules revision through amendment;
  - the next timed step early (`published → open → closed → judging`), through `advance`;
  - `judging → final` remains CLI-only.
- **alias_requests:** `requested → approved | rejected` (existing services).
