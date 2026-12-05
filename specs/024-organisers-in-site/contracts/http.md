# HTTP contract: `/organiser/*` and `/me/roles`

## Rules for every endpoint

**Who may call:**
- Every endpoint below except `/me/roles` needs a signed-in organiser (`requireOrganiser`). Anyone
  else gets **404** `NOT_FOUND`, the same as an unknown address.

**Writes** (all POST; the kit's router takes GET and POST) also need:
- **Same origin:** `assertSameOrigin`.
- **JSON** bodies, up to 16 KB; 64 KB for `rules` bodies. Over the limit: 413.
- **Rate limit:** `organiserWrite`, 300 per hour per player. Over the limit: 429 with
  `retryAfter`.
- **Daily write allowance** headroom. When it is used up: 503 `{error:"daily_limit"}`.
- **A reason:** `reason`, 1–300 characters, otherwise 400 `reason_required`.
- **A typed confirmation** where marked ✱: `confirm` must equal the target id or callsign,
  otherwise 400 `confirm_mismatch`.

**Refusals** from a service are 409 `{error:{code:"ORGANISER_REFUSED", message, details:{reason}}}` (`reason`: `not_registered`, `already_organiser`, `not_organiser`, `last_organiser`, `invalid`). The message is the CLI's text.

## Roles

`GET /me/roles` → `{ organiser: false }` | `{ organiser: true, waiting: number }`

This needs a session; without one, 401 as `/me`.

## Overview

`GET /organiser` →

```json
{ "waiting": [WaitingItem], "notices": [{ "at": 0, "kind": "", "text": "" }],
  "organisers": [{ "callsign": "", "grantedAt": 0, "grantedBy": "", "email": "m…@example.org" | null, "you": true }],
  "you": { "callsign": "", "email": "full@address" | null, "emailStatus": "ok|unverified|failed|null" },
  "email": { "available": true },
  "contests": [{ "id": "", "title": "", "status": "", "next": { "to": "", "at": 0 } | null }] }
```

## Approvals

- `GET /organiser/aliases` → `[{ id, callsign, alias, requestedAt, note }]`
  - The pending requests; same query as `entrants aliases pending`.
- `POST /organiser/aliases/:id/approve` `{reason}` → `{ callsign, alias }`
- `POST /organiser/aliases/:id/reject` `{reason}` → `{ callsign }`
- `POST /organiser/recovery` `{callsign, reason}` → `{ callsign, code, expiresAt, restored }`
  - The code is in this response only. The response carries `Cache-Control: no-store`.
- `GET /organiser/members/held` → `[{ runId, list, startedAt, adds:[callsign], removes:[callsign], counts }]`
- `POST /organiser/members/:runId/confirm` `{reason}` → `{ applied }`
- `POST /organiser/members/:runId/reject` `{reason}` → `{ runId }`

## Contests

- `GET /organiser/contests/:id` → `{ id, title, status, rules, rulesHash, next, adjustments:[…], finalise: { blockers:[string], command } }`
  - `rules` is the stored JSON, so the browser can compute the diff.
- `POST /organiser/contests/check` `{rules}` → `{ ok, errors:[Issue], warnings:[Issue], id?, title? }`
  - Stores nothing.
- `POST /organiser/contests/draft` `{rules, reason}` → `{ id, status:"draft", rulesHash, warnings }`
- `POST /organiser/contests/:id/publish` `{reason, confirm}` ✱ → `{ id, status:"published" }`
  - Publishes the stored draft (the same as register with status published).
- `POST /organiser/contests/:id/amend` `{rules, reason, confirm, fromHash}` ✱ → `{ id, toHash, summary:[string] }`
  - Returns 409 `stale` when `fromHash` isn't the current hash.
- `POST /organiser/contests/:id/advance` `{reason, confirm}` ✱ → `{ id, steps:[{from,to}] }`
  - Makes the overdue timed steps (`results advance`); refused when nothing is due.
- `POST /organiser/contests/:id/adjustments` `{ …AdjustInput minus actor/now, reason }` → `{ id }`
- `POST /organiser/contests/:id/adjustments/:adjId/undo` `{reason}` → `{ id }`

## Organisers and email

- `POST /organiser/organisers` `{callsign, reason, confirm}` ✱ → `{ callsign }`
  - Refusals: `not_registered`, `already_organiser`.
- `POST /organiser/organisers/:callsign/remove` `{reason, confirm}` ✱ → `{ callsign }`
  - Refusals: `last_organiser`, `not_organiser`.
- `POST /organiser/me/email` `{email}` → `{ email, emailStatus }`
  - Sends a test email when it is available.
- `POST /organiser/me/email/remove` → `{ email: null }`
- `POST /organiser/me/email/test` → `{ emailStatus }`
