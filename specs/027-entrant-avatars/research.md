# Research: Entrant Avatars

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-12

Each decision below gives what was chosen, why, and what else was considered. The facts about the
existing code were read on 2026-12-12 from `main` at 377b2cc.

## R1. Where the pictures are stored

- **Decision**: in D1, in a new `avatars` table, as BLOB columns (migration `0015_avatars.sql`).
- **Rationale**: the constitution allows exactly one Worker and one D1 database (Principle I); R2 or
  KV can't be required. The club logo (021) already lives in D1 (as a data URI in `settings`). A
  saved photo is two small renditions (R2) of at most 48,000 + 8,000 bytes, well under D1's 2 MB
  row limit. 500 entrants with a photo and one waiting each is at most 56 MB of the 500 MB
  database, and in practice a quarter of that (R2 sizes are limits, not typical sizes).
- **Alternatives**: a data URI in a TEXT column like the logo (a third larger, and every read
  decodes base64); R2 (not allowed); storing the photo only in the browser (not shared).

## R2. What is stored: two renditions, made in the browser

- **Decision**: the browser makes two square renditions from the framed picture: **large**
  256 × 256 (at most 48,000 bytes) for the entrant page, account page and organiser review, and
  **small** 64 × 64 (at most 8,000 bytes) for the header and table rows. Both are sent together
  and stored together. Encoding: WebP at quality 0.85, falling back to JPEG at 0.85 when the
  browser can't encode WebP (`canvas.toBlob` returns a different type); the quality steps down to
  0.5 until each fits its limit.
- **Rationale**: heavy work runs in the browser (Principle I); decoding and resizing in a Worker
  doesn't fit 10 ms of CPU and would need an image library. Two renditions keep a leaderboard of
  200 photos to about 200 × 3 KB rather than 200 × 30 KB. Typical sizes measured on photos at
  these settings are about 12–25 KB (large) and 2–4 KB (small).
- **Alternatives**: one 256 rendition scaled down by the browser (ten times the bytes on a
  leaderboard); thumbnails inlined in the leaderboard JSON (makes every leaderboard response
  hundreds of KB and its cache entry oversize, `MAX_CACHED_BYTES`); server-side resizing (CPU).

## R3. Checking what arrives (the server never trusts the browser)

- **Decision**: a new pure module in radio-kit, `@sdarc/radio-kit/image`, with
  `inspectRaster(bytes)`. It walks the whole container structure of a PNG, JPEG or WebP file and
  returns `{ ok: true, type, width, height }` or `{ ok: false, reason }`. It refuses:
  - anything whose bytes aren't PNG, JPEG or WebP (SVG and HTML get their own reason, as the logo
    check does);
  - **PNG**: any chunk outside `IHDR PLTE tRNS IDAT IEND sRGB gAMA cHRM pHYs`, so text (`tEXt`,
    `zTXt`, `iTXt`), `eXIf`, `tIME` and animation (`acTL`, `fcTL`, `fdAT`) are refused; bad chunk
    lengths; anything after `IEND`;
  - **JPEG**: any marker segment outside `SOI APP0(JFIF) DQT SOF0 SOF1 SOF2 DHT DRI SOS RSTn EOI`, so
    `APP1` (EXIF, XMP), `APP2`–`APP15`, `COM` are refused; truncated segments; anything after `EOI`;
  - **WebP**: a RIFF size that doesn't match the file; any chunk except a single `VP8 ` or `VP8L`
    (the simple format); the extended format (`VP8X`, which can carry `EXIF`, `XMP `, `ANIM`, `ICCP`)
    is refused.

  The avatar endpoint then requires the exact dimensions of each rendition (256 and 64) and its byte
  limit. The same check runs again when a stored picture is served (spec FR-013).
- **Rationale**: a walk over the container is a few microseconds for 56 KB, fits the CPU limit, and
  gives a positive guarantee that nothing but pixels is stored: no hidden details (FR-012), no
  second payload, no animation. A canvas re-encode in the browser already drops all of these; the
  check makes sure a hand-made request can't add them back. The logo's `sniffImageType` only looks
  at the first bytes. Generic image checking is platform code, so it goes in radio-kit (Principle
  VI) and is released as v0.5.0; the logo check can adopt it later.
- **Alternatives**: magic bytes only (lets EXIF and trailing payloads through); decoding the pixels
  in the Worker (CPU, dependency); accepting `VP8X` and parsing its flags (no browser canvas
  produces it, so refusing is simpler and safer).

## R4. The editor, with no new dependency

