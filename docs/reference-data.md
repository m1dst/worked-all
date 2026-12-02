# Reference data: a guide for organisers

> Every command here also runs as `npm run admin -- …`. The season's calendar and what to do when
> something goes wrong are in [the runbook](OPERATIONS.md).

Worked All scores contacts against data the club doesn't write itself: the AD1C country file
(which country and continent a callsign counts as), the membership list, invited clubs' lists, and
fixed lists such as UK counties. This page explains what the site does with each, what it stores,
and the commands you use when something needs a hand.

Commands run from the repository with `npm run refdata -- <group> <command>`. They work on your
local test database by default; add `--env remote` to work on the club's live database (you'll be
asked to confirm before anything is written, unless you add `--yes`). Every change is recorded with
your name (`--as "Your Name"`, or set `WA_ORGANISER`) and the reason you give.

## The country file updates itself

Every 6 hours the site checks country-files.com for a new AD1C file. A new one is accepted only if
it is complete, newer than the one in use, and not suspiciously smaller (at least 95% of the
entities and 90% of the prefixes). It is then applied to every open contest that follows updates,
and each contest's public changelog says what changed ("Country file updated to 2027-03-14 (from
2027-01-15): 1 continent change (R9X now Europe) …"). Contests pinned to a version, and contests
whose uploads have closed, keep their version.

If a file is refused (unreachable, cut short, older, collapsed), the version in force stays and the
reason is kept:

```bash
npm run refdata -- status                       # version in use, last check, recent refusals
npm run refdata -- country versions             # stored versions and the contests using them
npm run refdata -- country diff 2026-11-30 2027-01-15
npm run refdata -- country why R9XAC --version 2026-11-30 --version 2027-01-15
npm run refdata -- country check                # check now instead of waiting
npm run refdata -- country import cty.dat       # apply a file you downloaded yourself
```

The real country file is never committed to the repository.

## The members list follows the club's spreadsheet

1. In the membership spreadsheet, publish the sheet as CSV (Google Sheets: File → Share → Publish
   to web → the sheet → Comma-separated values) and copy the link.
2. Feature 009's setup stores that link as the Worker secret `MEMBERS_CSV_URL`, and the name of the
   callsign column as `MEMBERS_CSV_COLUMN` (default `Callsign`).

Once a day, shortly after 03:00 UTC, the site reads the sheet. **It keeps only the callsign
column**: names, emails, phone numbers and anything else in the sheet are discarded as it is read
and never stored or logged. Callsigns are checked: `MOIEP` (a letter O for a zero) is rejected and
reported, `G4AJA/M0PBZ` is stored as `G4AJA`, duplicates count once.

Membership is dated. A callsign the sheet gains on 20 June is a member from 20 June, so contacts on
1 June don't count as member contacts (unless a contest judges membership "now"). Everyone on the
first sync counts as a member from the start.

**Held syncs.** If a sync would remove more than a fifth of the list (for example the column was
renamed or the sheet was emptied), nothing changes and the run is held:

```bash
npm run refdata -- status                       # shows the held run
npm run refdata -- members confirm 42 --reason "Lapsed members removed at the AGM"
```

**Organiser additions and removals** override the sheet until you withdraw them:

```bash
npm run refdata -- list add members M7NEW --from 2027-03-03 --reason "Joined 3 March, sheet not yet updated"
npm run refdata -- list remove members G9XYZ --reason "Not a member: listed by mistake"
npm run refdata -- list overrides members
npm run refdata -- list withdraw 7 --reason "Sheet now correct"
npm run refdata -- members why G0ABC --at 2027-06-01   # why someone is or isn't a member on a date
npm run refdata -- members sync --file members.csv     # sync now from a downloaded CSV
```

## Invited clubs

Each invited club's callsigns are stored with the club's name, which feeds that club's
leaderboard. Import a list the club sends (one callsign per line, or a CSV with a Callsign column),
or, if the club publishes a sheet, add it to the `INVITED_CSV_URLS` secret
(`{"SWINDON": "<csv link>"}`) and it syncs daily like the members list.

```bash
npm run refdata -- list import invited --group ANDOVER andover.txt --reason "List from Andover ARC"
npm run refdata -- list show invited
```

## Fixed lists

These ship with the software, each with a version and its source:

| List | Entries | Source |
|---|---|---|
| `uk-counties-2015` | 88 | SDARC Worked All UK Counties progress form 2015 |
| `uk-ei-squares` | 49 | SDARC Worked All UK Squares progress form 2018 (used for 2016 too) |
| `parishes-2023` | 20 | SDARC Parish Contest 2023 score sheet |
| `uk-postcode-areas` | 121 | Wikipedia's list of UK postcode areas (England, Wales, Scotland, Northern Ireland) |

A change to a fixed list makes a new version; contests that used the old version keep it.
Maidenhead sets ("all squares in IO and JO") need no list: the rules say so and the site works out
the set.

## Who can see the lists

Signed-in entrants and organisers can see the members and invited lists (feature 004 adds
sign-in). Public pages show only how many are on each list, and callsigns already on public
leaderboards.

## Reproducible results

Every contest records which country-file version and list versions it was scored with, and when
each was applied. When uploads close, those versions are frozen for that contest, so its results
can be rebuilt exactly, years later, whatever has changed since.

## Loading a contest (004)

Until the full contest lifecycle arrives (feature 007), the organiser loads a rules document into
the site's contest registry with:

```text
npm run refdata -- contest register contests/presets/wae-2027.json --status published --reason "WAE 2027 published"
```

`--status` is `draft`, `published`, `open` or `closed`. The document is validated first and any
errors are printed. A contest that is already open can't have its rules replaced here: that is an
audited rules amendment (feature 007). Entrants can enter once it is published.
