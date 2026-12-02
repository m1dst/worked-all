# Scoring: a guide for organisers

> Every command here also runs as `npm run admin -- …`. The season's calendar and what to do when
> something goes wrong are in [the runbook](OPERATIONS.md).

How Worked All turns entrants' logs into scores, how scores stay right when things change, and
what you can do from your own computer. For entrants and entries see [entrants.md](entrants.md);
for the country file and lists see [reference-data.md](reference-data.md).

## How a log becomes a score

1. **The entrant chooses a log** on the Upload page. It's read **on their device**: the file itself
   is never sent. The page shows, for every contest open to them, what the log would add and why
   other contacts won't count (outside the dates, already credited, a country that doesn't count,
   a missing county, another station's contact, and so on). This preview uses the same rules
   engine, country file and lists as the site, so its numbers match the result.
2. **Only contacts that could count** in an open contest are sent, 125 at a time. Each part can be
   sent again safely, so a dropped connection loses nothing: "Try again" sends only what's missing.
3. **The site stores a few fields per contact** (callsign worked, time, band, mode, locator and the
   handful of fields contests use, such as POTA or IOTA references). Never comments, names, QTH,
   addresses, emails or the log file.
4. **The site re-checks every contact itself** and keeps, for each thing a contest counts (a
   country on a band, a square, a member…), the **earliest** contact that earns it. So uploading
   in any order, in any number of parts, gives the same result as scoring everything at once.
5. **Scores** are worked out per leaderboard when an upload finishes. Each score records the
   country-file and list versions, the engine version and the rules it was computed with.

An entrant who hasn't entered a contest is entered automatically when they upload, if they're
eligible. A contest that needs a choice (for example a power category) asks for it on the Upload
page; until it's made, the contacts are kept but don't score.

### Replacing an earlier upload

"Replace my earlier contacts for …" makes a log the whole truth for the contests ticked: earlier
contacts in those contests' dates that the new log doesn't contain stop counting there (they still
count in contests that weren't ticked). Nothing is removed until the whole log has arrived. The
page then updates the score in steps ("Updating your score… N of M contacts").

### Values a log can't hold

Some schemes count things ADIF doesn't record, such as a county. The Upload page lists the
contacts that need one, with suggestions from the contest's list; entrants can also add them
later from "Your contacts", or enter a single contact by hand at "Add a contact".

## When things change: re-scoring

These changes can move credits, so the affected entrants' contests are **rebuilt** from their
stored contacts:

- a new country file applied to a contest (003);
- a members or invited list change (003);
- an alias approved or revoked, a club corrected, a declaration changed, an entry restored (004);
- a replace upload, or a custom value set or changed.

A withdrawal needs no work (leaderboards leave withdrawn entrants out), and a deleted account's
contacts and results are removed, except in contests that are already final.

The site does this by itself, one small step every 5 minutes, after the reference-data jobs. A
step re-checks 500–1,000 contacts. When a country-file or list change has been fully applied, its
entry in the contest's public changelog says how many entrants' totals changed, for example
"Country file updated to 2027-03-14. 3 entrants' totals changed."

**Capacity:** about **140,000 contact re-checks a day** at worst, up to about 280,000. That's
enough for a country-file update touching 25 entrants with 2,000 contacts in 3 contests within a
day. Bigger jobs simply take longer; `npm run scoring -- requests` shows what's left, and
`npm run scoring -- step` finishes it from your computer at once.

## The daily allowance

Cloudflare's Free plan allows 100,000 database rows written a day (reset at 00:00 UTC). A stored
contact costs about 3. Uploads stop at 70,000 rows, about **24,000 new contacts a day**, so that
re-scoring and sign-ins always have room. An entrant who hits the limit sees "uploads resume at
00:00 UTC"; anything already sent is kept, and they carry on the next day. Re-scoring pauses at
90,000 rows. A season start can therefore take a few days to absorb if everyone uploads at once.
The measurements are in [FREE_TIER_BUDGET.md](FREE_TIER_BUDGET.md).

## Leaderboards, movement and activity

**Leaderboards** are ranked when someone looks, from the stored scores, with the contest's own
tie-breaks: equal entrants share a rank and the next rank is skipped (1, 1, 3). Withdrawn entrants
and deleted accounts are left out and the ranks close up. Each page is kept ready in the database
and rebuilt only after a score changes, so a new score shows on the next request; a visitor's
browser may keep its copy for up to 30 seconds.

**Movement** ("up 2 since last week", "new") compares each row with a weekly snapshot taken on
Monday at 00:00 UTC. The last 8 weeks are kept. To take one now, for example after a correction:

```sh
npm run scoring -- snapshot                       # every open, closed or judging contest
npm run scoring -- snapshot --contest wae-2027    # one contest
```

A contest whose results are final isn't snapshotted again.

**Activity** ("G4OED worked Andorra on 6m") lists new credits, at most 10 lines per upload, written
when the upload first finishes; re-scoring writes none. Each contest keeps its latest 200 lines.
Lines name the entrant and what counts (a country, a band, a square), never the station worked
or when. An entrant's lines disappear when they withdraw, and are deleted with their account.

**Entrant pages** show the same things publicly: a score card per leaderboard, a grid of what's
worked and what isn't, and a map drawn on the site itself (no map service). Contacts, times and
the stations worked are only ever shown to the entrant, on "Your contacts".

## Periods with their own deadlines, and judges' adjustments

A contest split into periods can close uploads for each period separately. A contact first sent
after its period's uploads closed doesn't count there; re-sending it later keeps its first arrival
time, so the answer never changes. When the contest is judged, the organiser's adjustments
(disallowed contacts, points, disqualifications) are applied on top of these scores: a disallowed
contact is re-scored like a replaced one, while points and disqualifications never change the
stored scores, so a rebuild still matches. See [results.md](results.md).

## From your computer: `npm run scoring`

The same options as `npm run entrants`: `--env local|remote` (default local), `--as <your name>`
(recorded in the audit trail), `--config`, `--persist-to`, `--json`, and `--yes` to skip the
confirmation before writing to the club's live database.

| Command | What it does |
|---|---|
| `scoring rebuild <contest>` (or `--all`) | Recomputes every entrant's credits and scores from the stored contacts, rules and versions in force, on your computer, and compares them with what the site holds, byte for byte. Prints "identical" or each difference. Also reports scores computed by another engine version or rules |
| `scoring rebuild <contest> --apply --reason "…"` | Writes the differences, records it in the audit log, and marks the contest's pending re-scores done |
| `scoring requests` | Pending re-score requests, their progress and an estimate of the steps left |
| `scoring jobs [--contest <id>] [--status <s>]` | Rebuild jobs and their progress (a job that failed three times shows `failed`; a `rebuild --apply` settles it) |
| `scoring step [--max <n>]` | Runs pending steps now, without the site's time limit |
| `scoring explain <contest> <CALL> <fingerprint>` | Why one contact counts or doesn't |

A rebuild is the check that results are reproducible: run it before publishing final results.

## The country file

Countries and continents come from **AD1C's country files** (Jim Reisert, AD1C,
[country-files.com](https://www.country-files.com/)), used with thanks. The site keeps each
version it applies, compiles it to JSON, and **serves that compiled table to entrants' browsers**
(public, cached) so the preview can work out countries on the device. The table carries a
`source` field naming country-files.com and the version.

> **To check before going live:** we couldn't read country-files.com's terms of use when writing
> this (the site refuses automated requests). Please read them in a browser, or ask AD1C, and
> confirm that serving the compiled data to the club's users is fine; then note the answer here.
