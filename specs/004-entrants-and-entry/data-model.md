# Data Model: Entrants and Entry (004)

All times are INTEGER Unix seconds (UTC), as in 003. Migration: `migrations/0002_entrants.sql`
(forward-only; rollback = restore the pre-migration backup, documented in the migration header).

## Kit-required tables (001 `contracts/schema.md`, War Machines' names, adopted exactly)

### `players` (an entrant)

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | |
| `callsign` | TEXT NOT NULL UNIQUE | Base callsign, upper case, validated as 003 list entries ("MOIEP" refused; "G4OED/P" → G4OED). Never changes; never freed (FR-009) |
| `status` | TEXT NOT NULL DEFAULT `'active'` CHECK IN (`active`,`suspended`,`deleted`) | See state machine below |
| `created_at`, `updated_at` | INTEGER NOT NULL | |

No `display_name`, email or other personal column (constitution VII, FR-031).

### `player_aliases`

`id` PK · `player_id` → players ON DELETE CASCADE · `callsign` TEXT NOT NULL UNIQUE · `status`
CHECK IN (`approved`,`revoked`) DEFAULT `approved` · `created_at`. Index `idx_aliases_player`.
Only approved aliases are in the entrant context. When an alias is revoked and later approved for a
different entrant, the revoked row is deleted in the same batch (history lives in `alias_requests`
and `audit_log`), so `callsign` stays UNIQUE.

### `credentials`

`id` PK · `player_id` → players · `kind` CHECK IN (`access_key`,`recovery_code`) · `verifier` TEXT
NOT NULL UNIQUE (`sha256:<64 hex>`) · `created_at` · `created_by` (the kit's values, kept identical
to War Machines': `player` for self-service registration and key rotation, `organiser` for
recovery codes, `recovery` for a key issued by redeeming a code) · `expires_at` (recovery codes: issue + 72 h) · `used_at` · `revoked_at`.
`uq_live_access_key` UNIQUE (`player_id`) WHERE `kind='access_key' AND revoked_at IS NULL`;
`idx_credentials_player (player_id, kind)`.

### `sessions`

`id` PK · `player_id` → players · `token_hash` UNIQUE · `created_at` · `expires_at` (creation +
30 days, absolute) · `last_seen_at` (touched at most hourly) · `revoked_at`.
`idx_sessions_player`, `idx_sessions_expiry`.

### `registration_allowlist`

