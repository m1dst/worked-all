# ADR-0034: Weekly newsletter: one list address, a stored issue, a guarded send

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 031 · **Research:** 031 R1–R12

## Context

The club wants a fun round-up of the week's Worked All activity in its members' inboxes every
Monday. Members already share a mailing list (Groups.io). The site holds no email address for
entrants and shouldn't start to.

These constraints shape the choice:

- the Free plan: 10 ms of CPU per request, one Worker and D1, and fewer than 10,000 rows read per
  issue for a club of 300 members (SC-003);
- Cloudflare's email sending, which on the Free plan delivers only to addresses verified in the
  account;
- mail clients: table layouts, inline styles, no SVG, PNG or JPEG pictures only, and Gmail clipping
  HTML beyond about 102 KB;
- organisers must see the issue before it goes, hold it, and be sure it is never sent twice.

## Decision

- **One configured address, no member addresses** (FR-002). The newsletter goes to the setting
  `newsletter.to`, the list's posting address. Its audit rows record that it was set, never the
  address. Verifying it with Cloudflare is a one-off step in the setup guide (R12).
- **A stored issue per ISO week** (R3). Migration 0021 adds `newsletter_issues`: its state
  (`preparing`, `prepared`, `held`, `sent`, `failed`, `skipped`), the gathered figures as JSON, the
  rendered subject, HTML and text, and who last acted on it. Changing the note re-renders from the
  stored figures without gathering again.
- **A guarded send** (R3, FR-010). Sending claims the row with one `UPDATE … SET sent_at = ? WHERE
  sent_at IS NULL AND state IN (…)`. Only one caller wins, so two organisers pressing Send now, or
  the job and an organiser together, send the issue once. A failed send is tried once more at the
  next run; then the issue is `failed`, with an organiser notice and an item in the daily digest.
- **The job's timetable** (R4). The `newsletter` job gathers the figures on Sunday at 20:00 UTC, a
  few sections a run, so organisers can preview the issue. On Monday at 07:00 UTC it gathers them
  again, so Sunday evening's uploads count, and sends. It never starts a week's issue more than a
  day after its send time.
- **Content from what the site already keeps** (R5, R6). Each section reads the site's own summaries
  (activity weeks, rank snapshots, activity lines, results, Year on the Air), never `contacts`, and
  only what the public pages already show.
- **Catch of the week by point lookups** (R7). Migration 0021 adds a nullable `activity.key`, the
  credit's key, written with each activity line. The rarest of at most 10 of the week's lines is
  found with lookups on the `credits` primary key, not a scan.
- **Email blocks in radio-kit** (R8). The shell, header band, stat tiles, cards, progress bars and
  buttons, and a check that rejects what mail clients drop, are generic. They live in radio-kit's
  `./email` export, so another club's site can use them.
- **The site's address from the organiser's request** (R9). There is no site-URL setting. Setting
  the address or sending a test stores the request's origin, and the email's links and pictures use
  it. The club logo is served with `Cross-Origin-Resource-Policy: cross-origin`, so webmail can show
  it.
- **The preview as its own document** (R10). The issue's HTML is served by the API with its own
  CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'`) and
  shown in a sandboxed frame. The site's own pages keep `style-src 'self'`; its `frame-src` now
  includes `'self'` for this frame.

## Consequences

- Organisers set one address and can forget it. Members join or leave the newsletter by joining or
  leaving the list, which the list manages.
- The newsletter adds one row a week, plus a few writes for the note and settings. Issues older than
  12 weeks are pruned.
- Activity lines written before 0021 have no key and are never Catch of the week.
- Rollback: deploy the earlier Worker. The new table and column stay and are ignored. Or restore
  the backup taken before the deploy.

## Alternatives considered

- **Emailing members one by one**: needs their addresses (new personal data) and a verified address
  each on the Free plan.
- **Sending straight from the job without storing the issue**: no preview, no hold, and no guard
  against a double send.
- **A scan of `credits` for Catch of the week**: 80,000 rows for one scheme, against SC-003.
- **The preview inside the page**: would need `style-src 'unsafe-inline'` on the site itself.