- **Decision**: a React component, `AvatarEditor`, on a `<canvas>`:
  - load with `createImageBitmap(file, { imageOrientation: 'from-image' })`, so phone photos open
    the right way up (FR-006);
  - one square viewport; drag with pointer events (mouse, pen, touch), zoom with a range input
    (1× to 4× over "cover"), the mouse wheel and `+`/`-`, move with the arrow keys, turn with
    buttons (and `R`), and reset;
  - the image is always clamped to cover the square, so no empty corners (spec US3 scenario 4);
  - previews are the same drawing at 256 and 64 pixels in the round frame, drawn into two more
    canvases, so "what you see is what is saved" by construction (FR-005);
  - files over 25 MB, or that `createImageBitmap` can't decode (including HEIC on browsers that
    don't support it), get a plain message (spec US2 scenario 5).
- **Rationale**: canvas, `createImageBitmap` and `toBlob` are in every supported browser; the
  feature needs no library (Engineering Constraints: minimal dependencies). Drawing to a canvas
  keeps only pixels, which is how hidden details are removed (FR-012). Using canvases for the
  previews means no `blob:` URL, so the page's CSP (`img-src 'self' data:`) is unchanged.
- **Alternatives**: a cropping library (a dependency for ~200 lines); `<img src=blob:>` previews
  (would widen the CSP).

## R5. How the photo is sent

- **Decision**: `PUT /api/v1/me/avatar` with a JSON body
  `{ "large": "data:image/webp;base64,…", "small": "data:…" }`, at most 80,000 bytes, read with
  radio-kit `readJson` and that limit (not the site-wide 16 KB `MAX_BODY_BYTES`).
- **Rationale**: every other write is JSON with `assertSameOrigin`, a session and a bounded body.
  Base64 adds a third, which the limit allows for (56,000 × 4/3 + framing < 80,000). A data URI
  carries the declared type, which must agree with the bytes (as `parseLogoDataUri` does).
- **Alternatives**: `multipart/form-data` (a second body parser to secure); raw bytes in two
  requests (two writes that must agree).

## R6. Serving pictures

- **Decision**: `GET /api/v1/avatars/:callsign?v=<version>&size=large|small` serves an **approved**
  photo only, of an **active** player, found by main callsign. With the current `v` it is cached a
  year (`public, max-age=31536000, immutable`), otherwise five minutes, as the logo is. Headers:
  radio-kit `API_SECURITY_HEADERS` (`Content-Security-Policy: default-src 'none'`,
  `X-Content-Type-Options: nosniff`, among others), the checked `Content-Type`, `Content-Length`,
  `Content-Disposition: inline; filename="avatar.webp"` (the extension from the type, never the
  uploaded name, FR-015) and `Cross-Origin-Resource-Policy: same-origin`. 404 when none, or when
  the stored bytes no longer pass R3. Waiting photos are served only by
  `GET /api/v1/me/avatar/waiting` (the entrant) and `GET /api/v1/organiser/avatars/:id/image` (an
  organiser), both `Cache-Control: no-store, private`.
- **Rationale**: the version in the address lets browsers keep an unchanged avatar (FR-023) while a
  change shows at the next page load. The callsign is already public, and putting only the
  site's own version number and an encoded callsign in the address meets FR-015.
- **Alternatives**: by player id (exposes internal ids); one address per waiting photo shared with
  the public path (a waiting photo could be guessed and kept by a cache).

## R7. Getting the version to every page without extra requests

- **Decision**: the views that list or show entrants carry `avatar: <version> | null` per entrant,
  from a `LEFT JOIN avatars ON state = 'approved'`: board rows (`boardView`), the entrant page
  (`entrantView`), the results rows (`resultsView`), and `/me` (own avatar and waiting state). The
  version is the approved row's id (monotonic, never reused). Approving, removing and deleting a
  photo run `bumpPlayerContestsStmt` (existing) in the same batch, so the cached public JSON of
  every contest the entrant is in is rebuilt (006 R2).
- **Rationale**: one join, no request per row (FR-025). The existing cache-busting already
  handles "who is visible" changes the same way.
- **Alternatives**: a site-wide avatar version in every cache key (rebuilds every contest's pages
  for one entrant's change); the client asking per callsign (a request per row).

## R8. Approval flow and concurrency

- **Decision**: one waiting row per player (`UNIQUE (player_id, state)`); saving again replaces it
  in one batch (`DELETE` the old waiting row, `INSERT` the new). Decisions name the waiting row's
  id: approve is one batch that deletes the player's approved row, turns the waiting row into the
  approved one (new id, so a new version) and writes the audit row, guarded by
  `WHERE id = ?1 AND state = 'waiting'`; zero changes means "already decided, withdrawn or
  replaced" (FR-016e) and nothing else in the batch takes effect (each later statement is guarded
  on the same condition, the pattern `applyAmendment` uses).
