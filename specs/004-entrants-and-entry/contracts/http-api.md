# Contract: HTTP API (004)

**Conventions:**
- All endpoints are under `/api/v1`; request and response bodies are JSON.
- Errors use the kit's envelope: `{ "error": { "code", "message", "details"? }, "requestId" }`.
- State-changing requests are POSTs and must:
  - carry `Origin` equal to the site's own origin (`CSRF_REJECTED` otherwise);
  - be `application/json` (`UNSUPPORTED_MEDIA_TYPE` otherwise);
  - be at most 16 KB (`PAYLOAD_TOO_LARGE`).
- API responses carry the kit's security headers (CSP `default-src 'none'; frame-ancestors 'none'`,
  `Cache-Control: no-store`).
- Signed-in means a valid `__Host-wa_session` cookie:
  - a missing cookie gives `UNAUTHENTICATED`;
  - an expired or revoked one gives `SESSION_EXPIRED`;
  - a suspended account gives `ACCOUNT_SUSPENDED`.
- Times are ISO 8601 strings in responses.

`Principal` = `{ "callsign": "G4OED", "aliases": ["M7ABC"], "status": "active", "sessionExpiresAt": "…" }`
(no internal id is exposed).

## Configuration

| Method | Path | Response |
|---|---|---|
| GET | `/config` | `{ "clubName", "registrationMode", "turnstileSiteKey"? }` (site key only when a secret is configured) |

## Authentication (kit `auth`, Worked All policy)

**POST `/auth/register`**
- Request: `{ callsign (≤ 20), turnstileToken? (≤ 4096) }`.
- Response 201: `{ principal, accessKey: "WA-…" }` plus the session cookie.
- Errors:
  - `RATE_LIMITED` (`Retry-After`, `details.retryAfterSeconds`)
  - `VALIDATION_FAILED` (`details.hint`, e.g. letter O for zero; `details.notACallsign` for SWL-style identifiers, D12)
  - `REGISTRATION_CLOSED`
  - `NOT_ON_LIST` (mode `lists`)
  - `NOT_ALLOWLISTED`
  - `TURNSTILE_FAILED`
  - `CALLSIGN_TAKEN` (registered callsign or approved alias, including one whose account is suspended or deleted)

**POST `/auth/login`**
- Request: `{ callsign, accessKey (≤ 64) }`.
- Response 200: `{ principal }` plus the cookie.
- Errors:
  - `INVALID_CREDENTIALS`, identical for an unknown callsign and a wrong key; `details.wrongProduct: true` when the key carries another product's prefix
  - `ACCOUNT_SUSPENDED`
  - `RATE_LIMITED`

**POST `/auth/logout`**
- Request: `{ all?: boolean }`.
- Response: `{ revoked: "current" | "all" | "none" }`; the cookie is cleared.

**POST `/auth/rotate-key`** (signed in)
- Response: `{ principal, accessKey }` plus a new cookie. The old key and every other session are revoked.

**POST `/auth/recover`**
- Request: `{ callsign, recoveryCode (≤ 64), turnstileToken? }`.
- Response: `{ principal, accessKey }` plus the cookie.
- Errors:
  - `RECOVERY_INVALID`, uniform for a used, expired, unknown or other-callsign code
  - `ACCOUNT_SUSPENDED`
  - `TURNSTILE_FAILED`
  - `RATE_LIMITED`

**GET `/auth/me`**
- Response: `{ authenticated, principal | null }`.

## Account (signed in)

**GET `/me`**
- Response: `{ principal, registeredAt, aliases: [{ callsign, status }], aliasRequests: [{ id, callsign, status, requestedAt, decidedAt?, reason? }], entries: [EntrySummary], sessions: [{ current, createdAt, lastSeenAt, expiresAt }] }`.

**GET `/me/export`**
- Response: an attachment, `worked-all-<CALL>-data.json`. It holds the same data as `/me`, plus each entry's declaration history and the entrant's own audit entries (actions and times only).
- It holds no verifiers, tokens or other entrants' data (FR-029, FR-032).

