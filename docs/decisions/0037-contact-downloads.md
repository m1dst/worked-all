# ADR-0037: Contact downloads: written in the browser, paged by the Worker, switchable

**Status:** Accepted · **Date:** 2026-12-15 · **Spec:** 035 · **Research:** 035 R1–R10

## Context

Members asked to download their log as ADIF. The site does not keep uploaded files. It keeps each
contact as a row in `contacts`, so the file has to be rebuilt from those rows.

An upload may hold 100,000 contacts. Writing ADIF costs about 2.5 µs per contact (250 ms for 100,000
in workerd), but the Free plan allows 10 ms of CPU per request, so one request could write only
3–4 thousand. Every full download also reads one row per contact against the 5 million daily
reads.

The owner decided on 2026-12-15:

- the download covers the whole log, with no per-contest download;
- organisers must be able to switch it off if it is abused;
- the writer lives in radio-kit.

## Decision

- **The browser writes the file.** radio-kit `./adif` gains `adifField`, `adifHeader` and
  `qsoToAdif`, the parser's inverse. They are round-trip tested against `parseAdif`. The web app
  loads them only when a member downloads, so they stay out of the main bundle.
- **The Worker serves pages.**
  - `POST /me/contacts/download` starts a download. It writes a `contact_downloads` row (random id,
    `as_of`, 30-minute life) and an `entrant.contacts_download` audit entry.
  - `GET /me/contacts/download/:id` serves up to 1,000 contacts a page, as arrays. Pages are
    keyset-paged on `(qso_at, fingerprint)` over `contacts_player_time`. The table is
    `WITHOUT ROWID`, so the index already carries `fingerprint`. `fingerprint` breaks ties between
    contacts with the same time, and `created_at <= as_of` freezes the set.
  - Pages are served only for a live download of the signed-in member, so they can't be fetched
    without spending a start.
- **Progress goes by date, not a total.** The start returns the first and last contact times, two
  index lookups. A `COUNT(*)` would read every row a second time.
- **Limits:**
  - 3 starts per member per hour, using the site's usual fixed-window limiter. A start counts even
    if it is abandoned.
  - Each page adds the rows it returned to `usage_daily.download_rows`. Starts and pages stop at
    1,000,000 rows a day (20% of the allowance) until 00:00 UTC.
- **The switch:** the setting `downloads.contacts` (missing means on) is changed by
  `POST /organiser/downloads/contacts` with a reason, audited as `settings.contact_downloads`.
  Every start and page reads it, so switching off stops running downloads at their next page.
  `/me` and the organiser overview report it.
- **Custom values** are written as `APP_WORKEDALL_<CONTEST>_<FIELD>`. Uploads ignore `APP_` fields,
  and a merge keeps stored values when none are sent, so a re-upload of the file changes nothing.

## Consequences

- A 100,000-contact download is about 101 requests and about 100,000 rows read. Typical logs of a
  few thousand contacts take a handful of requests.
- The file holds only what the site stores. Signal reports, frequency, name, QTH and comments were
  never kept, so they aren't in it, and the account page says so.
- `contact_downloads` rows are pruned after 30 days.
- The writer ships in radio-kit v0.11.0 (v0.10.0 had already been tagged for War Machines' mode
  groups). Worked All pins v0.11.1, which also stops `modeGroupMembers` doing work at import (it
  had pushed the main bundle over budget).

## Alternatives considered

- **Writing ADIF in the Worker**: it fails over the CPU limit above about 3,000 contacts.
- **Offset paging**: it reads every skipped row again. Paging by time alone drops or repeats ties.
- **A signed token instead of a table**: the site has no general signing secret, and the table
  gives organisers their daily figures.
- **The writer in the web app**: quicker, but the owner chose radio-kit, beside the parser.
