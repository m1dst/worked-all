# Research: Bonus detail in period tables

Decisions for [plan.md](plan.md). Each gives the decision, why, and what else was considered.

## R1. Where the figures are worked out: in the score writer

**Decision**: `reduceAll` already holds an entrant's winning credits in memory when it reduces each
board. It also works out the detail for every board that has a segment, and `writeScoresStmts`
stores it in the same `scores` upsert as `detail_json`.

**Why**: no extra statement and no extra rows read. The figures change exactly when the score does:
on an upload, a replacement, a removal, a re-score or a reference-data rebuild.

**Alternatives**:

- Aggregate `credits` in SQL on each view: about 4,900 rows read per month table for Scrabble, and
  much more on a cold cache. This fails I (Free tier).
- A scheduled job: the figures would go stale between runs, and it would add a job and a state row.

## R2. A bonus's size: from its label and the rules

**Decision**: `bonusFactor(label, multipliers, stack)`, a pure function in the rules engine, works
out the size as follows:

- A public label is matched to the multiplier with that label, and its `times` is used.
- A stacked label (`"A + B"`, 023 `points.stack`) is split on `" + "`, and the `times` of its parts
  are multiplied.
- A secret label (`"Secret bonus ×N"`) gives N.
- An unmatched label is size 1, and its credit is counted as a contact but not as a bonus. This can
  only happen after a rules amendment renamed a bonus. The writer re-scores then anyway.

**Why**: `credits` keeps the label (`multiplier_label`), not the size. Adding a column would mean
rebuilding the 80,000-row WITHOUT ROWID table.

**Alternatives**: work the size out as `points / base`. This needs the base points, which aren't
stored, and floating-point division is fragile.

## R3. Contacts counted

**Decision**: the number of the board's winning credits. This is the same as `scores.credits`, so
the contact count is the existing column, not a new field.

**Why**: "how many QSOs" means the contacts that counted (spec, Assumptions). Each credit is one
counted contact, after `countOncePer` has removed repeats.

## R4. The best contact and ties

**Decision**: the credit with the most points. Ties go to the earliest `qsoAt`, then the smaller
`fingerprint`, which is the engine's `compareCredits` order. The detail stores:

- `call`, the worked station as stored on the credit, after the site's callsign cleaning;
- `points`;
- `times`, the bonus size, or 1 for no bonus;
- `label`, the bonus label, or none.

It keeps no time, band or mode.

**Why**: the order is deterministic (constitution IV), and only what FR-003 and FR-004 allow is
stored.

## R5. Bonus counts by size

**Decision**: `bonuses: { "2": n, "3": n, … }`. Each key is a size of 2 or more that the period
can give (R6), plus any size that occurs among the board's credits, such as a stacked ×6. A size
the entrant never hit is stored as 0, so every row in a table has the same keys. The columns are
the union of sizes across the table's rows, smallest first.

## R6. Which bonuses can apply in a period

**Decision**: `periodBonuses(contest, cc, segmentId)` in the rules engine lists a multiplier for a
segment when its `when` can be true on some day of the segment:

- Date-only conditions (`month`, `day`, `weekday`, `nthWeekdayOfMonth`, `date`) are tested against
  each UTC day from the segment's start to its end, at most 366 days.
- Time-of-day conditions (`hour`, `minute`) and contact fields (`band`, `mode`…) are taken as
  satisfiable.
- A revealed secret scope adds its rules when its scope is the segment, or the whole contest.

Each entry is `{ times, label, when }`. `when` comes from the rules page's `describePredicate`, with
the month dropped because the table is already that month's, as the rules page's month table does.
Entries are sorted largest first, then in rules order.

**Why**: generic (constitution III). Scrabble's `month = N` rules map exactly to one month each,
and a whole-contest rule appears in every month (spec US2, scenario 3).

**Alternatives**: list only the labels seen in credits. That would hide a bonus nobody hit, but
the owner wants the month's bonuses listed.

## R7. Secret periods: redacted on the server

**Decision**: the redaction is in `public/period-detail.ts`, and both views use it. For a board
whose segment has a secret scope that `isScopeRevealed` says is unrevealed, while the contest isn't
final:

- the view drops `bonuses` from every row, and `times` and `label` from every best contact;
- the board's `bonuses` field becomes `{ secret: true, revealsAt }`.

The cache key already includes the revealed-scope count (`REVEALED_SECRETS_SQL`), so a reveal
rebuilds the view.

**Why**: 023 FR-008. Nothing secret reaches the browser. A contact count and best-contact points
are allowed (spec US3, scenario 2), because scores before the reveal already include bonuses.

## R8. Final contests: detail frozen with the revision

**Decision**: `finalise` and `correct` copy `scores.detail_json` into `result_rows.detail_json` for
each row they write. `resultsBoardView` and the final `boardView` read it from `result_rows`.

**Why**: constitution V. Detail must outlive purged contacts and must match the revision shown
(FR-008).

## R9. Contests scored before 034: `results detail`

**Decision**: an admin command, `results detail <contest>|--all [--apply --reason "…"]`. Without
`--apply` it reports what it would fill. With `--apply`, for each entrant:

1. It reads the entrant's stored credits, as the writer does.
2. It works out the detail with the same engine function.
3. It sets `scores.detail_json` where the total is unchanged and the detail is NULL or different.
4. For a contest with results, it sets `result_rows.detail_json` on the current revision, only
   where it is NULL.

It writes an audit row, bumps the contest's scores version and makes one request per entrant. It
refuses to run while the contest is being scored, as other rebuild commands do.

**Why**: FR-009. Scrabble 2026 is final, and the owner doesn't want it republished. Re-reducing
through the normal writer would also do, but it rewrites totals and `computed_at`. A detail-only
path makes "nothing else changes" (SC-004) checkable.

**Alternatives**:

- A correction revision: it republishes certificates and results for a display change.
- A SQL backfill inside the migration: it can't apply R2's label-to-size rules or the tie order.

## R10. Presentation

**Decision**: one component, `PeriodDetail`, renders the extra header cells, the row cells and the
introduction. The Leaderboard and Results tables both use it (FR-006). The columns come after
Score:

- Contacts;
- one column per size: "Double bonuses" (×2), "Triple bonuses" (×3), "×N bonuses" for other
  sizes, each with the short "×2" shown and the words as the accessible name;
- Best contact: "AT3WWA · 42 pts · ×3 Friday at five", where the callsign is plain text, not a QRZ
  link, because it isn't an entrant.

At 320 px the table scrolls inside its own box, which the e2e reflow check allows for tables.

**Why**: the same design everywhere was the owner's 2026-12-13 feedback. Plain text for the
worked station keeps the page from implying that station took part.
