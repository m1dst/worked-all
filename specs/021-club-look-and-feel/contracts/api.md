# API contract additions (021)

## `GET /api/v1/config` (additions)

```json
{
  "clubName": "SDARC",
  "clubUrl": "https://www.sdarc.net",
  "clubLogoUrl": "/api/v1/club/logo?v=1795800161",
  "clubInvite": { "kind": "email", "value": "organiser@example.org" },
  "sourceUrl": null
}
```

- `clubUrl`, `sourceUrl`: string or null.
- `clubLogoUrl`: string or null (null when no valid logo is stored).
- `clubInvite`: `{ kind: "email" | "url", value }` or null.
- The existing fields and caching are unchanged.

## `GET /api/v1/club/logo`

| Case | Status | Headers | Body |
|---|---|---|---|
| A valid logo, `?v=` equals the current version | 200 | `Content-Type: image/png\|jpeg\|webp`, `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, the API security headers | the raw bytes |
| A valid logo, `?v=` missing or stale | 200 | the same, but `Cache-Control: public, max-age=300` | the raw bytes |
| No logo, or the stored value is invalid | 404 | the standard error | `{"error":{"code":"NOT_FOUND",…}}` |

- One D1 read; no auth; GET and HEAD only.

## `GET /api/v1/version` (addition)

```json
{ "version": "0.1.113", "build": "04e6548-202612051000", "builtAt": "2026-12-05T10:00:00Z" }
```

- `builtAt` is null when `build` doesn't match `<hex sha>-<YYYYMMDDHHmm>`.
