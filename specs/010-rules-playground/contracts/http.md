# Contract: HTTP (010)

Both routes are `GET`, public, JSON, under `/api/v1`, with the kit's security headers. They are
cached with 006's `serve()` (a version query decides when to rebuild the cached body).

## `GET /playground`

What the playground needs to score a draft with the site's reference data. It carries no list
entries and no personal data.

```json
{
  "local": false,
  "country": { "version": "VER20261130" },
  "lists": [
    { "name": "members", "version": "members@41" },
    { "name": "invited", "version": "invited@7" },
    { "name": "uk-ei-squares", "version": "uk-ei-squares@1" }
  ],
  "contests": [{ "id": "wae-2027", "title": "Worked All Europe 2027", "status": "open" }]
}
```

- `country` is `null` before any country file is applied.
- `contests` holds status `published`, `open`, `closed`, `judging` and `final` only, never
  `draft`.
- **Cost:** three queries (the latest country version, the current list versions, the public
  contests).
- **Cache version:** the latest country version id, the list versions, and the public contests'
  latest update.

## `GET /contests/:id/document`

The stored rules document of a contest that isn't a draft.

```json
{ "id": "wae-2027", "title": "Worked All Europe 2027", "status": "open", "rules": { "schema": "worked-all/contest@1" } }
```

- `404 NOT_FOUND` for an unknown id or a draft contest. The message is the same for both, so the
  response doesn't reveal that a draft exists.
- **Cost:** one query. **Cache version:** the rules hash.

## Existing routes the playground reads

| Route | Access | Use |
|---|---|---|
| `GET /refdata/country/:version` | public, immutable | the compiled country table |
| `GET /refdata/lists/:name/:revision` | signed in, private, immutable | synced lists |
| `GET /auth/me` | public | whether to fetch synced lists |

The playground makes no other request. In particular, it never sends a log, a contact, a supplied
value or a typed member (FR-017, SC-005).

## Local server (`npm run playground`)

It listens on `127.0.0.1` only. It answers only `Host: 127.0.0.1:<port>` or `localhost:<port>`,
and any other host gets `421`. Writes need a same-origin `Origin`, or get `403`.

| Route | Notes |
|---|---|
| `GET /api/v1/playground` | `{ "local": true, "synthetic": <bool>, "country": { "version": "<marker or SYNTHETIC>" }, "lists": [shipped lists], "contests": [] }` |
| `GET /api/v1/refdata/country/:version` | the table compiled at start-up from `.cache/cty.dat`, or the synthetic file |
| `GET /api/v1/playground/drafts` | `{ "drafts": [{ "name": "wae-2028.json", "title": "…", "modifiedAt": "…" }] }`: the `*.json` files directly under `data/private/contests/` |
| `GET /api/v1/playground/drafts/:name` | `text/plain` file contents; the name must match `^[a-z0-9-]{1,64}\.json$` |
| `PUT /api/v1/playground/drafts/:name` | `text/plain` body of at most 256 KB, written only after `isPrivatePath` (008); `{ "saved": "<name>" }` |
| anything else under `/api/` | `404` JSON envelope |
| other paths | files from `apps/web/dist`; `index.html` for routes |