`callsign` TEXT PK · `note` TEXT (≤ 200 chars, organiser's words; no personal data) · `created_at`.

### `rate_limits`

`bucket` TEXT PK (`<limit>:<key>`; key = hashed client address `sha256("ip\0"+salt+"\0"+ip)[:32]`,
a callsign, or a player id) · `window_start` · `count`. Rows older than one day are pruned.

## Worked All tables

### `settings`

`key` TEXT PK · `value_json` TEXT NOT NULL · `updated_at`. Keys used now: `registration.mode`
(`"open"|"lists"|"allowlist"|"closed"`, default `"lists"` when absent), `club.name` (header text;
installation data, constitution II), `turnstile.siteKey` (public). Changed only through the CLI,
audited.

### `alias_requests`

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | |
| `player_id` | INTEGER NOT NULL → players | |
| `callsign` | TEXT NOT NULL | Validated as FR-001; not the requester's own callsign |
| `status` | TEXT NOT NULL CHECK IN (`requested`,`approved`,`rejected`,`withdrawn`,`revoked`) | |
| `requested_at` | INTEGER NOT NULL | |
| `decided_at`, `decided_by`, `reason` | | Set by the organiser (reason required) |

Unique partial index: one `requested` row per (`player_id`, `callsign`). At most 5 open requests
per entrant.

### `contests` (minimal registry; lifecycle in 007)

| Column | Type | Rules |
|---|---|---|
| `id` | TEXT PK | The rules document's `id` |
| `title` | TEXT NOT NULL | |
| `status` | TEXT NOT NULL CHECK IN (`draft`,`published`,`open`,`closed`,`judging`,`final`) | |
| `rules_json` | TEXT NOT NULL | Validated by the engine on write |
| `rules_hash` | TEXT NOT NULL | `rulesHash(contest)` |
| `starts_at`, `ends_at`, `uploads_close_at` | INTEGER NOT NULL | From `period` |
| `created_at`, `updated_at` | INTEGER NOT NULL | |

Written together with 003's `contest_refdata` row (status mapped, research R7).

### `entries`

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT NOT NULL → contests | |
| `player_id` | INTEGER NOT NULL → players | PK (`contest_id`, `player_id`) |
| `status` | TEXT NOT NULL CHECK IN (`incomplete`,`active`,`withdrawn`) | |
| `grp` | TEXT | Upper case, ≤ 40 chars; null when the contest has no group rule or the lists give none |
| `declarations_json` | TEXT NOT NULL DEFAULT `'{}'` | `{ <declaration id>: <option> }`, each option one of the declared ones |
| `entered_at` | INTEGER NOT NULL | First entry; kept on re-entry |
| `entered_by` | TEXT NOT NULL CHECK IN (`entrant`,`auto`,`organiser`) | |
| `first_upload_at` | INTEGER | Set once by 005 (`WHERE first_upload_at IS NULL`); never changed |
| `withdrawn_at` | INTEGER | Null unless withdrawn |
| `withdrawn_by` | TEXT CHECK IN (`entrant`,`organiser`,`deletion`) | |
| `updated_at` | INTEGER NOT NULL | |

Index `entries_player (player_id)`, `entries_contest_status (contest_id, status, grp)`.

### `declaration_changes`

`id` PK · `contest_id` · `player_id` · `declaration` TEXT · `old_value` TEXT (null at first choice) ·
`new_value` TEXT · `at` · `actor` (`entrant` or `organiser:<name>`) · `reason` (required for the
organiser). Append-only (triggers as `audit_log`).

### `rescore_requests` (003, rebuilt)

`kind` CHECK widened to (`country`,`list`,`entrant`). `entrant` detail:
`{ "player": <id>, "cause": "alias"|"group"|"declaration"|"withdrawal"|"deletion"|"restore" }`.
Rebuilt by copy → drop → rename inside the migration; existing rows and the index are kept.

### `audit_log` (003, unchanged)

New actions: `entrant.register` (actor `entrant:<id>`, formatted by Worked All's `AuthPolicy.audit`
from the `playerId` the kit passes; the organiser CLI's actor is `organiser:<name>`), `entrant.rotate-key`, `entrant.recover`,
`entrant.delete`, `entrant.suspend`, `entrant.restore`, `recovery.issue`, `alias.request`,
`alias.approve`, `alias.reject`, `alias.revoke`, `entry.enter`, `entry.withdraw`, `entry.restore`,
`entry.set-group`, `entry.set-declaration`, `registration.mode`, `allowlist.add`,
`allowlist.remove`, `contest.register`. `detail_json` never holds keys, codes, tokens, verifiers or
client addresses (FR-032).

### `changelog_entries` (003, unchanged)

New `kind`s: `entrant-group` ("An entrant's club was corrected", plus the reason unless the
organiser passes `--private`), `entrant-withdrawn` (organiser withdrawals only).

## State machines

**Player**: `active ⇄ suspended` (organiser, reason; suspension revokes sessions) · `active |
suspended → deleted` (entrant self-service or organiser; credentials and sessions deleted) ·
`deleted → active` only via organiser `recovery issue` (audited `entrant.restore`).

**Entry**: `(none) → incomplete | active` (enter; `incomplete` while a declaration lacks a value) ·
`incomplete → active` (last declaration chosen) · `active | incomplete → withdrawn` (entrant until
uploads close; organiser any time before `final`; deletion) · `withdrawn → active | incomplete`
(re-enter or organiser restore; `entered_at` and `first_upload_at` kept).

**Alias request**: `requested → approved | rejected | withdrawn` · `approved → revoked`.

**Contest** (this feature only reads it, except `contest register`): `draft → published → open →
closed → judging → final` (007 drives transitions).

## Derived: entrant context (engine `EntrantContext`, after D12)

`{ entrantId: String(players.id), callsign, aliases: approved alias callsigns, group: entries.grp,
declarations: entries.declarations_json, lists: 003 entrantContext(contest, listsAt(now),
callsign, now).lists, firstUploadAt: entries.first_upload_at }` (FR-023). No `swl` field.

## Validation summary

| Input | Rule | Error code |
|---|---|---|
| Callsign (register, alias, allowlist) | ≤ 20 chars; radio-kit validation and base-callsign normalisation | `VALIDATION_FAILED` (`details.field`, `details.hint`) |
| Access key / recovery code | ≤ 64 chars; normalises to 26 Crockford chars | `INVALID_CREDENTIALS` / `RECOVERY_INVALID` |
| Declaration value | one of the declaration's options | `DECLARATION_UNKNOWN_OPTION` |
| Declaration change after lock | refused for entrants | `DECLARATION_LOCKED` |
| Entry when ineligible | rule text in `details.rule` | `ENTRY_NOT_ELIGIBLE` |
| Entry outside the window | draft, or after uploads close | `ENTRY_CLOSED` |
| Organiser reason | 1–300 chars, required | CLI usage error (exit 2) |
