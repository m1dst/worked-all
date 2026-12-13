# HTTP contract: Year on the Air music

## `GET /api/v1/wrapped/music?v=<version>`

This endpoint is public, needs no session, and only reads. It is rate limited like other public
reads.

| Case | Status | Body |
|---|---|---|
| No `Range`, the track is set and `v` matches | `200` | the whole file |
| `Range: bytes=a-b`, `bytes=a-` or `bytes=-n` inside the file | `206` | those bytes, with `Content-Range: bytes a-b/size` |
| A multi-range or malformed `Range` header | `200` | the whole file (RFC 9110 allows ignoring it) |
| A range starting at or beyond `size` | `416` | empty, with `Content-Range: bytes */size` |
| No track set, `v` missing or not the current version | `404` | `{ error: { code: "NOT_FOUND" } }` |
| `HEAD` | as `GET` | headers only, without reading the chunks |

Headers on `200` and `206`:

- `Content-Type`: the stored type;
- `Content-Length`;
- `Accept-Ranges: bytes`;
- `Cache-Control: public, max-age=31536000, immutable`;
- `X-Content-Type-Options: nosniff`;
- the API's usual `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.

`Accept-Ranges: bytes` is also sent on `404` and `416`.

Cost:

- At most 2 statements: the setting, then
  `SELECT seq, bytes FROM soundtrack_chunks WHERE seq BETWEEN ?1 AND ?2 ORDER BY seq`.
- Rows read: the chunks the range touches, at most 21.
- CPU: one copy of at most 2 MB.

## `GET /api/v1/config` (changed, additive)

A new field:

```json
"music": { "url": "/api/v1/wrapped/music?v=1765650000", "title": "Life Is Inevitable", "artist": "Cloudsystem", "licence": "Pixabay Content Licence" }
```

The field is `null` when no track is set. It costs no new statement, because the setting rides in
the existing settings read.
