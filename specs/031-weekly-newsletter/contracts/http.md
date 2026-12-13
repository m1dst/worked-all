# HTTP contract: newsletter (organisers only)

All routes are under `/api/v1/organiser/newsletter`. Each is organisers only (`requireOrganiser`:
404 for anyone else). Writes go through `organiserWrite` (same origin, JSON body, rate limit and
daily quota) and need a `reason` of 1–300 characters, except where noted.

## `GET /organiser/newsletter`

```jsonc
{
  "email": { "available": true },               // false: no EMAIL binding or From address (US1 scenario 2)
  "address": { "set": true, "masked": "s…c@groups.io", "status": "ok" | "unverified" | "failed" | null },
  "quiet": "skip" | "short",
  "note": { "week": "2027-W09", "text": "…" } | null,
  "issue": {                                    // this week's, or null before Sunday's prepare
    "week": "2027-W09", "state": "prepared", "gatheredAt": "2027-03-07T20:00:00Z",
    "subject": "Worked All this week: 1–7 March", "sentAt": null, "heldBy": null, "reason": null
  } | null,
  "last": { "week": "2027-W08", "state": "sent", "sentAt": "2027-03-01T07:00:00Z" } | null,
  "nextSend": "2027-03-08T07:00:00Z"
}
```

The address is masked as organiser email masks it (`maskEmail`).

## `GET /organiser/newsletter/preview?week=2027-W09&format=html|text`

The issue's HTML as its own document (`Content-Type: text/html`), with the header
`Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'`
and `X-Content-Type-Options: nosniff`, or its text (`text/plain`). 404 when there is no issue for the
week. The Organiser page shows the HTML in an `<iframe sandbox>` (research R10).

## `POST /organiser/newsletter/address`

Body `{ "address": "sdarc@groups.io", "reason": "…" }`. Stores `newsletter.to` and
`newsletter.origin` (the request's origin). 400 `VALIDATION_FAILED` for an address
`normaliseEmail` rejects. Audit `newsletter.address` `{"set": true}`.

## `POST /organiser/newsletter/address/remove`

Body `{ "reason": "…" }`. Removes `newsletter.to`. Audit `{"set": false}`. Nothing is prepared or
sent while it is unset.

## `POST /organiser/newsletter/test`

Body `{}` (no reason). Sends a short test message to the list address, with the newsletter's design
and "This is a test" in its header. Response `{ "status": "ok" | "unverified" | "failed", "code"?: "E_…" }`.
`unverified` links to the setup guide. Audit `newsletter.test`. At most 5 a day.

## `POST /organiser/newsletter/copy`

Body `{ "week": "2027-W09" }` (no reason). Sends the week's rendered issue to the organiser's **own**
email address (024, already verified with Cloudflare), not the list, for checking it in mail clients
(FR-005c). 409 `NO_EMAIL` when the organiser has no address set. Audit `newsletter.test`. At most 5 a
day.

## `POST /organiser/newsletter/settings`

Body `{ "quiet": "skip" | "short", "reason": "…" }`. Audit `newsletter.settings`.

## `POST /organiser/newsletter/note`

Body `{ "text": "…" (0–1,000 characters; empty clears it), "reason": "…" }`. Stores the note for the
next unsent issue's week. If that issue is already `prepared` or `held`, it is re-rendered with the
note at once (FR-005d). Audit `newsletter.note` (the text is in the issue, not the audit row).

## `POST /organiser/newsletter/hold`, `/release`

Body `{ "week": "2027-W09", "reason": "…" }`. `hold` moves `prepared` → `held`; `release` moves it
back. 409 `WRONG_STATE` otherwise. Audit `newsletter.hold` / `newsletter.release`.

## `POST /organiser/newsletter/send`

Body `{ "week": "2027-W09", "reason": "…", "confirm": true }`. Sends now a `prepared` or `held`
issue. The send is guarded: when two organisers press at once, one gets `{ "status": "sent" }` and
the other 409 `ALREADY_SENT` (FR-010). A failed send answers `{ "status": "failed", "code": "E_…" }`
and leaves the issue `prepared` for one more try.

## Errors

The site's usual envelope (`{ "error": { "code", "message" } }`): `NOT_FOUND`,
`VALIDATION_FAILED`, `WRONG_STATE`, `ALREADY_SENT`, `EMAIL_UNAVAILABLE` (no binding),
`RATE_LIMITED`.
