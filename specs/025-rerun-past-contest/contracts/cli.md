# CLI contract

The common options are unchanged (`--env local|remote`, `--config`, `--persist-to`, `--as`,
`--json`, `--yes`). Writes need `--reason`; writes to the live database ask first unless `--yes`.

## `npm run admin -- contest rerun <contest> --from <folder> [options]`

Imports the logs in `<folder>` into `<contest>`, which must be `closed` or `judging`. `--dry-run`
reports and writes nothing.

| Option | Meaning |
|---|---|
| `--from <folder>` | required: holds `entrants.json` and `log-<CALL>[-n].adi` files ([data model](../data-model.md#the-import-source-files-never-stored)) |
| `--dry-run` | check and score in memory; write nothing. Needs no `--reason`, and doesn't ask on the live site |
| `--expect <file>` | the results published at the time, for comparison (research R11) |
| `--reason "…"` | required for a real run (up to 300 characters) |
| `--note "…"` | the public note (up to 300 characters); defaults to research R10's text. Kept from the first run if omitted later |
| `--restore <CALL>` | allows a deleted account to be restored and used (repeatable; R5) |
| `--also-counts-for <id>` | accepts that the contacts also count for another non-final contest (repeatable; R8) |

The contest need not exist for `--dry-run`: given `--rules <file>` in place of an existing contest,
the dry run uses the current list versions, so missing list entries can be fixed before
registering (R3).

### Report (text; the same fields with `--json`). The figures below are illustrative.

```text
Re-run of scrabble-2026 (Scrabble 2026), judging, from data/private/scrabble-2026 (dry run)

Entrants: 21 (19 new records, 2 existing accounts), all eligible
  2E0LMI  new       SDARC   3,050 contacts, 4 refused (INVALID_CALL 3, OUTSIDE_WINDOW 1)
  ...
Logs without an entrant: none.  Entrants without a log: none.
Other contests these contacts count for: none.

Contacts: 41,050 to store, 103 refused, 0 already stored
Writes: about 119,000 rows; today's budget left 70,000, so about 2 runs (UTC days)

Scores (board overall, by period):
  callsign  jan  feb  mar  ...  nov  total
  M0KYB      93  123  117  ...  132  1,190
  ...
Published results (league.json): 147 of 147 match.

Nothing was written (dry run).
```

A real run ends with what it stored and either `Rebuilt scrabble-2026: 21 entrants scored.`
or `Stopped for today's write budget: 63,450 of 119,000 rows written; run the same command after
00:00 UTC to carry on.`

### Exit codes

| Code | Meaning |
|---|---|
| 0 | dry run with no blocking problem, or a real run that finished |
| 1 | blocking problem (listed); nothing written |
| 2 | usage error (the admin front door's usual code) |
| 3 | `--expect` given and at least one published row differs (dry run only; a real run doesn't compare) |
| 4 | stopped for the daily write budget; resumable |

`--expect` rows may give `month` (1-based) in place of `period`, as the club's league export does.

### Refusals (nothing written)

| Code | When |
|---|---|
| `NOT_FOUND` | no such contest (real run) |
| `RESULTS_FINAL` | the contest is final (FR-005) |
| `CONTEST_NOT_CLOSED` | the contest is `draft`, `published` or `open` with uploads still open |
| `NOT_ELIGIBLE` | an entrant fails the entry rules (lists the rule) |
| `UNMATCHED_FILES` | a log with no entrant, or an entrant with no log |
| `OWN_ENTRY` | an entrant already has an entry with contacts not from a re-run |
| `ACCOUNT_DELETED` | a deleted account without `--restore` |
| `OTHER_CONTESTS` | the contacts overlap another non-final contest not named in `--also-counts-for` |
| `SOURCE_INVALID` | `entrants.json` is malformed, a log can't be read, or an entrant's declarations aren't the contest's |

### Audit

Each real run writes one `audit_log` row: action `rerun.import`, target the contest id, the reason,
and `detail_json` `{ entrantsCreated, entriesCreated, contactsStored, refused, files: { name: sha256 }, stoppedForBudget }`.

## Changed help

`npm run admin -- help contest` lists `contest rerun`, marked as a write.

## Unchanged commands used around it

- `contest register <file> --status open` (R3); `results advance`; `results adjust … disqualify` and
  `results correct` for removal on request (R4); `results finalise`; `recovery issue <CALL>` for a
  member claiming their record (R5).
