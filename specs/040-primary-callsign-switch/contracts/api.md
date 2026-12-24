# Contract: Worker API and pages

All routes are under `/api/v1`. Writes pass the existing origin check, session or organiser check,
bounded JSON body and rate limits. Errors use the existing `{error: {code, message}}` shape.

## Entrant: switch my primary

`POST /me/primary`

Request:

```json
{ "callsign": "M9WHQ" }
```

- `callsign`: one of the caller's approved aliases, normalised like other callsign input.
- Limits: `LIMITS.entrantWrite`, then the switch's own 24-hour rule (FR-016).

Responses:

| Status | Body | When |
|---|---|---|
| 200 | `{ "callsign": "M9WHQ", "aliases": ["2E0WHQ"] }` | Switched. The body is the new principal's callsign and approved aliases |
| 400 | `VALIDATION_FAILED` | Missing or malformed callsign |
| 409 | `NOT_AN_APPROVED_ALIAS` | The callsign is not one of the caller's approved aliases (including requested, rejected, revoked, or someone else's) |
| 409 | `PRIMARY_CHANGED` | The primary or the alias changed at the same moment (FR-017). Reload and try again |
| 429 | `SWITCH_TOO_SOON` | The caller switched less than 24 hours ago. `message` says when they can switch again |

The session stays valid; `/auth/me` returns the new callsign on the next request.

## Organiser: switch an entrant's primary

`POST /organiser/accounts/:callsign/primary`

- `:callsign`: the entrant's primary or any approved alias (accounts are found by either, ADR-0042).

Request:

```json
{ "callsign": "M9WHQ", "reason": "Licence upgrade, entrant asked by email" }
```

- `reason`: required, 1 to 300 characters (`reasonOf`).
- Guarded by `organiserWrite` (origin, organiser, body, limit, allowance). No 24-hour rule.
- Like suspend and restore, other organisers are notified (`notifyOrganisers`).

Responses: as above, without `SWITCH_TOO_SOON`; `400 VALIDATION_FAILED` (`details.field` `reason`)
with no reason or one over 300 characters, as suspend and restore answer; `404` for an
unknown or deleted account. A suspended account can be switched.

## Entrant: when they may switch again

`GET /me` gains `"switchAllowedAt": "2027-01-11T12:00:00Z"` (ISO 8601 UTC) while the 24-hour rule
applies after the entrant's last switch, or `null` when they may switch now (FR-016). The account
page uses it to disable the buttons and say when; `SWITCH_TOO_SOON` carries the same time in
`details.allowedAt`.

## Entrant: account notices

`GET /me` gains:

```json
"notice": { "kind": "primary-switched", "from": "2E0WHQ", "to": "M9WHQ", "reason": "…", "at": 1798100000 }
```

or `"notice": null`.

`POST /me/notices/dismiss` (empty JSON body) deletes the caller's notice: `200 { "ok": true }`, as the
avatar notice's dismiss does. Dismissing when there is no notice is harmless.

## Principal

`/auth/me`, `/auth/login` and `/auth/recover` return the principal as today (`callsign` is always
the primary, `aliases` the approved aliases). The principal carries no `fingerprintCallsign`: the
kit builds it without a database read. Instead:

- `GET /scoring/bootstrap` gains `fingerprintCallsign`: the callsign that forms the station part
  of fingerprints for records with no station callsign or operator (research R4). The upload
  page's preview and QRZ pairing use it, so the browser's fingerprints equal the server's.
- `GET /me` gains the same `fingerprintCallsign`. The account page keeps QRZ keys on the device
  under it (research R10).

## Sign-in

`POST /auth/login` and `POST /auth/recover` accept the primary or any approved alias as `callsign`
(contract [kit-auth.md](kit-auth.md)). The response's principal always carries the primary. A
requested, rejected, revoked or unknown callsign gets exactly the response a wrong key gets.

## Public pages by callsign

`GET /contests/:id/entrants/:callsign`:

- under the primary: as today;
- under an approved alias: `200 { "redirect": "<primary>" }`, `Cache-Control: no-store`. The SPA
  replaces the URL with the primary's and loads it;
- otherwise: `404`, as today.

`GET /avatars/:callsign`: serves the picture for the primary or an approved alias.

Wrapped: unchanged behaviour; its ETag includes the callsign.

## Published results

`GET /contests/:id/results` (and revisions): adjustments show the callsign from the same revision's
result rows, so each entrant has one callsign in the table.

## Pages

- **Account page** (`apps/web/src/pages/Account.tsx`, "Your other callsigns"): each approved alias
  has a "Make this my main callsign" button. It opens a confirmation that names both callsigns,
  says the old one stays as another callsign and still signs in, says published results keep the
  callsign they were published with, and says how soon they can switch again. Confirm, then the
  page shows the new primary. Requested and revoked aliases have no button. Inside the 24-hour
  window the buttons are disabled with the time they can switch again.
- **Account page notice**: when `notice` is set, a dismissible message at the top: "An organiser
  changed your main callsign from 2E0WHQ to M9WHQ: <reason>. Sign in with either."
- **Organiser account page** (`apps/web/src/organiser/Account.tsx`): beside each approved alias, a
  "Make main callsign" action with a required reason, using the existing confirm-with-reason
  pattern of suspend and restore.
- Both work at phone and desktop widths and pass the axe checks (FR-020).
