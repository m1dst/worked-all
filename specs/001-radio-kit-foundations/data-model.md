# Data Model: radio-kit Shared Foundations

**Feature**: [spec.md](spec.md) · **Research**: [research.md](research.md)

The kit owns no database. These are the in-memory and serialised entities its modules define,
plus the persisted records its `auth`/`imports` modules expect a product to store (full columns
in [contracts/schema.md](contracts/schema.md)).

## ProductIdentity

Product-specific names passed to `auth`, `http`, `imports`, `ops` and `web`. Every field is
required: no defaults (R4).

| Field | Type | Validation |
|---|---|---|
| `productId` | string | `[a-z][a-z0-9-]{2,30}`; used in resource names and logs |
| `displayName` | string | 1–60 chars |
| `keyPrefix` | string | 2 uppercase letters; distinct per product |
| `cryptoDomain` | string | `[a-z0-9-]+`; verifier input = `${cryptoDomain}/<purpose>/v1\0` + secret |
| `sessionCookie` | string | must start `__Host-` |
| `ipHashFallbackSaltRoot` | string | used only when `IP_HASH_SALT` is unset |
| `manifestDir` | string | relative dir, e.g. `.wm` |
| `backup` | `{ extension, cryptoDomain, magic }` | extension starts with `.` |
| `webStoragePrefix` | string | browser storage key prefix |

Values per product: [contracts/product-identity.md](contracts/product-identity.md).

## CountryFile (parsed)

| Field | Type | Notes |
|---|---|---|
| `version` | `{ id: string; date: string /* YYYY-MM-DD */ } \| null` | from `=VERyyyymmdd`; null if absent |
| `source` | string | caller label, e.g. URL or file name |
| `entities` | `Entity[]` | in file order |
| `aliases` | map prefix → `Alias` | first occurrence wins on duplicates |
| `exactCalls` | map call → `Alias` | from `=` entries; excludes the version marker |

**Entity**: `name`, `primaryPrefix` (without `*`; unique within a file and the entity's stable id), `waeOnly` (had `*`), `cqZone`, `ituZone`,
`continent` (`AF|AN|AS|EU|NA|OC|SA`), `lat`, `lon` (+east; file stores +west), `utcOffset`,
`dxcc` (numeric code when known from the kit's ARRL code table, else null).

**Alias**: `entity` (ref), optional overrides `cqZone`, `ituZone`, `continent`, `lat`, `lon`.

Validation: every header line has 8 colon-terminated fields; zones are integers in range
(CQ 1–40, ITU 1–90); continent in the set; an alias list ends with `;`. Errors carry the line number.

## CompiledCountryTable (serialised)

A compact JSON form for Worker use (R7): `{ format: "radio-kit/cty-compiled@1", version, entities: [...], prefixes: { [prefix]: [entityIndex, overrides?] }, exact: { [call]: [entityIndex, overrides?] } }`.
Deterministic: same `CountryFile` → byte-identical JSON (sorted keys).

## LookupResult

`{ kind: "entity", entity: { name, primaryPrefix, dxcc, waeOnly }, continent, cqZone, ituZone, lat, lon, matchedBy: "exact"|"prefix", matched: string }`
or `{ kind: "none", reason: "maritime-mobile"|"aeronautical-mobile" }`
or `{ kind: "unknown", reason: "no-match"|"invalid-callsign" }`.

## WpxPrefix

`string | null` (e.g. `N8`, `PA0`, `W1`). Null only for an invalid callsign. Rules: [contracts/dxcc.md](contracts/dxcc.md).

## CountryFileDiff

`{ from, to, entitiesAdded, entitiesRemoved, entitiesChanged (zones/continent/name), prefixesAdded, prefixesRemoved, exactAdded, exactRemoved, continentMoves: [{ match, fromContinent, toContinent }] }`.
Used to explain updates and to find QSOs needing re-classification (Worked All FR-032).

## UpdateResult

`{ status: "updated", file, compiled, diff } | { status: "not-modified" } | { status: "rejected", reason: "unreachable"|"parse-error"|"not-newer"|"sanity-failed", detail }`.
Sanity rules: parse completes; version present and newer; entity count ≥ 95% of current;
alias count ≥ 90% of current.

## KitRelease

`{ version: semver, tag: "vX.Y.Z", modules: string[], changelog: Entry[] }`; each entry is
`{ module, kind: "fix"|"feature"|"breaking", consumerAction?: string }`.

## Persisted by products (shapes the kit reads and writes)

| Record | Key fields | Lifecycle |
|---|---|---|
| Player (entrant) | `id`, `callsign` (base, unique), `status` active/suspended/deleted | Never hard-deleted while credentials exist; callsign never reopened |
| Credential | `kind` access_key/recovery_code, `verifier` (unique), `expires_at`, `used_at`, `revoked_at` | At most one live access key per player; recovery codes single-use, 72 h |
| Session | `token_hash` (unique), `expires_at` (30 days), `last_seen_at` (≤ hourly), `revoked_at` | Revoked on logout, rotation, recovery, suspension |
| Import | `id`, `(player_id, client_token)` unique, `mode` merge/replace, `status` receiving/completed, counters, product scope JSON | Completed once all batches arrive; retries idempotent |
| Import batch | `(import_id, batch_index)` | Insert-once |
| Rate limit | `bucket` (hashed), `window_start`, `count` | Fixed windows |
| Audit entry | `at`, `actor`, `action`, `subject`, `details_json` | Append-only; no secrets |

State transitions (unchanged from War Machines): Import `receiving → completed`; Credential
`live → used | revoked | expired`; Session `live → revoked | expired`; Player
`active ⇄ suspended → deleted`.
