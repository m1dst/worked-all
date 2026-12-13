# ADR-0033: Period detail worked out by the score writer and frozen with each results revision

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 034 · **Research:** 034 R1–R10

## Context

The owner looked at Scrabble 2026's January table and asked to see more for each member (2026-12-13):

- how many contacts counted;
- how many earned a double or a triple bonus;
- the best contact, with its bonus;
- above the table, what the month's bonuses were.

These constraints shape the choice:

- **The per-request budget:** 10 ms of CPU on the Free plan. Scrabble 2026 has 80,554 stored
  credits, and January's board alone has about 4,900.
- **Constitution V:** final results are never altered, and they must outlive purged contacts.
- **Secret bonuses (023):** an unrevealed bonus must not be given away by any count or name.
- **Privacy:** public pages showed no worked callsigns (owner, 2026-12-11).

## Decision

1. **Worked out at scoring time.** The score writer already holds an entrant's winning credits in
   memory when it reduces them. For each board with a segment in a points contest, it also works
   out the detail with the engine's pure `periodDetail`:
   - contacts counted;
   - a count for each bonus size;
   - the best contact: the worked callsign, points and bonus, with ties going to the earliest
     contact, then the smaller fingerprint.

   The detail is stored in `scores.detail_json`, in the same upsert as the score.
2. **Frozen with the revision.** Finalising and correcting copy each row's detail into
   `result_rows.detail_json`. Final tables read the detail of the revision they show.
3. **Bonus size from the label.** Credits keep the bonus label, not its size. `bonusFactor` maps
   the label to a size:
   - a public label to its `times`;
   - a stacked label to the product of its parts;
   - "Secret bonus ×N" to N.

   This means no rebuild of the 80,000-row `credits` table.
4. **The period's bonuses from the rules.** `periodBonuses` ties a multiplier to a period when each
   of its date conditions can hold on some day of the period, each judged on its own. It describes
   them in the rules page's month-table wording.
5. **Secret periods redacted on the server.** While a contest runs, a period with an unrevealed
   secret scope loses its bonus counts, its best contacts' bonus names and its bonus list. It says
   when they will be revealed instead.
6. **One worked callsign per entrant per period.** The owner decided on 2026-12-13 to show the
   best contact's worked station. Nothing else from a member's log is shown.
7. **A detail-only backfill.** `results detail <contest> --apply --reason` fills detail for
   contests scored before this. It fills `scores` rows, and `result_rows` of the current revision
   only where the detail is NULL. It never touches a total, rank, award, certificate or revision.

## Consequences

- Public period tables cost no extra statement. The views read one more column.
- Scrabble 2026 gets its detail through one audited command, without a new revision or new
  certificates. Its detail is derived from that revision's own credits.
- A display annotation was added to a published revision after the fact. This is allowed because
  standings and awards are unchanged and the detail is reproducible from the revision's credits.
  It is recorded in the audit log.
- Contests that don't score points per contact, and whole-contest tables, are unchanged.

## Alternatives considered

- **Aggregating `credits` in SQL on each view:** thousands of rows per view, and nothing left once
  contacts are purged. Rejected for the budget and for constitution V.
- **A `times` column on `credits`:** a WITHOUT ROWID table rebuild and a re-score of every contest,
  for a value the label already gives.
- **A correction revision for Scrabble 2026:** it would republish the results and certificates for
  a display-only change.
- **Listing only the bonuses someone hit:** it would hide the month's other bonuses, but the owner
  asked for the month's bonuses.
