# HTTP contract: Year on the Air

All under `/api/v1/`. Errors use the site's stable error shape. No endpoint does any scoring.

## `GET /wrapped/:year/:callsign`

Public; no sign-in. At most 2 statements: resolve the callsign (registered or approved alias, active
member) and read the member row with the edition.

| Case | Status | Body |
|---|---|---|
| Public member with a row in a showing edition | 200 | `{ status: 'ok', year, period: {from, to}, club: {name}, member: MemberYear, avatar: {version} \| null }` |
| Private member | 200 | `{ status: 'private', year, callsign }` |
| Approved alias of a member with a row | 200 | `{ status: 'redirect', callsign: '<registered>' }` |
| Anything else (unknown callsign, no row, `none`, suspended, deleted, edition not showing) | 200 | `{ status: 'none', year }` |

`:year` must be 4 digits and `:callsign` a valid callsign shape, otherwise 400 `VALIDATION_FAILED`.
`Cache-Control: no-cache` with an `ETag` (R15). `MemberYear` is in data-model.md.

## `GET /wrapped/:year`

The club card. 200 `{ status: 'ok', year, period, club: {name, logoUrl}, figures: ClubYear }`, or
`{ status: 'none', year }` when there is no showing edition or no club row. `Cache-Control: public,
max-age=300`.

## `GET /wrapped/:year/preview.png`

The edition's link-preview picture. 200 `image/png` with `Cache-Control: public, max-age=31536000,
immutable` when `?v=` matches `og_version`, otherwise `max-age=300`; 404 when there is none.

## `GET /home` (changed)

Adds `wrapped: { year: number } | null`: the newest showing edition. The home page shows the banner
when it is present: signed-in members are linked to their own story, others to the club's.

## `GET /me` (changed)

Adds `wrapped: { choice: 'public' | 'private' | 'none', years: number[] }`, the years with a row for
this member.

## `POST /me/wrapped`

Signed in; CSRF and origin checks. Body `{ choice: 'public' | 'private' | 'none' }`. 200
`{ choice }`. Writes `players.wrapped_choice` and an audit row `me.wrapped_choice`. 400
`VALIDATION_FAILED` for any other value.

## `GET /me/wrapped/:year`

Signed in. The member's own story for a showing edition whatever their choice, except `none`:
`{ status: 'ok', … }` as above, or `{ status: 'none', year }`. `Cache-Control: no-store`. The public
link answers "private" to everyone, so the story page uses this when the owner opens their own
private link (added during implementation, 2026-12-13: a private story should still be watchable by
its member).

## HTML for `/wrapped/*` (changed serving)

`run_worker_first` includes `/wrapped/*`. The Worker serves the SPA's `index.html` from `ASSETS` with
these added to `<head>` (values HTML-escaped):

| Tag | Member, public | Anything else |
|---|---|---|
| `<title>`, `og:title` | `M0ABC's <year> on the air` | `<club>'s <year> on the air` |
| `og:description` | `<club>'s Year on the Air: the contacts M0ABC made in the club's schemes` | `<club>'s Year on the Air` |
| `og:image` | `/api/v1/wrapped/<year>/preview.png?v=<og_version>` (absolute URL) | the same, when present |
| `og:url`, `og:type` (`website`), `twitter:card` (`summary_large_image`) | always | always |

One statement per request; nothing drawn per request (FR-015a). The page's CSP is unchanged.
