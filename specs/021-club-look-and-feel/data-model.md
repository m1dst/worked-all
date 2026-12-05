# Data model: Club look and feel

No migration. The existing `settings` table (`key TEXT PRIMARY KEY, value_json TEXT NOT NULL,
updated_at INTEGER NOT NULL`) gains four optional keys. Each is set and cleared only by organiser
commands, and each change is written to the audit trail.

| Key | Value (JSON) | Rules | Cleared |
|---|---|---|---|
| `club.logo` | string: `data:<type>;base64,<…>` | type PNG, JPEG or WebP, sniffed from the bytes and matching the declared type; decoded size ≤ 60,000 bytes; no SVG (kit `branding`) | the row is deleted |
| `club.url` | string | http or https, ≤ 200 characters, no user or password, parseable URL (kit `branding`) | the row is deleted |
| `club.invite` | string | either an email address (≤ 200 characters, one `@`, no spaces) or a URL passing the club-URL check | the row is deleted |
| `site.sourceUrl` | string | passes the club-URL check | the row is deleted |

**Derived values** (worker `Settings`, never stored separately):

- `clubLogoVersion`: the `updated_at` of `club.logo`, or null. Reading settings leaves out the
  logo's value (`CASE WHEN key='club.logo' THEN NULL`), so `/config` never reads the blob.
- `clubLogoUrl` (in `/config`): `/api/v1/club/logo?v=<clubLogoVersion>`, or null.
- **The QRZ base callsign:** `baseCallsign(shown)` from radio-kit `ham`; nothing is stored.

**Validation on read:** a stored value that fails its rule is ignored, as if unset (spec FR-021).
For the logo, the route returns 404 and logs a warning without the value.

**Audit actions** (existing `audit` table, the organiser's name from `--as`):

- `settings.club-url`, `settings.club-url-clear`;
- `settings.logo`, with detail `{ type, bytes }`, and `settings.logo-clear`;
- `settings.invite`, `settings.invite-clear`;
- `settings.source-url`, `settings.source-url-clear`.

**Version** (`GET /api/v1/version`):
- `{ version, build, builtAt }`;
- `builtAt` is an ISO time parsed from `BUILD_ID` (`<sha>-<YYYYMMDDHHmm>`), or null.
