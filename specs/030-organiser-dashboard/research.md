# Research: Organiser Activity Dashboard

**Feature**: 030-organiser-dashboard | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

Facts checked in the code on 2026-12-13 are cited as `file:line` or by table.

## R1. Where every figure comes from

**Decision**: the dashboard reads only small tables: three new summary tables (R2–R4) plus
`players`, `player_aliases`, `entries`, `contests`, `list_periods`, `usage_daily`, `settings` and,
for "Nearly there", `scores` and a few members' `credits` (R10). No request reads `contacts` or
scans `imports`.

**Rationale**: FR-008, FR-009 and SC-003: fewer than 5,000 rows read per page for 300 members.
`imports` grows by one row per upload: a busy season of 300 members × 50 uploads is 15,000 rows,
too many to group on every view. `idx_imports_player (player_id, created_at)` is still useful
for single-member lookups (R3).

**Alternatives**: group `imports` on each view (too many rows read as the season goes on); a
scheduled job that recomputes everything nightly (stale by up to a day, and it would still read all
of `imports` every night).

## R2. Weekly activity per scheme

**Decision**: a new table `activity_weeks`, with one row per scheme per ISO week. It holds:

- `uploads`: finished uploads that touched the scheme;
- `uploaders`: distinct members;
- `accepted`: contacts accepted for the scheme;
- `removed`: contacts a replace removed from it;
- `hand`: contacts entered by hand.

The week uses `rank_snapshots`' format, `YYYY-Www` (8 characters; 0004:31). The row is updated
when an upload finishes (R3).

**Rationale**: the spec's "Weekly activity" entity, FR-008. A season of 52 weeks × 10 schemes is
520 rows, read in one statement.

**Edge cases from the spec**:

- An upload counts in every scheme it touched, and once in the overall count. The overall count is
  its own row per week, with `contest_id = '*'`, updated in the same fold (R3), not by summing
  schemes.
- An upload still receiving isn't counted, because folding happens only on completion.
- A scheme opened this week has rows only from its first week.
- Removed contacts are their own column, never negative accepted ones.

## R3. Counting an upload once, when it finishes

**Decision**: while an upload is received, the scoring store's `applyStatements` already loops
over each open scheme the batch touches (`apps/worker/src/scoring/store.ts:190–212`). Each pass
adds one more statement, an upsert into a new staging table
`import_scheme_counts (import_id, contest_id, accepted)`. When the upload completes
(`handleImportBatch` returns `completedNow`, kit `imports/protocol.ts:251`), the route runs one
batch that:

1. counts the removed contacts per replaced scheme. `contact_exclusions.import_id` records which
   upload excluded them (0003:84 and 0005:35), so this is
   `COUNT(*) WHERE import_id = ?1 GROUP BY contest_id`;
2. upserts `activity_weeks` for each scheme in the staging rows. `uploaders` goes up by 1 only when
   the member has no other counted upload touching that scheme in the same week (a lookup through
   `import_scheme_counts` joined to `imports` by `idx_imports_player`);
3. upserts `member_activity` (R4);
4. deletes the staging rows.

Hand-entered contacts (`imports.source = 'hand'`, `routes/contacts.ts:66`) go into `hand`, not
`uploads`. Organiser re-run imports (`rerun/run.ts:320`) are left out. They are the organiser
loading a finished season, not members uploading, and spec 025 (FR-016) already keeps them out of
the activity feed. They don't pass through the upload store, so nothing is staged for them. The
backfill skips them too (`source LIKE 'Organiser re-run:%'`).

**Rationale**: "updated when an upload finishes" (FR-008), and the "still receiving" edge case.
The cost is one more small statement per scheme per batch, plus one batch of about 4 statements
per finished upload. Both are counted in the daily write ledger like every other write.

**Alternatives**:

- Fold on the scoring finish call (`finishContest`). It runs per scheme, but the browser may skip
  it, and it doesn't know the accepted count.
- Add a column to `imports`. That table is shaped by radio-kit's protocol, so Worked All keeps
  its own table instead.

## R4. One row per member

**Decision**: a new table `member_activity`, keyed by `player_id`. It holds `last_upload_at`,
`uploads`, `last_source` (for the QRZ edge case, 032) and `hand`. It is updated in the same
completion batch.

**Rationale**: US3 and FR-006 need the last upload and the number of uploads for each member. That
is 300 rows, not 15,000.

## R5. Statuses (US3)

**Decision**: worked out per member from `entries` in the shown schemes, `member_activity`, and the
quiet-days setting (R6):

- **Active**: uploaded within the quiet days;
- **Gone quiet**: has uploaded, but not within the quiet days. "Uploaded to a scheme still open"
  (clarification) is checked per scheme with `entries.first_upload_at`;
- **Entered, never uploaded**: an active entry with no `first_upload_at`, shown with
  `entered_at`;
- **Not registered**: an open `members` list period (`list_periods` with `valid_to IS NULL`) whose
  value is neither a registered callsign nor an approved alias. Callsigns only.

A member entered automatically by an upload (004) has `first_upload_at` set, so they are Active.
Suspended and deleted players are left out (`players.status = 'active'`). Aliases are listed under
the registered callsign, from `player_aliases` with `status = 'approved'`.

## R6. The "gone quiet" setting

**Decision**: settings key `activity.quietDays`, an integer from 7 to 365 (default 30). It can be
changed in two places:

- in Activity, by an organiser, with a reason. This goes through the organiser guard: same origin,
  rate limit, the write allowance and a reason (`organisers/guard.ts`);
- with `npm run admin -- settings quiet-days <n>`, a new command in the existing group.

