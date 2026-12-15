# HTTP contract: contact downloads

All responses are `Cache-Control: no-store`. Errors use the site's usual `{ error: { code, message, … } }`.

## `GET /api/v1/me` (changed)

Adds `contactDownloads: "on" | "off"`.

## `POST /api/v1/me/contacts/download`

Starts a download. Same-origin. The entrant must be signed in (suspended entrants are allowed). The
body is empty.

`201`:

```json
{ "id": "k3J…", "asOf": "2026-12-15T10:42:00Z", "expiresAt": "2026-12-15T11:12:00Z",
  "first": "2019-03-02T18:04:11Z", "last": "2026-12-14T21:30:05Z", "callsign": "M1DST" }
```

`first` and `last` are `null` when the entrant has no contacts. The client then shows "nothing to
download yet" and fetches no page (spec US1 scenario 4). A start with no contacts does not count
towards the limit: the check happens before `consumeLimit`.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | not signed in |
| 403 | `DOWNLOADS_OFF` | the switch is off |
| 429 | `RATE_LIMITED` | 3 starts this hour; `retryAt` given |
| 503 | `QUOTA_EXCEEDED` | daily download rows reached; `retryAt` = next 00:00 UTC |

## `GET /api/v1/me/contacts/download/:id?after=<cursor>`

One page. `after` is absent for the first page. Otherwise it is the opaque `next` from the previous
page.

`200`:

```json
{
  "columns": ["worked_call", "station_call", "operator", "qso_at", "band", "band_rx", "mode", "submode",
              "grid", "my_grid", "prop_mode", "sat_name", "pota_ref", "sota_ref", "wwff_ref",
              "my_pota_ref", "my_sota_ref", "my_wwff_ref", "iota", "sig", "sig_info", "state", "cnty",
              "tx_pwr", "custom_json"],
  "rows": [["DL1AA", "M1DST", null, 1552.., "20m", null, "CW", null, "JO62", "IO91", …], …],
  "next": "MTU1Mjk…"
}
```

- At most 1,000 rows. `next` is `null` on the last page, when the row is marked finished.
- `qso_at` is an epoch second.
- The cursor is base64url of `qso_at|fingerprint` and is only meaningful to the server.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | not signed in |
| 404 | `NOT_FOUND` | unknown id, another entrant's id, or expired |
| 403 | `DOWNLOADS_OFF` | switched off since the start |
| 503 | `QUOTA_EXCEEDED` | daily download rows reached |
| 400 | `VALIDATION_FAILED` | malformed cursor |

Budget per page: 1 batch of the download row, the setting, `usage_daily` and the page query, then 1
batch updating `contact_downloads` and `usage_daily.download_rows`. CPU target ≤ 8 ms cold at 1,000
rows (T-bench).

## `POST /api/v1/organiser/downloads/contacts`

`organiserWrite` (same-origin, organiser, rate limit, allowance). Body
`{ "enabled": boolean, "reason": string }`. The reason is required (`reasonOf`). Returns
`{ "contactDownloads": "on" | "off" }`.

## `GET /api/v1/organiser` (changed)

Adds:

```json
"contactDownloads": { "state": "on", "changedAt": "…" | null, "today": { "downloads": 4, "rowsRead": 12345, "stopAt": 1000000 } }
```

`today.downloads` counts `contact_downloads` rows started today, and `rowsRead` comes from
`usage_daily.download_rows`.
