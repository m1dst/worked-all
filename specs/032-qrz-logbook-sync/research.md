# Research: QRZ Logbook Sync

QRZ's API pages (<https://www.qrz.com/docs/logbook/QRZLogbookAPI.html>,
<https://qrz.com/docs/logbook30/api>) refuse automated fetches (HTTP 403). The facts below come
from search summaries of those pages and from open-source clients that call the API. Items marked
**verify** are confirmed by hand with a real key before the client is finished (task in tasks.md).

## R1 — The QRZ Logbook API as the site will use it

- **Decision**: `POST https://logbook.qrz.com/api`, form-encoded `KEY`, `ACTION=FETCH`, `OPTION`.
  `OPTION` is a comma-separated list with no spaces, e.g. `MAX:125,AFTERLOGID:4012`,
  `MODSINCE:2026-12-12`, `BETWEEN:2026-01-01+2026-12-31`, `TYPE:LOGIDS`.
  - The reply is `name=value` pairs separated by `&`: `RESULT` (OK / FAIL / AUTH), `COUNT`,
    `ADIF`, `LOGIDS`, `REASON`.
  - `AFTERLOGID` is inclusive, so the next page uses the highest log id returned + 1.
  - A page shorter than `MAX` ends the paging.
- **verify**:
  - whether `ADIF` is HTML-entity-encoded (one client reports raw `<`; decode tolerantly: URL-decode
    the pair, then accept either form);
  - the exact `RESULT` / `REASON` when nothing matches (treat `COUNT=0`, or FAIL with a
    "no records" reason, as empty);
  - whether `MODSINCE` also returns records **inserted** since the date, and whether it combines
    with `AFTERLOGID` for paging. If both hold, a later pull is one paged sequence
    `MODSINCE:<day before last pull>,AFTERLOGID:<n>,MAX:<size>` that returns new and edited
    records together. A pull with nothing new is then one request (SC-003).
    - If not, a later pull is two sequences: new records by `AFTERLOGID` from the saved position,
      then edited records by `MODSINCE`. That costs two requests when nothing is new, and SC-003
      would be amended to "at most two requests" (raise in /speckit-analyze);
  - the `REASON` texts for a bad key and for no subscription.
- **Rationale**: matches the spec's background and several independent clients (qrz-mcp, QRZero,
  Longpath), which all page with `MAX` + `AFTERLOGID` inside `OPTION`.
- **Alternatives**: the "logbook30" API. It is not chosen until verified; the client keeps the URL in
  one constant.

## R2 — Why a relay

- **Decision**: device-only pulls go through `POST /api/v1/me/qrz/fetch`. The relay forwards one
  FETCH and returns the decoded reply fields as JSON.
- **Rationale**: QRZ's API is meant for logging programs. It sends no CORS headers (**verify** with
  one browser request; if it allows cross-origin requests, the relay can be dropped, as the spec's
  assumption says).
  - The relay also enforces the User-Agent (browsers can't set it) and keeps one rate limit per member.
  - The relay accepts only option strings built by the kit's grammar (`MAX` ≤ 250, `AFTERLOGID`,
    `MODSINCE`, `BETWEEN`, `TYPE:LOGIDS`), so it can't be used to write to a logbook.
- **Alternatives**: an open proxy was rejected because it could be used to INSERT or DELETE.

## R3 — ADIF parsing in the Worker and the page size

- **Decision**: reuse `parseAdif` + `recordToQsoInput({extended:true})` from `@sdarc/radio-kit/adif`.
  - The job asks for `MAX:125` (`RECORDS_PER_BATCH`), so a page is one import batch.
  - `npm run bench` gains a case "QRZ page 125": decode + parse + store, cold and warm.
  - If the cold case is over 8 ms, the page size drops to 100 (FR-006).
  - Measured 2026-12-13 (T020): cold 7 ms CPU median, 17 queries; warm 3 ms, 14 queries. The page
    stays at 125.
