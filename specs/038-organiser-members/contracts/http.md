# HTTP contract: organiser accounts

All endpoints follow 024's organiser rules (024 contracts/http.md):

- Anyone who isn't a signed-in, active organiser gets `404 NOT_FOUND`, the same as an unknown
  address.
- Responses carry `Cache-Control: no-store`.
- Writes pass `organiserWrite`: the same-origin check, the body limit, the organiser rate limit and
  the daily allowance (`QUOTA_EXCEEDED`).
- Refusals are `409 ORGANISER_REFUSED` with `details.reason`. Bad input is `400 VALIDATION_FAILED`
  with `details.field`.
- Times are ISO 8601 strings in UTC, or `null`.

`:callsign` is the account's callsign, URL-encoded, matched case-insensitively.

## GET /organiser/accounts

Query parameters:

| Name | Rule |
|---|---|
| `q` | optional; trimmed and upper-cased; at most 20 characters of `A–Z 0–9 /`; anything else is `400 VALIDATION_FAILED` (`field: "q"`) |
| `status` | optional; `active`, `suspended` or `deleted` |
| `page` | optional; whole number ≥ 1; default 1. A page past the end returns an empty `accounts` list. |

```json
{
  "accounts": [
    {
      "callsign": "G4ABC",
      "status": "active",
      "organiser": false,
      "registeredAt": "2026-03-02T18:04:11Z",
      "lastSeenAt": "2026-12-20T09:12:40Z",
      "matchedAlias": null
    }
  ],
  "counts": { "active": 212, "suspended": 1, "deleted": 4 },
  "page": 1,
  "pageSize": 50,
  "total": 217
}
```

- Newest registration first; ties are broken by callsign.
- `counts` and `total` respect `q` but not `status`, so the filter can show every status's count.
- `matchedAlias` is the approved alias that matched `q` when the callsign itself didn't, otherwise
  `null`.

## GET /organiser/accounts/:callsign

`404 NOT_FOUND` if no account has this callsign.

```json
{
  "account": {
    "callsign": "G4ABC", "status": "active", "organiser": false, "you": false,
    "registeredAt": "…", "lastSeenAt": "…", "liveSessions": 2
  },
  "aliases": [{ "callsign": "G4ABD", "status": "approved" }],
  "aliasRequests": [{ "callsign": "M4ABC", "status": "requested", "requestedAt": "…", "decidedAt": null, "reason": null }],
  "entries": [ "…entrySummaries, as /me returns them…" ],
  "uploads": [
    { "at": "…", "completedAt": "…", "source": "N1MM", "mode": "merge", "status": "completed",
      "received": 412, "accepted": 398, "duplicate": 10, "rejected": 4, "removed": 0 }
  ],
  "history": [
    { "at": "…", "action": "entrant.suspend", "by": "M0XYZ", "reason": "logs under review" }
  ],
  "deletion": {
    "rescored": [{ "id": "wac-2026", "title": "Worked All Counties 2026", "status": "open" }],
    "withdrawn": [],
    "kept": [{ "id": "scrabble-2025", "title": "Scrabble 2025" }]
  },
  "actions": {
    "suspend": { "allowed": true },
    "restore": { "allowed": false, "why": "not_suspended" },
    "delete":  { "allowed": true }
  }
}
```

- `history[].by` is a callsign, `"command line"` for the command line's default actor, or
  `"member"` for an `entrant:<id>` actor.
- `actions[].why` is one of `self`, `target_organiser`, `not_active`, `not_suspended` or
  `already_deleted`. The server checks again on every write, whatever this said.
- The response carries no credential, session token, QRZ key, contact or image data. A test checks
  this by searching the raw response for the seeded values.

## POST /organiser/accounts/:callsign/suspend

Body: `{ "reason": "…" }`, 1–300 characters after trimming.

`200 { "callsign": "G4ABC", "status": "suspended" }`.

| Refusal (`details.reason`) | When |
|---|---|
| `self` | the account is the organiser's own |
| `target_organiser` | the account is an organiser when the write runs |
| `not_active` | the account is suspended or deleted (the message names which) |

After a success, every organiser's email is sent (`notifyOrganisers`, subject "Worked All: an
account changed"). An email failure doesn't fail the request; it adds an `email.failed` notice, as
in 024.

## POST /organiser/accounts/:callsign/restore

Body: `{ "reason": "…" }`. `200 { "callsign": "G4ABC", "status": "active" }`.

| Refusal | When |
|---|---|
| `self` | the account is the organiser's own (it can't be suspended while signed in, so this is defensive) |
| `not_suspended` | the account is active |
| `already_deleted` | the account is deleted; the message points to the recovery-code action |

Notified as for suspend.

## POST /organiser/accounts/:callsign/delete

Body: `{ "confirm": "G4ABC", "reason": "…" }`. `confirm` must equal the callsign, case ignored
(`VALIDATION_FAILED`, `field: "confirm"`, "Type G4ABC to confirm.").

`200 { "callsign": "G4ABC", "status": "deleted", "rescored": ["wac-2026"] }`.

| Refusal | When |
|---|---|
| `self` | the organiser's own account; the message points to their account settings |
| `target_organiser` | the account is an organiser when the batch runs; the message says to remove the role first |
| `already_deleted` | the account is already deleted |

Notified as for suspend. Rescoring runs later in the scoring queue (constitution I); the response
doesn't wait for it.

## Unchanged

`POST /organiser/recovery` keeps its contract. When it restores a deleted account, it now also
writes an `entrant.restore` notice (research R4).
