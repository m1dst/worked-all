# Research: Download my log as ADIF

Decisions for spec 035. Measured or read from the code on 2026-12-15.

## R1. Where the ADIF writer lives: radio-kit

**Decision**: the owner decided (2026-12-15) that it goes in radio-kit `./adif`, next to `parseAdif`. It
ships in the kit's next tag, and Worked All moves its pin to that tag.

- Kit `main` already carries an untagged **0.10.0** (CHANGELOG dated 2026-12-14: `modeGroupMembers`
  for War Machines' mode groups). The writer joins 0.10.0. If 0.10.0 is tagged for War Machines
  first, the writer becomes 0.11.0.
- Tagging needs the owner's approval at the time (as for every kit tag). The kit has no CI, so its
  tests run locally before the tag.
- Worked All implements against a local link to the kit while the kit change is in review. The
  `package.json` pin (`github:m1dst/radio-kit#v0.9.0` → the new tag) changes only after the tag
  exists. `npm run check:kit-pin` guards this.

**Rationale**: the writer is the parser's inverse and radio-generic. In the kit it is tested by reading
its own output back with `parseAdif` (round trip), and War Machines can use it later.

**Alternatives considered**: in the web app. Quicker and needs no tag, but the round-trip tests would
sit away from the parser. The owner rejected it.

## R2. Kit API shape

**Decision**: three pure functions in `src/adif/write.ts`, exported from `./adif`:

- `adifField(name, value)`: one `<NAME:LEN>value ` field. LEN is the UTF-8 byte length. An ASCII
  fast path skips `TextEncoder` when every char code is < 0x80. Returns `''` for null, undefined
  or an empty value. Throws `RangeError` for a name ADIF does not allow (empty, or containing `,` `:`
  `<` `>` `{` `}` or whitespace).
- `adifHeader({ programId, programVersion?, createdAt? })`: a header text line, then `ADIF_VER`
  3.1.4, `CREATED_TIMESTAMP` (`YYYYMMDD HHMMSS`), `PROGRAMID`, `PROGRAMVERSION` and `<EOH>`.
- `qsoToAdif(qso: AdifQso)`: one record ending `<EOR>\n`. `AdifQso` mirrors the stored contact: a
  date/time as a UTC epoch second, the core fields, the extended fields with the same keys as
  `QsoInput`'s extended set, and `app?: Record<string, string>` for `APP_` fields. Field order is
  fixed, so repeated downloads give the same file.

There is no streaming or Blob code in the kit. The caller joins strings, so the kit stays free of the
DOM.

**Rationale**: per-record output lets the browser turn each page into text as it arrives, so there is
no 16 MB rework at the end. Taking an epoch second matches `contacts.qso_at` and the kit's time
helpers.

**Alternatives considered**:

- `writeAdif(records[])` returning one string: it forces holding every record first.
- An inverse of `recordToQsoInput` (QsoInput → record): QsoInput carries date and time as separate
  ADIF strings, which the stored contacts no longer have.

## R3. Writer cost

**Decision**: the browser writes the file. The Worker never does.

**Measured** (Node, prototype writer): about 2–2.5 µs per contact.

| Contacts | Time | Size |
|---|---|---|
| 1,000 | 4.5 ms | 165 KB |
| 5,000 | 13 ms | 0.8 MB |
| 20,000 | 45 ms | 3.3 MB |
| 100,000 | 210–270 ms | 16.8 MB |

One Worker request (10 ms) would manage only 3–4k contacts. In the browser, 100k contacts take
under 0.3 s on top of the fetches. The kit bench (`npm run bench`) gains a `qsoToAdif` case to keep
this honest.

## R4. Paging the contacts

**Decision**: `GET /api/v1/me/contacts/download/:id?after=<cursor>` returns up to **1,000** rows,
using a keyset on `(qso_at, fingerprint)`:

`WHERE player_id = ?1 AND created_at <= ?asOf AND (qso_at, fingerprint) > (?2, ?3) ORDER BY qso_at, fingerprint LIMIT 1001`

- The 1,001st row only tells the server there is another page. It is not sent.
- `contacts` is `WITHOUT ROWID` with primary key `(player_id, fingerprint)`, so the index
  `contacts_player_time (player_id, qso_at)` already carries `fingerprint`. The order needs no sort,
  and no new index is needed.
- `fingerprint` breaks ties between contacts with the same time (FR-009).
- `created_at <= asOf` freezes the set at the start: contacts added mid-download are left out, and
  re-sent contacts keep their `created_at`, so nothing repeats.
- Rows come back as arrays with D1 `.raw()`, and the column list is sent once. This saves CPU and
  bytes against objects.
- Page size 1,000 matches `contest preview --stored`. Measured (T021): 1 ms CPU median, 2 ms max,
  and D1 reads 1,001 rows for a page, so it stays at 1,000.

**Alternatives considered**:

- OFFSET paging: it reads every skipped row (O(n²) rows read).
- Paging by `qso_at` alone: it drops or repeats ties.

## R5. Progress without a count

**Decision**: progress is shown as contacts received so far plus the date reached, as a fraction
of the log's time span: "12,000 contacts so far · up to March 2024". The start response gives the
first and last `qso_at`. Each is one index lookup (SQLite's MIN/MAX optimisation), so 2 rows are
read.

**Rationale**: an exact total needs `COUNT(*)`, which D1 bills as one row read per contact. That
doubles the cost of every download. No table keeps a per-member contact count (`member_activity`
counts uploads, not contacts).

**Spec impact**: FR-010 is amended to match ("contacts so far and how far through the log by date").

## R6. Starting a download, the per-entrant limit and the switch

**Decision**:

- `POST /api/v1/me/contacts/download` starts a download. In order, it:
  - checks the same origin and that the entrant is signed in;
  - checks the switch;
  - checks the daily download-rows guard (R7);
  - consumes `LIMITS.contactDownload` (`{ name: 'contact-download', max: 3, windowSeconds: 3600 }`,
    radio-kit's fixed-window `consumeLimit`);
  - inserts a `contact_downloads` row (random id, `as_of = now`, expires in 30 minutes);
  - writes an audit row `entrant.contacts_download`.
- Each page needs a live download id belonging to the signed-in entrant. Pages therefore can't be
  fetched without spending a start, and the limit can't be dodged.
- Each page re-reads the switch in the same batch as its query. Switched off means the download stops
  at its next page (FR-014).
- Suspended entrants may download: their data is still theirs (004 lets them export).

**Spec impact**:

- FR-016 says "rolling hour". The site's limiter is fixed-window, like every other limit here, so at
  a window edge 6 starts are possible within 60 minutes. The daily guard (R7) is what protects the
  allowance. FR-016 is amended to "in any one hour window".
- The edge case "closing the page counts as no download" is dropped: the start is what counts, or the
  limit could be dodged by abandoning downloads.

**Alternatives considered**: a stateless HMAC token instead of a table. There is no general signing
secret (only `IP_HASH_SALT`), and the table gives organisers their figures for free.

## R7. Daily read guard

**Decision**: add `usage_daily.download_rows`. Each page adds its `meta.rows_read` in the same batch.
Starts and pages are refused once today's total reaches `DOWNLOAD_ROWS_PER_DAY = 1,000,000` (20% of
5 M), with "try again after 00:00 UTC".

- A download already running may finish its current page, then stops.
- Requests already in flight can take the total slightly over the guard. The overrun is bounded by
  one page per running download.

**Rationale**: the site keeps no ledger of all reads (only `rows_written`), so a guard on total reads
isn't possible without instrumenting everything. Capping what this feature can spend is enough. 1 M
is 10 full downloads of the largest possible log, or hundreds of typical ones. The live site's
largest log today is a few thousand contacts.

**Spec impact**: SC-007 is restated. Downloads together use at most about 1 M reads a day (20%), and
one entrant at most 3 starts an hour.

## R8. The switch

**Decision**:

- Setting key `downloads.contacts`, JSON `true`/`false`. Missing or unreadable means on (FR-015), so
  no data migration is needed.
- `POST /api/v1/organiser/downloads/contacts` with `{ enabled, reason }` goes through
  `organiserWrite`. It writes the setting and the audit row `settings.contact_downloads` in one batch,
  following `setQuietDaysStmts`.
- `GET /api/v1/me` gains `contactDownloads: 'on' | 'off'`, so the account page knows before the
  member clicks. Reading it adds one statement to `/me`'s existing batch.

## R9. Custom values in the file

**Decision**: each contest's custom values are written as `APP_WORKEDALL_<CONTEST-ID>_<FIELD-ID>`,
upper-cased, with anything but letters, digits and `_` turned into `_`, for example
`APP_WORKEDALL_SCRABBLE_2026_BONUS`. (Implementation found that `parseAdif`, like most loggers,
reads only `[A-Z0-9_]` names, so `SCRABBLE-2026` would not read back; the kit writer now refuses
other names.)

**Round trip (FR-006)**: uploads ignore `APP_` fields, and a merge keeps stored custom values when an
upload sends none (`custom_json = CASE WHEN excluded.custom_json = '{}' THEN contacts.custom_json …`).
The other details use `COALESCE(contacts.x, excluded.x)`. A re-upload therefore changes no stored
detail and matches every fingerprint: station base, worked call, time to the second, band and mode
are all written. To be tested end to end in T-roundtrip.

## R10. Keeping it out of the main bundle

**Decision**: `apps/web/src/download/` holds the download runner, which fetches pages, calls the kit
writer and builds a `Blob`. The Account page loads it with `await import('../download/run.js')` on
click. The kit's `./adif` entry already exports `parseAdif`, but tree-shaking keeps only `qsoToAdif`,
`adifHeader` and `adifField` in that chunk. `npm run build` checks the 150 KB main bundle (memory: CI
validate fails on it). Run it before pushing.

The file is saved with `URL.createObjectURL(new Blob(parts, { type: 'text/plain' }))` and a temporary
`<a download>`, with no inline script or style (CSP). Nothing is saved unless every page arrived
(FR-011).