Both are audited as `settings.activity_quiet_days`.

**Rationale**: FR-006 ("changed with a reason and audited") and the clarification. Organisers work
in the site (024).

## R7. Which schemes are "the season"

**Decision**: the dashboard shows contests with status `open`. When none is open, it shows the
schemes with the latest `ends_at` among those not draft and not published-but-unstarted, labelled
"The most recent season, ended <date>" (US1 scenario 3). The scheme list (US2) can also show
closed and judging schemes, under a "Finished" heading.

## R8. Weeks and comparisons

**Decision**: weeks are ISO weeks in UTC, Monday to Sunday, the same as the rank snapshots.

- "This week" is the current, partial week and is labelled "so far". "Last week" is the previous
  full week.
- A change is shown in words and with an arrow, for example "Up 12 on last week (40 → 52)". It is
  never shown by colour alone (US1 scenario 2, FR-007).
- "New members this month" means players registered since the 1st of the month (UTC).

## R9. The Free plan card (US4)

**Decision**: read the last 30 rows of `usage_daily`. Every day is kept: `pruneUsageStmt`
(`scoring/usage.ts:45`) exists, but the prune job (`refdata/prune.ts`) never calls it, so nothing
needs to change.

- Today's share is shown against the upload stop point (`UPLOAD_ROWS_PER_DAY`, 70,000 of the
  100,000), the same figure `uploadsOpen` uses, with "resets at 00:00 UTC".
- A day is marked "uploads paused" when its `rows_written` reached the stop point.

There is no new table.

## R10. Nearly there (US5)

**Decision**: worked out per scheme on request, from what scoring already stores. Nothing is
re-scored (FR-011).

- **Complete-set bonuses** (`completeSet` without `per`, `schema/types.ts:150`): needed = the size
  of the valid set − `scores.entities` on the main board. A member is near when needed is 1 or 2
  (`NEARLY_THERE = 2`, a constant, as the draft says). What they still need is read from that
  member's own `credits` on that board, the same query shape as `nextFor`
  (`public/entrant.ts:235`), only for the members who are near. At most 20 near members are shown,
  closest first.
- **Bingo full card**: needed = card squares (`bingo_cards.targets`) − marked squares, using the
  same rule as complete sets.
- **Not included in this version**:
  - per-value sets (`per: band`), because the scores row doesn't hold a count per value;
  - "award levels": the engine's awards are places with a minimum score
    (`score/awards.ts`), not levels.

  For these, the page says "Nothing to show for this scheme" (US5 scenario 2). Both can follow
  if the engine starts storing per-value counts.

**Rationale**: rows read stay small. The `scores` rows for one scheme number a few hundred, and
`credits` are read for at most 20 members on one board. Recomputing from contacts isn't allowed in
a request.

**Owner's attention**: the draft's "the next award level" has no data behind it in today's
engine. This decision records that rather than inventing levels.

## R10a. "Scores changed each week" (US2 scenario 2)

**Decision**: a column `improved` in `activity_weeks`, counting members whose score in the scheme
went up that week. It is incremented in `finishContest`'s existing first-finish branch, where
`newCredits > 0` already writes the `activity` rows (`scoring/finish.ts:165`). It goes up only
when that member has no earlier `activity` row for the scheme in the same week.

**Rationale**: `rank_snapshots` would answer this, but the prune job keeps only 8 weeks of them per
scheme (`refdata/prune.ts:45`), so they can't cover a season.

## R11. Pages and requests

**Decision**: four GET endpoints under the organiser API, each one D1 batch, `no-store`, behind
`requireOrganiser` (404 for everyone else, as in 024):

- `/organiser/activity`: headline figures, the weekly chart, schemes, and the Free plan card;
- `/organiser/activity/members`: the member list;
- `/organiser/activity/schemes/:id`: one scheme's view;
- `/organiser/activity/schemes/:id/nearly`: Nearly there.

Filters and sorting happen in the browser, over at most a few hundred rows. The CSV is a POST that
returns `text/csv` and writes the audit row (`organiser.activity_download`) in the same request.
A GET with a side effect would be wrong. The settings change is a POST too.

**Rationale**: FR-001, FR-003 and FR-009. A POST download keeps the guard's same-origin check and
rate limit.

## R12. Charts and accessibility

**Decision**: small SVG charts drawn by the page: a weekly bar chart, a sparkline per scheme row,
and a 30-day usage chart. Every chart has a table version in a `<details>` element, plus a
one-sentence summary (FR-007). Colours come from existing tokens. The Activity page is a lazy chunk
inside the existing organiser chunk, so the main bundle doesn't grow.

## R13. Backfill

**Decision**: `npm run admin -- activity backfill [--dry-run] --reason "…"` runs in local Node
(FR-010). It rebuilds `activity_weeks` and `member_activity` from scratch:

- from completed `imports`;
- with contacts accepted per scheme taken from each upload's first-stored contacts
  (`contacts.first_import_id`) within the scheme's period. This is an approximation: re-sent
  contacts weren't counted. The command says so;
- with removed contacts from `contact_exclusions.import_id`.

It replaces the rows in batches under the daily write guard, is idempotent and is audited. Live
use needs the owner's approval.

## R14. Budget

**Decision**: recorded in `docs/FREE_TIER_BUDGET.md` under "## 030 organiser dashboard":

- **Writes**: one staging upsert per scheme per batch, and one completion batch of about
  4 statements per upload.
- **Reads**: measured per page in the tests, with a target of fewer than 5,000 rows for 300 members
  (SC-003).
- **Requests**: one per page view. Organiser views are a handful a day.
