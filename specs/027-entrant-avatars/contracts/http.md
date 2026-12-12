# Contract: HTTP API

All routes are under `/api/v1`. Errors use the existing shape and codes
(`VALIDATION_FAILED`, `NOT_FOUND`, `RATE_LIMITED`, `CONFLICT`, `UNAUTHENTICATED`, `FORBIDDEN`).
Every write needs a session cookie and passes `assertSameOrigin` (organiser writes pass
`organiserWrite`, which includes it).

## The entrant's own photo

### `GET /me` (changed)

Gains `avatar`:

```json
{
  "avatar": {
    "approved": 812,
    "waiting": { "id": 815, "submittedAt": "2026-12-14T10:02:11Z" },
    "notice": { "kind": "rejected", "reason": "Please use a photo of yourself.", "at": "2026-12-13T19:40:00Z" }
  }
}
```

`approved` is the version (or null); `waiting` and `notice` are null when there are none.

### `PUT /me/avatar`

Saves a photo to wait for approval, replacing any waiting one (R8).

- **Body** (JSON, at most 80,000 bytes):
  `{ "large": "data:image/webp;base64,…", "small": "data:image/webp;base64,…" }`
- **Checks**, in order; the first failure answers `422 VALIDATION_FAILED` with `field` and a plain
  message, and nothing is stored:
  1. both are data URIs of PNG, JPEG or WebP whose declared type matches the bytes, and both share
     one type;
  2. `inspectRaster` passes for each (R3), and its reason is the message;
  3. `large` is exactly 256 × 256 and at most 48,000 bytes; `small` is exactly 64 × 64 and at most
     8,000 bytes.
- **Limit**: `LIMITS.avatar`, 10 saves a day per player → `429 RATE_LIMITED`, "You can change your
  photo 10 times a day; try again tomorrow."
- **Refused** for a suspended account (`403 FORBIDDEN`).
- **Writes** (one batch): delete the waiting row, insert the new one, delete any notice, audit
  `avatar.submit`.
- **201**: `{ "waiting": { "id": 815, "submittedAt": "…" } }`

### `GET /me/avatar/waiting?size=large|small`

The entrant's own waiting photo, for their account page. `Cache-Control: no-store, private`;
headers as for the public picture below. 404 when none.

### `DELETE /me/avatar/waiting`

Withdraws the waiting photo. Audit `avatar.withdraw`. `200 { "ok": true }`; 404 when none.

### `DELETE /me/avatar`

Removes the approved photo (the badge shows again). Bumps the player's contests. Audit
`avatar.remove` (actor `entrant:<id>`). `200 { "ok": true }`; 404 when none.

### `POST /me/avatar/notice/dismiss`

Deletes the notice. `200 { "ok": true }`.

## Public pictures

### `GET /avatars/:callsign?v=<version>&size=large|small`

- `:callsign`: a player's main callsign (upper-cased; `/` must be URL-encoded as `%2F`).
- Serves the **approved** photo of an **active** player; `size` defaults to `small`.
- **Headers**: `API_SECURITY_HEADERS`, `Content-Type` (the checked type), `Content-Length`,
  `Content-Disposition: inline; filename="avatar.<webp|jpg|png>"`, and `Cache-Control:
  public, max-age=31536000, immutable` when `v` equals the current version, otherwise
  `public, max-age=300`.
- **404** `NOT_FOUND` when there is no approved photo, the player isn't active, or the stored bytes
  no longer pass the checks (FR-013).
- `HEAD` is answered the same way without a body.

## Where versions appear (changed, read-only)

Each of these gains `avatar: <version> | null` per entrant; the client builds
`/api/v1/avatars/<callsign>?v=<avatar>&size=…` only when it isn't null, and shows the badge
otherwise.

| Route | Field |
|---|---|
| `GET /contests/:id/boards/:board` | each row |
| `GET /contests/:id/entrants/:callsign` | the entrant |
| `GET /contests/:id/results` and `/results/revisions/:n` | each row (the stored revision is untouched; the version is joined when the response is built) |

## Organisers

All need a signed-in organiser (404 for anyone else, as in 024).

### `GET /organiser/avatars`

```json
{ "waiting": [{ "id": 815, "callsign": "M0ABC", "submittedAt": "2026-12-14T10:02:11Z" }] }
```

Oldest first. `Cache-Control: no-store`.

### `GET /organiser/avatars/:id/image?size=large|small`

A waiting photo, for review. `Cache-Control: no-store, private`; headers as for the public
picture. 404 when it isn't waiting any more.

### `POST /organiser/avatars/:id/approve`

Body `{ "reason"?: string }` (optional). One batch, guarded on `id` still waiting (R8): the
approved row replaced, the waiting row deleted, the player's contests bumped, audit
`avatar.approve`. `200 { "callsign": "M0ABC", "version": 816 }`. `409 CONFLICT` "That photo was
already decided, withdrawn or replaced." when the guard fails.

### `POST /organiser/avatars/:id/reject`

Body `{ "reason": string }` (1–300 characters). Deletes the waiting row, writes the notice, audit
`avatar.reject`. `200 { "callsign": "M0ABC" }`; `409` as above.

### `POST /organiser/avatars/remove`

Body `{ "callsign": string, "reason": string }`. Deletes the approved photo, writes the notice,
bumps the player's contests, audit `avatar.remove` (actor `organiser:<callsign>`).
`200 { "callsign": "M0ABC" }`; `404` when the entrant has no approved photo.

### `GET /organiser` and `GET /me/roles` (changed)

The waiting count and attention items include `avatars-waiting`, linking to `/organiser#avatars`.
