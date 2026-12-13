# Feature Specification: Re-run a Finished Contest from Members' Logs

**Feature Branch**: `025-rerun-past-contest`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Re-run a finished past contest from members' real logs (first use: SDARC Scrabble 2026). An organiser can import a past contest's logs into a contest on the live site after it has finished: the logs are ADIF files the club already holds (for Scrabble 2026, 21 members' 2026 logs exported from the old Scrabble system, kept privately in data/private/scrabble-2026/ and never committed), together with the entrant list and their clubs/groups. The import gives each member an entrant record and an entry in that contest, stores their contacts exactly as if they had uploaded them during the contest (same validation, station-callsign and G8SRC rules, same scoring), and then the contest goes through the normal results lifecycle (judges' adjustments, awards, finalised published results, certificates) so it appears on the main site like any other contest. It must work for a contest whose uploads closed in the past, without reopening uploads to the public. Acceptance for Scrabble 2026: the finalised monthly results equal all 147 rows of the club's published 2026 league table (the scrabble-2026 preset now carries the bonus rules the 2026 service actually ran, PR #12), and the year totals and winners follow from them. Organiser-only, through the npm run admin front door, with --reason, an audit record, a dry run that shows what would be created and the scores it would give without writing anything, and a local rehearsal before the live run; live writes ask first. Re-runnable safely (importing the same logs twice changes nothing). Members' accounts created this way must be claimable by the member later (for example with an organiser recovery code) and must never have a usable access key the organiser knows. Open questions for the owner: what members see and whether they are told or can opt out before their logs and scores go on the public site; whether public entrant pages show the imported contacts chart or only scores."

## Background

SDARC ran Scrabble 2026 on its old scoring service, before this site existed. The club holds the
members' 2026 logs (about 41,000 contacts from 21 members) and the league table it published. On
2026-12-11 the owner decided to re-run the game in full on the live site from those logs, rather than
add it to the Hall of Fame as a published table (the approach for older schemes, which is unchanged).

