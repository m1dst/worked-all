# ADR-0031: Organiser activity: summaries kept as uploads finish, read in one small batch per page

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 030 · **Research:** 030 R1–R14

## Context

Organisers want to see how the season is going:

- who is active, who has gone quiet, and who entered but never uploaded;
- which schemes get the most uploads;
- whether today's Free plan allowance will hold;
- who is close to finishing a set.

This lets them encourage members in person, on the club net or in group chats. The site holds no
email address for entrants, so it never messages them.

These constraints shape the choice:

- the Free plan: 10 ms of CPU per request, and a target of fewer than 5,000 rows read per page for
  a club of 300 members (spec SC-003);
- no new personal data, and members shown by callsign only;
- no scoring in a request (Principle IV);
- every change audited.

`imports` grows by one row per upload, and `contacts` by thousands, so neither can be grouped on
every page view.

## Decision

- **Summaries kept as uploads finish** (R1–R4). Migration 0018 adds three tables:
  - `activity_weeks`: one row per scheme per ISO week, plus a `'*'` row that counts each upload
    once;
  - `member_activity`: one row per member;
  - `import_scheme_counts`: staging rows while an upload is received.

  Each batch upserts its per-scheme accepted count into staging. When the upload completes, one
  batch folds it into the summaries and deletes the staging rows. Removed contacts come from
  `contact_exclusions.import_id`. Hand entries count as hand-entered contacts. Organiser re-runs are
  left out: they load a finished season, not members' uploads (spec 025 FR-016). Nothing is
  counted before an upload finishes.
- **"Members whose score went up"** is counted in `finishContest`'s first-finish branch (R10a).
  Rank snapshots keep only 8 weeks, too few for a season.
- **Statuses** come from `entries`, `member_activity` and the open `members` list periods:
  Active, Gone quiet, Entered never uploaded, Not registered. "Gone quiet" uses
  `activity.quietDays` (default 30), changed with a reason and audited, in the site or with
  `npm run admin -- settings quiet-days` (R5, R6).
- **The Free plan card** reads the `usage_daily` ledger that `uploadsOpen` already uses (R9).
- **Nearly there** covers members within 2 of a complete-the-set bonus or a full bingo card. It
  reads stored scores and only those members' credits (R10). The engine's awards are places, not
  levels, so the draft's "next award level" is left out until the engine stores something to
  measure.
- **Pages** (R11):
  - four organiser GETs, each one D1 batch behind `requireOrganiser` (404 for anyone else), with
    `no-store`;
  - the CSV download is a POST that writes its audit row, with a guard against formulas in cells;
  - the setting change is a guarded POST.
- **Charts** are SVG drawn by the page, each with a table version, in a lazy organiser chunk (R12).
- **History** is rebuilt once by `npm run admin -- activity backfill` in local Node, under the
  write guard (R13).

## Consequences

- Each upload writes one more small row per scheme per batch, plus a fold batch of about 4
  statements. These are counted in the daily write ledger.
- Backfilled weeks count the contacts each past upload stored first, so re-sent contacts aren't
  counted. From the deploy onwards, the counts are exact.
- An upload abandoned while receiving leaves staging rows, which the prune job deletes after
  2 days.
- Running the backfill on the live site is a live write, so it needs the owner's approval.

## Alternatives considered

- **Grouping `imports` on each view:** the rows read grow with every upload of the season.
- **A nightly job recomputing everything:** a day stale, and it still reads all of `imports`.
- **Counting at `finishContest`:** the browser may skip it, and it doesn't know the accepted
  count.
- **A column on `imports`:** that table is shaped by radio-kit's import protocol.
- **A GET for the CSV:** a GET with a side effect (the audit row) would bypass the same-origin
  check.