**POST `/me/aliases`**
- Request: `{ callsign }`.
- Response 201: `{ request }`.
- Errors:
  - `VALIDATION_FAILED`
  - `ALIAS_UNAVAILABLE` (the callsign is a registered callsign or approved alias)
  - `ALIAS_LIMIT` (5 open requests)
  - `RATE_LIMITED`

**POST `/me/aliases/:id/withdraw`**
- Withdraws a still-requested alias.

**POST `/me/delete`**
- Request: `{ confirmCallsign }`, which must equal the principal's callsign (`VALIDATION_FAILED` otherwise).
- Response: `{ deleted: true }`; the cookie is cleared (FR-030).
- Refused `409 ORGANISER_REFUSED` with `details.reason: "last_organiser"` while the account is the
  only organiser (added after 038, research R11); nothing is deleted.

## Contests and entries

`EntrySummary` = `{ contestId, title, status: "incomplete"|"active"|"withdrawn", group|null, declarations: {id: value}, enteredAt, firstUploadAt|null, locked: { <declId>: boolean } }`.

**GET `/contests`**
- Response: `[{ id, title, status, startsAt, endsAt, uploadsCloseAt, entryOpen }]`.
- Lists published, open and closed contests only.

**GET `/contests/:id/entry`**
- Response: `{ contest: { id, title, status, entryOpen, rule: "You can enter if …", groupLabel?, declarations: [{ id, label, options, lock }] }, me?: { eligible, reason?, group|null, entry?: EntrySummary } }`.
- `me` is present only when signed in.
- Error: `NOT_FOUND` for drafts and unknown ids.

**POST `/contests/:id/entry`**
- Request: `{ declarations?: { id: value } }`.
- Response 200 or 201: `{ entry: EntrySummary }`.
- Enters, re-enters or completes an entry.
- Errors:
  - `ENTRY_NOT_ELIGIBLE` (`details.rule`: the whole sentence, "You can enter if … .", in the rules page's words)
  - `ENTRY_CLOSED`
  - `DECLARATION_UNKNOWN_OPTION`
  - `DECLARATION_LOCKED`

**POST `/contests/:id/entry/declarations`**
- Request: `{ declarations: { id: value } }`.
- Response: `{ entry }`. Locks are checked by the engine.

**POST `/contests/:id/entry/withdraw`**
- Response: `{ entry }`.
- Error: `ENTRY_CLOSED` after uploads close.

## Worker-internal services (for 005/007; not HTTP)

- **`ensureEntry(db, contestId, playerId, now, by)`**: the same rules as POST entry. Returns the entry, or `{ eligible: false, rule }`.
- **`markFirstUpload(db, contestId, playerId, at)`**: an idempotent statement for 005's import batch.
- **`entrantContextFor(db, contestId, playerId, now)`**: returns the engine `EntrantContext` (FR-023).
- **`activeEntries(db, contestId)`**: returns the eligible entrants for leaderboards (006). Withdrawn and incomplete entries are excluded.

## New error codes (Worked All, via `defineErrorCodes`)

| Code | Status |
|---|---|
| `NOT_ON_LIST` | 403 |
| `ENTRY_NOT_ELIGIBLE` | 403 |
| `ENTRY_CLOSED` | 409 |
| `DECLARATION_UNKNOWN_OPTION` | 400 |
| `DECLARATION_LOCKED` | 409 |
| `ALIAS_UNAVAILABLE` | 409 |
| `ALIAS_LIMIT` | 409 |

The kit codes (`VALIDATION_FAILED`, `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS`, `RECOVERY_INVALID`, `FORBIDDEN`, `CSRF_REJECTED`, `REGISTRATION_CLOSED`, `NOT_ALLOWLISTED`, `ACCOUNT_SUSPENDED`, `TURNSTILE_FAILED`, `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `CALLSIGN_TAKEN`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `INTERNAL_ERROR`, `QUOTA_EXCEEDED`) are unchanged.