The site can already score Scrabble 2026 exactly: with the bonus rules the old service actually ran
(PR #12), every one of the 147 published monthly scores is reproduced from the logs. What's missing
is a way to get the logs in. Entrants normally register and upload their own logs while a contest is
open; organisers can't upload for anyone, and Scrabble 2026's uploads closed on 1 December 2026.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See what a re-run would give, writing nothing (Priority: P1)

An organiser points the import at a finished contest and a folder of the club's logs and entrant
list, and asks for a dry run. The site reports, without changing anything: who would get an entrant
record and who already has one, each person's entry and club, how many contacts would be stored, how
many records would be refused and why, and the scores the contest would then give on each board. If
the organiser supplies the results the club published at the time, the dry run compares the two and
lists every difference.

**Why this priority**: Nothing should reach the live site until the organiser has seen what it will
do and that it matches what the club published. It is also the whole of the checking work: a dry run
that matches is most of the evidence the re-run is right.

**Independent Test**: Run the dry run for Scrabble 2026 against a local installation with the
private logs and the published league table. Check that it reports 21 entrants, the refused records
with reasons, and all 147 published monthly scores matching, and that the database is unchanged
afterwards.

**Acceptance Scenarios**:

1. **Given** the Scrabble 2026 contest on a site and the 2026 logs and entrant list, **When** the
   organiser runs a dry run, **Then** they see each entrant, their club, contacts that would be
   stored and refused (with reasons), and each board's scores, and nothing on the site changes.
2. **Given** the club's published 2026 league table, **When** the organiser includes it in the dry
   run, **Then** the report says that 147 of 147 published rows match, or lists each row that
   doesn't with both scores.
3. **Given** an entrant whose callsign doesn't meet the contest's entry rules (for example not on
   the members or invited list), **When** the organiser runs a dry run, **Then** that entrant is
   listed as not eligible, with the rule they fail, and the report says the import can't go ahead
   until it is resolved.
4. **Given** a log file whose callsign isn't in the entrant list, or an entrant with no log,
   **When** the organiser runs a dry run, **Then** each is reported by name.

---

### User Story 2 - Import the logs into a finished contest (Priority: P1)

After a dry run that matches, the organiser runs the import for real, first on a local rehearsal
copy of the site and then on the live site. Each member gets an entrant record (or their existing
account is used) and an entry in the contest, and their contacts are stored as if they had uploaded
them during the contest. The contest is then scored, and its leaderboards show the results. Uploads
stay closed to everyone else.

**Why this priority**: It is the feature: without it, the 2026 game can't appear on the site.

**Independent Test**: On a local copy, import the Scrabble 2026 logs. Check that the leaderboards
equal the dry run's scores, that a member can't upload to the contest, and that importing the same
logs again changes nothing.

**Acceptance Scenarios**:

1. **Given** a finished contest whose uploads have closed and a dry run with no problems, **When**
   the organiser imports the logs with a reason, **Then** every entrant has an entry, their contacts
   are stored, the contest's leaderboards show the scores the dry run gave, and an audit record names
   the organiser, the reason, the contest and what was created.
2. **Given** the live site, **When** the organiser runs the import, **Then** the site says what it is
   about to write and asks for confirmation first (unless the organiser has explicitly said yes in
   the command).
3. **Given** a completed import, **When** the organiser imports the same logs again, **Then** no
   entrant, entry or contact is added or changed, and the report says so.
4. **Given** an imported contest whose uploads have closed, **When** any member, including one whose
   logs were imported, tries to upload to it, **Then** the upload is refused as it would be for any
   closed contest.
5. **Given** a member who already has an account on the site, **When** their logs are imported,
   **Then** their existing account is used and no second account is created.
6. **Given** any problem the dry run would report as blocking (an ineligible entrant, an unreadable
   log), **When** the organiser runs the import, **Then** nothing is written.

---

### User Story 3 - Publish the results like any other contest (Priority: P2)

Once the logs are in, the organiser takes the contest through the usual results steps: judges'
adjustments if any, the awards preview, finalising, and certificates. The finished contest appears
on the main site with its leaderboards, results, winners and certificates, like a contest that ran
on the site.

**Why this priority**: The organiser's goal is to show the 2026 game on the site. The existing
results tooling should do this with no special steps once the contacts are stored.

**Independent Test**: After an import on a local copy, finalise the contest with the existing
results commands, then check the public results, winners and a certificate.

**Acceptance Scenarios**:

1. **Given** an imported contest, **When** the organiser finalises its results, **Then** the public
   results show each month's scores and winners and the year's totals and winners, and the monthly
   scores equal the club's published 2026 league table.
2. **Given** finalised results, **When** a visitor opens the home page or the contest, **Then**
   Scrabble 2026 is listed with its winners, and each winner's certificate opens and verifies.
3. **Given** an imported contest whose organiser gave a note, **When** a visitor looks at the
   results, **Then** the note is shown. With no note given, none is shown (amended 2026-12-13: the
   owner removed the automatic note).

---

### User Story 4 - A member takes over their imported record (Priority: P3)

A member whose logs were imported, and who has no account on the site, asks the organiser for
access. The organiser issues a recovery code through the existing recovery process; the member uses
it, gets their own access key, and from then on the record is theirs: they can see their contacts
and explanations, download their data, or delete their account.

**Why this priority**: Members should be able to see and control their own data, but the results
can be published without any member doing this.

**Independent Test**: On a local copy after an import, issue a recovery code for an imported
entrant, use it, and check that the member can sign in, see their Scrabble 2026 contacts and delete
their account.

**Acceptance Scenarios**:

1. **Given** an imported entrant who has never signed in, **When** the organiser issues them a
   recovery code and they use it, **Then** they choose nothing the organiser knows: they receive a
   new access key shown once, and can sign in with it.
2. **Given** an imported entrant record, **When** anyone tries to sign in to it before it has been
   claimed, **Then** sign-in fails: there is no access key that works.
3. **Given** a claimed imported record, **When** the member deletes their account, **Then** the
   normal account-deletion rules apply to their imported entry and contacts.

---

### Edge Cases

- **Records the site refuses** (unusable callsigns, invalid dates or modes) are counted and reported
  with reasons, as on a normal upload; they are never stored.
- **Contacts outside the contest's dates** are stored or ignored exactly as a normal upload would
  treat them, and reported.
- **Contacts made with a station callsign that doesn't count** (for Scrabble 2026, G8SRC) are
  treated as the contest's rules say, as in a normal upload.
- **The same contact twice** in one log, or in two files for one member, is stored once.
- **A log for someone not in the entrant list**, or an entrant with no log, is reported and blocks
  the import until the organiser resolves it.
- **An entrant who isn't eligible** under the contest's entry rules blocks the import. The lists the
  contest uses are frozen once its uploads close, so they must be right before the contest is set up
  on the site; the dry run checks against them.
- **A member who already has an account** keeps it; the import adds an entry and contacts to it. If
  they already have an entry in the contest with contacts of their own, the import stops and reports
  it rather than merge the two.
- **A member who deleted their account** on the site earlier is reported, and is not given a new
  record without the organiser explicitly confirming it.
- **The contest's results are already final**: the import refuses. Changes after finalising go
  through a results correction.
- **The import is interrupted** part-way: running it again finishes the job without creating
  anything twice.
- **Very large logs** (one Scrabble 2026 member has about 18,500 contacts): the import completes
  within the site's free-plan limits.
- **More contacts than a day's write budget allows**: the import stops cleanly when the day's budget
  is reached, says how far it got, and the same command carries on the next day.
- **Another contest covering the same dates**: a member's contacts count for every contest whose
  dates and rules they fit, so the dry run lists any other unfinished contest the imported contacts
  would also count for, and the import doesn't go ahead until the organiser accepts each one.

## Clarifications

### Session 2026-12-11

- Q: What do imported members' public entrant pages show? → A: The same as any entrant's (score
  card and progress, no contact list).
- Q: Must members be told, or able to opt out, before the results are public? → A: No; publish
  without notice. The monthly scores were already published by the club in 2026.

## Requirements *(mandatory)*

### Functional Requirements

**Who and where**

- **FR-001**: Only an organiser MUST be able to run the import, through the organiser command front
  door used for other organiser tasks. Every run that writes MUST require a reason.
- **FR-002**: The import MUST run against a local installation or the live site. On the live site it
  MUST state what it will write and ask for confirmation unless the organiser has explicitly
  confirmed in the command.
- **FR-003**: The import MUST read the club's logs and entrant list from files on the organiser's
  own computer. These files MUST never be committed to the repository or published.

**Which contests**

- **FR-004**: The import MUST work for a contest whose uploads have closed and whose results are
  not yet final, without reopening uploads to anyone.
- **FR-005**: The import MUST refuse a contest whose results are final.

**The dry run**

- **FR-006**: A dry run MUST report, writing nothing: each entrant and whether they would get a new
  record or use an existing account; their entry and club or group; contacts that would be stored,
  refused (with reasons) or already present; logs with no entrant and entrants with no log; entry
  eligibility; and the score each entrant would have on each of the contest's boards and periods.
- **FR-007**: If the organiser supplies the results published at the time (callsign, period and
  score), the dry run MUST compare them with the scores the site would give, report how many match,
  and list every difference.
- **FR-008**: The dry run MUST be the same check the import makes: anything the dry run reports as
  blocking MUST stop the import with nothing written.

**The import**

- **FR-009**: For each entrant, the import MUST use their existing account if they have one, and
  otherwise create an entrant record for their callsign.
- **FR-010**: An entrant record created by the import MUST have no access key that works. It MUST be
  marked as imported, and MUST be claimable only through the existing organiser-approved recovery
  process, which gives the member a new access key shown once.
- **FR-011**: The import MUST give each entrant an entry in the contest with the club or group from
  the entrant list (or from the contest's lists, where the contest takes groups from them).
- **FR-012**: The import MUST store each entrant's contacts through the same checks a normal upload
  uses: the same validation and refusals, station and operator callsign rules, duplicate handling and
  stored fields. The uploaded files themselves MUST NOT be stored.
- **FR-013**: Scores MUST be computed by the site from the stored contacts, the contest's rules and
  its reference data, exactly as for contacts uploaded during the contest. The import MUST NOT accept
  scores from the files.
- **FR-014**: Importing the same logs again MUST create or change nothing. An interrupted import run
  again MUST complete without creating anything twice.
- **FR-015**: Each import MUST leave an audit record with the organiser, the time, the reason, the
  contest, the files' fingerprints, and counts of entrants, entries and contacts created.
- **FR-016**: Imported contacts MUST NOT appear in the site's recent-activity feed as new uploads.

**Results and the public site**

- **FR-017**: After an import, the contest MUST go through the existing results steps (judges'
  adjustments, awards, finalising, corrections, certificates) with no import-specific steps.
- **FR-018** (amended 2026-12-13, owner): A re-run contest's public pages MUST show the organiser's
  note when one was given with `--note`, and no note otherwise.
- **FR-019**: Imported entrants MUST have the same public entrant pages as any entrant: a score card
  and progress over the counted entities, with no contact list, no worked callsigns and no contact
  times (owner's decision, 2026-12-11).
- **FR-020**: An imported contest's leaderboards and results MAY be public as soon as the import is
  done, without notifying members first; the monthly scores are the ones the club already published
  in 2026 (owner's decision, 2026-12-11). Removal on request is covered by FR-021.

**Privacy and removal**

- **FR-021**: An organiser MUST be able to remove an imported entrant from the contest on request,
  with a reason, after which their contacts no longer count: through a judges' disqualification
  before the results are final, or a results correction after.
- **FR-022**: The import MUST store no personal data beyond what a normal upload stores: callsigns,
  contacts' fields as validated, and the club or group.

### Key Entities

- **Import source**: the files the organiser holds for one contest: a log per entrant and an entrant
  list (callsign, club or group, and any declarations the contest needs), optionally with the results
  published at the time. Never stored on the site; identified in the audit record by fingerprint.
- **Imported entrant record**: an entrant on the site created by an import, with no working access
  key until the member claims it through recovery.
- **Import run**: one dry run or real run, with its report and, for a real run, its audit record.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For Scrabble 2026, the finalised monthly results equal all 147 rows of the club's
  published 2026 league table, and the year's totals and winners follow from them.
- **SC-002**: A dry run reports the same scores as the leaderboards show after the real import, for
  every entrant and period.
- **SC-003**: Importing the same logs a second time creates or changes nothing.
- **SC-004**: No imported entrant record can be signed in to until it has been claimed, and the
  organiser never sees a working access key for any member.
- **SC-005**: The full Scrabble 2026 import (21 entrants, 41,153 contacts) completes on the live site
  within three days without taking any day's writes past the site's daily upload budget, and each
  day's run takes under 30 minutes. (A day allows about 24,000 contacts, so this import needs two
  runs; plan research R6.)
- **SC-006**: After the import, no one can upload to Scrabble 2026.

## Assumptions

- **Scrabble 2026 is the first use**, but the import is general: any contest with a rules document on
  the site and logs the club holds can be re-run the same way.
- **The contest is set up on the site first** with the existing organiser commands (registering the
  `scrabble-2026` preset with the right lists), and its uploads are already closed. Lists the
  contest uses are frozen once uploads close, so they must include every entrant before that point.
- **The logs are the club's own records** of what members submitted to the earlier service, exported
  by the club; members are not asked to upload again.
- **The 2026 logs carry each member's own callsign as the station callsign**, as exported; the
  contest's rules for station and operator callsigns (including G8SRC) still apply.
- **Results dates**: the results are published on the day the organiser finalises them; the contest
  keeps its 2026 dates.
- **Recovery** uses the existing organiser-issued, one-time recovery codes (feature 004); no new
  sign-in method is added.
- **Out of scope**: re-running older schemes from logs (they stay as published tables in the Hall of
  Fame), importing logs into an open contest on someone's behalf, and changes to scoring.
