# Results: a guide for organisers

> Every command here also runs as `npm run admin -- …`. The season's calendar and what to do when
> something goes wrong are in [the runbook](OPERATIONS.md).

How a contest ends: it closes by itself, you check and correct the standings, publish the results,
and winners print their certificates. Everything here uses one command, `npm run results`, with the
same options as the other organiser commands: `--env local|remote` (default local), `--as <your
name>` for the audit trail, `--json`, and `--yes` to skip questions.

## The contest's life

| Status | What it means | How it gets there |
|---|---|---|
| Draft | Only you can see it | `npm run refdata -- contest register … --status draft` |
| Published | Rules are public; not open yet | `contest register … --status published` |
| Open | Entries and logs are taken | **By itself** at the start date |
| Closed | The contest has ended; logs for contacts in the dates are still taken | **By itself** at the end date |
| Judging | Uploads have closed; you check and correct | **By itself** when uploads close |
| Final | Results are published and never change by themselves | **You**, with `results finalise` |

The site makes the timed steps on its scheduled run (every 5 minutes), each one on the contest's
public changelog ("Opened", "Closed: uploads are accepted until …", "Uploads closed: results are
being prepared"). If the site was idle, the next run catches up in order. To make an overdue step
at once:

```sh
npm run results -- status wae-2027          # where it is, what's next, can it be finalised?
npm run results -- advance wae-2027 --reason "Site was down at New Year"
```

From judging on, entrants can't enter, withdraw or change their entry, and new contacts don't count
for the contest (a log may still count in other contests). The rules can't be registered again.

**Periods with their own deadlines.** A contest split into periods can give each period its own
`uploadsCloseAt` (between the period's end and the contest's own deadline). A contact first sent to
the site after its period's uploads closed doesn't count, and its explanation says so. Sending the
same contact again later keeps its first arrival time.

## Checking and correcting: adjustments

During judging you can make three kinds of adjustment. Each has a **public reason** (up to 200
characters, shown on the results and to the entrant) and an optional **private note** (up to 500,
only ever shown to organisers in this command):

```sh
# A contact that shouldn't count (find its fingerprint with npm run scoring -- explain, or ask the entrant)
npm run results -- adjust wae-2027 disallow G4OED 3f2a… --public "Not in the other station's log" --note "Checked with DL1ABC" --reason "log check"
# Points on one table
npm run results -- adjust wae-2027 points M1DST overall -10 --public "Duplicate contacts" --reason "log check"
# Remove an entrant from one table, or from the whole contest
npm run results -- adjust wae-2027 disqualify G4XYZ swindon --public "Not a Swindon member in 2027" --reason "membership"
npm run results -- adjust wae-2027 disqualify G4XYZ --public "Broke the station rules" --reason "rules"

npm run results -- adjustments wae-2027        # the list, with private notes
npm run results -- undo wae-2027 3 --reason "Appeal upheld"
```

- A **disallowed** contact stops counting, and the entrant's next earliest contact for the same
  thing takes its place. The command re-scores the entrant before it returns.
- **Points** change a table's total by exactly that amount, never below zero, shown as a separate
  "Adjustment" figure.
- A **disqualified** entrant leaves the table and the others' ranks close up.
- Leaderboards and entrant pages show adjustments at once. The organiser's rebuild
  (`npm run scoring -- rebuild`) gives the same scores.
- **Don't name other stations in the public reason**: it would show who the entrant worked. The
  command warns you if a public reason seems to contain another callsign, and suggests the note
  instead.

## Awards and publishing

```sh
npm run results -- awards wae-2027
```

shows who would get each award, in order, and why: places (shared when tied), entrants skipped
because they already hold an award (when the rules give one award per entrant) or because they're
below the award's minimum score, disqualified entrants, and places nobody qualifies for ("not
awarded").

When you're happy:

```sh
npm run results -- finalise wae-2027 --reason "Results night"
```

It shows the preview again and asks you to type the contest id. It refuses while re-scoring work is
still running (`npm run scoring -- step` finishes it). Finalising records every table, the awards,
the adjustments and the versions used (rules, country file, lists, engine), then publishes them all
at once. A run that stops part-way publishes nothing and can simply be run again.

After that the results never change by themselves: new country files, list changes, a newer
version of the site and re-scoring all leave them as published. An entrant who later deletes their
account stays in the published results.

## Corrections after publishing

Make the adjustment as usual; once a contest is final it becomes a **pending correction** that
changes nothing public. Then publish it as a new revision with a note for the changelog:

```sh
npm run results -- adjust wae-2027 points G4XYZ overall 9 --public "Missing log pages found" --reason "appeal"
npm run results -- correct wae-2027 --note "G4XYZ's missing log pages were found." --reason "appeal"
```

The command shows what changes against the current results and asks you to type the contest id.
The Results page then shows "Revision 2, corrected …" with the note, and keeps every earlier
revision viewable. A contest can have up to 10 revisions.

## The Results page and certificates

The contest's **Results** tab shows a podium per award, per-period winners, each table's final
standings and every adjustment with its public reason. The Hall of Fame lists the winners, and the
home page announces them for 30 days.

**Certificates.** Every award winner has a public certificate, linked from their name on the
Results tab. Every entrant with a final score has a participation certificate under "Your
certificates" on their account page, which only they can open. Certificates print on one A4
landscape page (the Print button, or "Save as PDF" in the print dialog to keep a copy). Each has a
12-character reference that anyone can check at `/verify`. After a correction, unchanged
certificates keep their reference; one the correction changes verifies as "changed by revision N"
with the current result.

## After deploying this version

This version of the scoring engine also checks period deadlines, so stored scores are recorded as
computed by the previous engine. Run, once:

```sh
npm run scoring -- rebuild --all                                   # expect engine-version differences only
npm run scoring -- rebuild --all --apply --reason "engine 0.5.0"
```

Final contests are left as published.