- **Rationale**: one parser everywhere keeps pulled contacts identical to uploaded ones (FR-008).
  The parser is pure TS on `TextDecoder`. A 125-record page is roughly 30–40 KB.
- **Alternatives**: parsing a whole logbook in one run was rejected (Principle I). A hand-written
  "lite" parser was rejected because it would drift from the upload parser.

## R4 — Keeping keys on the site

- **Decision**: `sealSecret(plain, secret, aad)` / `openSecret(sealed, secret, aad)` in radio-kit
  `./auth`.
  - AES-256-GCM via `crypto.subtle`.
  - The key is derived with HKDF-SHA256 from the Worker secret `QRZ_KEY_SECRET` (≥ 32 random bytes,
    base64) and info `"qrz-key"`.
  - A random 12-byte IV per seal. AAD = `qrz-link:<link id>`, so a sealed key can't be moved to
    another row.
  - Stored as `v1.<iv b64>.<ciphertext b64>` plus `seal_version`.
  - Rotation: `npm run admin -- qrz rotate-secret` reads `QRZ_KEY_SECRET_OLD` and the new
    `QRZ_KEY_SECRET` (both set as secrets during the change). It re-seals every site key in batches
    and then tells the owner to delete the old secret.
- **Rationale**: WebCrypto works the same in Workers and Node. HKDF lets a future second use of the
  secret take another `info` value.
- **Without the secret**: "Keep on the site" is not offered, and doctor shows advice, not a failure.
- **Alternatives**: the Node-only backup crypto (scrypt) was rejected because it is too slow for 10 ms
  and not available in the Worker.

## R5 — Spotting the same key twice

- **Decision**:
  `key_hash = sha256Hex("qrz-key-hash\0" + IP_HASH_SALT + "\0" + key.trim().toUpperCase())`.
  It is stored for both kinds of key and is UNIQUE.
  - To add a device key, the browser sends the key once (`POST /me/qrz/links`). The server hashes it
    and forgets it.
  - The relay recomputes the hash on each call and checks it matches the link, so a device link
    can't be used with another member's key.
- **Rationale**: the salt is already a required secret, and a plain hash of a key would be
  guessable offline only if keys were short (QRZ keys are 16 hex-ish characters with dashes, so
  salting matters).
- **Alternatives**: a separate pepper secret is one more thing to set up for no gain.

## R6 — The scheduled job

- **Decision**: a new job `qrz` in `SCHEDULE`, placed **after** `scoring`.
  - `due`: `QRZ_KEY_SECRET` set and some link with `storage='site'`, not paused, has
    `next_due_at ≤ now` or `check_due_at ≤ now`.
  - One run:
    1. picks up to 2 due links, oldest first, and fetches one page for each with `Promise.all`;
    2. processes the replies in order until `STEP_CPU_MS` (6 ms) is used;
    3. writes each link's new position after its page;
    4. drops replies it didn't process (FR-012c);
    5. returns `again: true` while links are still due.
  - Each link keeps its own cursor in its row (`pull_state`), so `job_state.cursor` is not needed.
  - After a link's pull completes, `next_due_at` moves to now + 24 h ± 30 min.
  - New links get `next_due_at` = now + random(0, 24 h), and `check_due_at` = now + random(0, 7 d).
- **Rationale**: the runner runs one heavy job per invocation. Scoring comes first, so re-scores
  from edits are not starved by pulls. 100 links need about 4 pulls per hour against 12 runs per
  hour, so they keep up (SC-004).
- **"Pull now"** (FR-015) sets `next_due_at = now` and runs the first page inside the request when
  it fits: one fetch, then one page processed under the same budget. The rest continues in the job.
  It is rate-limited to `LIMITS.qrzPullNow` (6 per hour per member).
- **Failures**:
  - AUTH, or FAIL with an invalid-key or no-subscription reason, sets `paused='refused'` and stops
    pulls (FR-014).
  - A network error, a 5xx or an unreadable reply increments `failures` and sets `next_due_at` to the
    next daily time; after 3 in a row it backs off to 48 h, then 7 days.
  - When `uploadsOpen` is false (quota), or no scheme is open for uploads, the job isn't due, and no
    link's position moves (FR-014, US2-5).