- **Rationale**: deciding on an id rather than a callsign means an organiser can't approve a photo
  that was replaced after they looked at it (spec US5 scenario 7).
- **Alternatives**: a status column with history kept (the spec says deleted, not hidden, FR-017).

## R9. Limits

- **Decision**: a new limit `LIMITS.avatar = { name: 'avatar', max: 10, windowSeconds: 86400 }`,
  consumed per player on every save (`consumeLimit`, the radio-kit rate limiter used by
  `entrantWrite`); withdrawing and removing aren't limited. The message says "You can change your
  photo 10 times a day; try again tomorrow." Organiser decisions go through `organiserWrite`
  (existing limit).
- **Rationale**: ten a day is generous for a person and caps one account at 560 KB of writes a
  day. Rows written per save: 2–3 plus the audit row.
- **Alternatives**: a per-hour limit (a person framing and re-saving several times in a few minutes
  would hit it).

## R10. The callsign badge

- **Decision**: drawn by the web app as a `<span>` with the three characters, in a circle, coloured
  by one of eight badge classes (`avatar--c0` … `avatar--c7`) chosen by FNV-1a over the base
  callsign modulo 8. Eight background/text token pairs are added to `theme.css` for each theme and
  tested in `contrast.test.ts` (text on badge ≥ 4.5:1). The characters come from radio-kit
  `baseCallsign` (the same function `QrzLink` uses), last three, upper-case. Beside a visible
  callsign it is `aria-hidden`.
- **Rationale**: no stored file and no request (FR-003); classes, not inline styles, because the
  CSP has `style-src 'self'`; tokens, not literal colours (Principle IX).
- **Alternatives**: generating badge images on the server (a request per badge); `hsl()` from the
  hash (can't be checked for contrast ahead of time).

## R11. Organisers: in the site and on the command line

- **Decision**:
  - **Site**: an "Avatars waiting" section on the organiser page (next to alias requests), each
    with the large rendition, the callsign and time, and Approve / Reject (with a reason). A
    "Remove a photo" form takes a callsign and a reason. The status report gains
    `avatarsWaiting`, so the header badge and attention list count them (024's `siteAttention`).
  - **Command line**: `npm run admin -- avatars pending | approve <id> | reject <id> | remove
    <callsign>`, each with `--reason`, for parity with `aliases` (024: the site and the command line
    run the same services).
- **Rationale**: organisers already approve aliases this way; reusing `organiserWrite`,
  `requireOrganiser` and the attention list keeps the checks in one place.
- **Alternatives**: site only (an organiser without the site open can't act; attention items point
  at a command).

## R12. Account states and other features

- **Decision**:
  - **Deletion**: `deleteAccount` gains `DELETE FROM avatars` and `DELETE FROM avatar_notices` for
    the player, and already bumps the player's contests.
  - **Suspension**: `/avatars/:callsign` serves only `players.status = 'active'`, and the views'
    join adds the same condition; suspending bumps the player's contests (check, and add if
    missing).
  - **Recovery**: no change; the photo stays with the player.
  - **Imported, unclaimed accounts** (025): they have no credential, so nobody can sign in to
    upload; they show their badge.
  - **Export** (`/me/export`): gains the approved and waiting photos as data URIs with their dates,
    since they are the entrant's data.
  - **Certificates**: unchanged (FR-024).
- **Rationale**: FR-019 and the existing privacy duties (Principle VII).

## R13. Audit

- **Decision**: new audit actions `avatar.submit`, `avatar.withdraw`, `avatar.remove` (by the entrant
  or an organiser; the actor says which), `avatar.approve` and `avatar.reject`, with detail
  `{ id, type, bytes: { large, small }, sha256 }` and never the picture (FR-018).
- **Rationale**: the hash lets an organiser later confirm which picture was decided on without
  keeping it.

## R14. Budget check

- **Decision**: per photo shown in a list, one Worker request and one D1 row read, only for a
  browser that doesn't already hold that version; images use `loading="lazy"` and explicit sizes.
  A first visit to a 200-entrant leaderboard where every entrant has a photo costs at most 200
  requests and about 600 KB; later visits cost none until a photo changes.
- **Rationale**: the daily allowance is 100,000 requests; a club site has tens of visitors a day.
  `docs/FREE_TIER_BUDGET.md` gains an "Avatars" line with these figures.
- **Alternatives**: the Workers Cache API in front of `/avatars` (possible later; not needed at a
  club's scale, and it would complicate removal, which must take effect at once).
