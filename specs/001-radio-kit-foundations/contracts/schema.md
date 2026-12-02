# Contract: D1 schema required by `auth` and `imports`

The kit ships **no migrations** (FR-034). A product's own migrations must create these tables
with at least these columns, constraints and indexes. The names are **War Machines' existing
names**, adopted as-is so that War Machines needs no migration (FR-041, SC-007). Worked All
creates identical tables in its first migration; its UI calls players "entrants".

| Table | Required columns | Constraints / indexes |
|---|---|---|
| `players` | `id INTEGER PK`, `callsign TEXT NOT NULL UNIQUE`, `status TEXT NOT NULL CHECK IN ('active','suspended','deleted')`, `created_at`, `updated_at` | — |
| `player_aliases` | `id`, `player_id → players`, `callsign UNIQUE`, `status CHECK IN ('approved','revoked')`, `created_at` | — |
| `credentials` | `id`, `player_id → players`, `kind CHECK IN ('access_key','recovery_code')`, `verifier UNIQUE`, `created_at`, `created_by`, `expires_at`, `used_at`, `revoked_at` | `uq_live_access_key` unique on `player_id` where live access key; `idx_credentials_player (player_id, kind)` |
| `sessions` | `id`, `player_id → players`, `token_hash UNIQUE`, `created_at`, `expires_at`, `last_seen_at`, `revoked_at` | `idx_sessions_player`, `idx_sessions_expiry` |
| `registration_allowlist` | `callsign PK`, `note`, `created_at` | — |
| `imports` | `id TEXT PK`, `player_id`, `client_token`, `mode CHECK IN ('merge','replace')`, `replace_games_json`, `source`, `status CHECK IN ('receiving','completed')`, `batch_count`, `records_received/accepted/duplicate/rejected/removed`, `affected_games_json`, `completion_nonce`, `created_at`, `updated_at`, `completed_at` | `UNIQUE (player_id, client_token)`; `idx_imports_player` |
| `import_batches` | `import_id → imports`, `batch_index`, `record_count`, `accepted`, `duplicate`, `rejected`, `received_at` | `PK (import_id, batch_index)` |
| `rate_limits` | `bucket PK`, `window_start`, `count` | — |

**Generic meaning of the `*_games_json` columns**: JSON arrays of the product's *scope ids*
(War Machines: game ids `YYYY-MM`; Worked All: contest ids). The kit treats them as opaque.

Products may add columns and tables. They must not remove or rename these.

`audit_log` is **not** kit-required (changed by Worked All 004, research R2): `auth` writes audit
rows only through `AuthPolicy.audit`, which receives facts (player id, callsign, action), so each
product keeps its own audit table and formats its own actor and target.
`test/schema.sql` in the kit is generated from this table and checked against War Machines'
`migrations/0001_initial.sql` in a kit CI job.