- **Alternatives**: one cron entry per key isn't possible on the Free plan. Fetching every due key
  each run was rejected because CPU, not fetching, limits the work, and replies can't be kept.

## R7 — Edits and deletions

- **Decision**: `qrz_records(link_id, logid) → (player_id, fingerprint)`.
  - **Edit** (a record fetched again by `MODSINCE` with a known logid):
    - if the new fingerprint equals the stored one and the contact is otherwise the same, nothing is
      written;
    - otherwise the new version goes through the scoring store like any record. Its fingerprint is
      stored on the logid, and the old fingerprint is **excluded** (`contact_exclusions`) unless
      another logid or a non-QRZ upload still sends it.
  - **Deletion** (a logid held but absent from the `TYPE:LOGIDS` list): exclude its contact and
    delete the `qrz_records` row.
  - After either, queue an `entrant` rescore request (cause `qrz`) for the member's entries in
    schemes open for uploads only.
  - Same-fingerprint edits with changed fields (e.g. a grid) go through the scoring store's upsert,
    which already updates the contact.
- **Rationale**: exclusions are how "replace" removes contacts today, they keep the scoring rebuild
  path unchanged, and a later re-upload clears them (`store.ts` already deletes the exclusion on
  upload). Deleting contacts outright happens only for account deletion.
- **Device keys**: the browser computes fingerprints with the kit's `qsoFingerprint` (the same as
  the preview) and, after the import finishes, posts the pairs `{logid, fingerprint}` and the removed
  logids to `POST /me/qrz/links/:id/records`. The server checks each fingerprint belongs to the
  member's contacts before linking it. The import protocol stays unchanged.
- **The deletion check** pages `TYPE:LOGIDS` (the ids come back as one comma list). It compares page by
  page against `qrz_records` for that link, using `json_each` so a statement stays under 100 bound
  parameters. Ids are compared within the `[min, max]` window of each page.
- **verify**: whether `TYPE:LOGIDS` honours `MAX` / `AFTERLOGID` for paging.
- **Alternatives**: storing every pulled record's fields to diff them was rejected because it would
  store raw logbook data (FR-008f).

## R8 — Station callsign and the key's callsign

- **Decision**: records go through `checkRecords` → `resolveStation` exactly as uploads do
  (FR-007).
  - A record with neither `STATION_CALLSIGN` nor `OPERATOR` is given the link's callsign before the
    check (spec edge case). Uploads default to the registered callsign instead, which is the
    documented difference.
  - Records under callsigns the member doesn't hold are counted as `STATION_MISMATCH` in the pull
    summary and dropped.
- **Alias revoked** (US3-5): `revokeAlias` also sets `paused='alias'`, `paused_at=now` on the
  member's link for that callsign. The prune job deletes site keys paused for an alias for more than
  30 days, along with their `qrz_records` rows. The account page offers "Move to" another callsign
  without a key.

## R9 — User-Agent

- **Decision**: `WorkedAll/<app version> (<club callsign>; +<site origin>)`, cut to 128 characters.
  The club callsign and origin come from settings and the request URL (installation data). It is
  built by the kit's `qrzUserAgent(app, version, contact)`.
- **verify**: QRZ's exact wording on the User-Agent rules.

## R10 — Accounting (FREE_TIER_BUDGET)

- Per stored contact pulled from QRZ: the usual upload writes, plus one `qrz_records` row.
- Per pull: one `imports` row and its batch rows, as for an upload, plus 1–2 `qrz_links` updates.
- A pull with nothing new: one fetch, one `qrz_links` update (`last_pull_at`), no import row
  (SC-003). A pull that fetched only dropped records writes no import either.
- For 100 stored keys at about 20 new contacts per week each: under 1,000 extra rows per day.
