# Feature Specification: Contest Lifecycle and Results

**Feature Branch**: `007-contest-results`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Contest lifecycle and results for Worked All (feature 007, WORKED_ALL_SPEC.md §2 row 007, §5.6–5.7, §9 Results view, §10 lifecycle, §13 criterion 7): time-based transitions draft → published → open → closed (grace) → judging advanced automatically, judging → final by an explicit organiser action; uploads and entries frozen from judging; audited adjustments during judging (disallow a contact, add or subtract points, disqualify), reflected everywhere and reproducible by a rebuild; a provisional award allocation with reasons, then an immutable final record of tables and awards, with corrections only as new audited revisions; a Results tab with podiums, final tables, adjustments and per-segment winners; the Hall of Fame shows final winners; printable A4 certificates with a verification reference; organiser commands for the lifecycle; within the Cloudflare Free plan, WCAG 2.2 AA, no external requests, and 006's privacy rules."

## Context

Features 002–006 let a club publish a contest, take entries and logs, score them and show live
leaderboards. What's missing is the end of the year: closing the contest, letting the organiser
check and correct the results, deciding who wins each award, publishing results that never change
by themselves, and handing out certificates (the club announces its winners at the Christmas
Dinner).

The rules engine (002) already ranks boards and allocates awards from the rules document (award
order, places, shared ranks, "one award per entrant", minimum scores). The contest store (003)
already knows the six statuses and records audited amendments with a public changelog. Scores
(005) record the versions they were computed with and can be rebuilt from stored contacts. The
public site (006) reserves a Results tab and shows "Results pending" in the Hall of Fame.

This feature adds:

- the lifecycle: the automatic transitions and the organiser's finalisation;
- adjustments: the organiser's corrections during judging, audited and published;
- awards: a provisional allocation the organiser can check, then a final one;
- the final record: tables and awards frozen at finalisation, changed only by a published correction;
- the public Results page and the Hall of Fame's final winners;
- certificates the winners can print, and anyone can verify;
- organiser commands for all of the above.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The contest closes on time by itself (Priority: P1)

The organiser sets the dates once, in the rules. On the start date the contest opens; on the end
date it closes, but late logs for contacts in the period are still accepted until uploads close;
then it moves to judging and uploads stop. Each step appears on the contest's changelog, and
entrants see what's possible now ("Uploads close in 3 days", "Uploads closed; results to follow").

**Why this priority**: Every contest needs it, and today the organiser would have to change the
status by hand at midnight.

**Independent Test**: Register WAE 2027 as published with dates in the past and future; advance
the clock past each date and run the scheduled job; check the status, the changelog, and that an
upload is accepted before uploads close and refused after.

**Acceptance Scenarios**:

1. **Given** a published contest whose start has passed, **When** the scheduled job runs, **Then**
   the contest is open, the change is audited, and the changelog says "Opened".
2. **Given** an open contest past its end but before uploads close, **When** the job runs, **Then**
   it is closed; uploads of contacts inside the period are still accepted; new entries are still
   possible; the home page shows "Uploads close in N days".
3. **Given** a closed contest past its uploads-close time, **When** the job runs, **Then** it is in
   judging; uploads, new entries, withdrawals and declaration changes are refused with a message
   saying results are being prepared.
4. **Given** a contest whose segments have their own dates, **When** a segment's uploads close,
   **Then** contacts in that segment are no longer accepted while later segments still take them,
   and the contest moves to judging only after the last segment's uploads close.
5. **Given** the job missed a run (for example the site was idle), **When** it next runs, **Then**
   it makes every overdue transition in order (published → open → closed → judging), each audited
   with the time it was due.

---

### User Story 2 - Check and correct the results (Priority: P1)

During judging the organiser reviews the standings and makes corrections, each with a public reason
and, if needed, a private note: a contact that shouldn't count is disallowed (the next earliest
contact for the same credit may take its place), points are added or taken away on a board, or an
entrant is disqualified from a board or the whole contest. Leaderboards, entrant pages and the
entrant's own explanations show the effect at once.

**Why this priority**: Judges' decisions are final, but they need a way to make them, and a way
for everyone to see that they were made.

**Independent Test**: In judging, disallow one of an entrant's credited contacts, add 5 points to
another entrant, disqualify a third from one board; check the leaderboards, entrant pages and
explanations; run the organiser's rebuild and check it gives the same scores.

**Acceptance Scenarios**:

1. **Given** a contest in judging, **When** the organiser disallows a contact with a reason,
   **Then** its credits stop counting, a later contact for the same credit counts instead if there
   is one, the entrant's score and rank update, and the entrant's explanation for that contact says
   "Disallowed by the organiser: <public reason>".
2. **Given** a contest in judging, **When** the organiser adds or subtracts points on a board with a
   reason, **Then** the entrant's total on that board changes by exactly that amount, shown as a
   separate line ("Adjustment: −10, <reason>") and never below zero.
3. **Given** a contest in judging, **When** the organiser disqualifies an entrant from a board (or
   the contest), **Then** they leave that board (or every board), the ranks close up, and their
   entrant page says so with the public reason.
4. **Given** adjustments, **When** the organiser rebuilds the contest's scores, **Then** the result
   is identical to the incremental one.
5. **Given** an adjustment, **When** the organiser undoes it with a reason, **Then** its effect is
   removed and both the adjustment and its undoing stay in the audit trail and the public list.
6. **Given** a contest that isn't in judging, **When** the organiser tries an adjustment, **Then**
   it is refused, saying adjustments are made during judging (or by a correction once final).

---

### User Story 3 - Decide the awards and publish the results (Priority: P1)

Before finalising, the organiser sees who would get each award, in order, with the reason for
every decision ("1st: M0KYB", "skipped G4OED: already holds Overall 1st", "2nd: not awarded, no
one with at least 1 point"). When satisfied, they finalise with a reason and a confirmation. The
results are then published and frozen: later changes to the country file, lists, rules or the
scoring software never change them.

**Why this priority**: It's the point of the whole year.

**Independent Test**: For a contest in judging with an award policy of one award per entrant and
tied scores, preview the awards, finalise, then apply a new country file and a new engine version
and check the published results haven't changed.

**Acceptance Scenarios**:

1. **Given** a contest in judging, **When** the organiser previews the awards, **Then** each award
   lists its places in order with the winner(s), shared places for ties, skipped entrants with the
   reason, and places not awarded with the reason, matching the engine's allocation.
2. **Given** the preview, **When** the organiser finalises with a reason and confirms, **Then** the
   contest is final, the final tables (every board's ranks, totals and breakdowns) and the awards
   are recorded with the versions they were computed from, and the changelog says "Results
   published".
3. **Given** a final contest, **When** a new country file or list revision arrives, the rules engine
   changes, or anything triggers re-scoring, **Then** the published results, awards and leaderboards
   of the final contest are unchanged.
4. **Given** a final contest with a mistake, **When** the organiser makes a correction (an
   adjustment with a reason) and publishes it, **Then** a new results revision is published with a
   changelog note, the earlier revision stays viewable, and certificates show the revision they
   belong to.
5. **Given** a contest not in judging, **When** the organiser tries to finalise, **Then** it is
   refused with the reason.

---

### User Story 4 - See the results (Priority: P1)

Once final, the contest's Results tab shows a podium for each award, the full final table of each
board, per-segment winners where the contest has segments, and the list of adjustments with their
public reasons. The Hall of Fame shows the winners instead of "Results pending".

**Why this priority**: Entrants and the club want to see who won, and how.

**Independent Test**: Finalise a contest with three awards, two segments and two adjustments;
open its Results tab and the Hall of Fame as a visitor.

**Acceptance Scenarios**:

1. **Given** a final contest, **When** a visitor opens Results, **Then** each award shows its
   places (1st, 2nd, 3rd…) with callsigns and scores, shared places shown as such, and "Not
   awarded" where nobody qualified.
2. **Given** a final contest, **When** a visitor opens Results, **Then** every visible board's final
   table is shown with ranks, totals and breakdown columns, and matches the recorded final tables.
3. **Given** adjustments were made, **When** a visitor opens Results, **Then** each is listed with
   the entrant, the board, the effect and the public reason, and never a worked callsign, a contact
   time or a private note.
4. **Given** a final contest, **When** a visitor opens the Hall of Fame, **Then** the contest shows
   its award winners under its year.
5. **Given** a contest that isn't final, **When** a visitor opens its Results tab, **Then** it says
   when uploads close or that results are being prepared, and shows no provisional awards.

---

### User Story 5 - Print a certificate (Priority: P2)

A winner opens their certificate and prints it on A4 landscape: the club's name, the contest, the
award and place, their callsign, the score and the date of the results, with a verification
reference. Every entrant with a final score can print a participation certificate. Anyone can check
a certificate's reference on the site.

**Why this priority**: Certificates are presented at the dinner, but results matter first.

**Independent Test**: Finalise a contest; open a winner's certificate and print-preview it as A4
landscape; open a participant's certificate signed in as them; look up both references.

**Acceptance Scenarios**:

1. **Given** a final contest, **When** anyone opens an award winner's certificate, **Then** it
   shows the club, contest, award, place, callsign, score, results date and reference, and prints
   on one A4 landscape page with no site navigation.
2. **Given** a final contest, **When** an entrant with a final score is signed in, **Then** they can
   open and print their participation certificate (contest, callsign, score and rank on each board
   they're on); other visitors can't open it.
3. **Given** a certificate reference, **When** someone enters it on the verification page, **Then**
   it shows what the certificate states (contest, callsign, award or participation, place, score,
   results revision), or says the reference is unknown.
4. **Given** a correction changed a winner, **When** someone looks up the earlier certificate's
   reference, **Then** it says the certificate belongs to an earlier revision and shows the current
   result.

---

### User Story 6 - Run it from the command line (Priority: P2)

The organiser runs the lifecycle from their computer: see a contest's status and what's next,
advance an overdue transition now, make, list and undo adjustments, preview the awards, finalise,
and make a correction, each with a reason and a confirmation, like the other organiser commands.

**Why this priority**: It's the organiser's only interface for these actions until the admin
tooling (008) grows.

**Independent Test**: Through a contest's whole life on a local database, using only the command.

**Acceptance Scenarios**:

1. **Given** a contest, **When** the organiser asks for its status, **Then** they see the status,
   the next transition and when it's due, the number of adjustments, and whether it can be
   finalised.
2. **Given** a write command (advance, adjust, undo, finalise, correct), **When** it runs without a
   reason, **Then** it is refused; with one, it asks for confirmation (unless told not to), records
   the organiser's name and the reason, and prints what changed.
3. **Given** a remote (live) database, **When** the organiser finalises, **Then** the command shows
   the award preview and asks for confirmation naming the contest before anything changes.

---

### Edge Cases

- **No entrants, or nobody qualifies:** finalising is allowed; awards show "Not awarded".
- **Ties at an award's cut-off:** everyone tied shares the place (engine rule); the next place is
  skipped as the engine does.
- **One award per entrant with ties:** an entrant holding an earlier award is skipped; ties among
  the rest share the place.
- **A disallowed contact was an entrant's only credit for an entity:** the entity is no longer
  worked unless another contact earns it; "What you need next" and the grid show it as needed.
- **An adjustment would make a total negative:** the total stops at zero; the adjustment is still
  recorded as made.
- **Disqualified entrant held an award in the preview:** the award passes to the next eligible
  entrant on the next preview.
- **An entrant deletes their account during judging:** they leave the results as in 004/006; their
  adjustments stay in the audit trail but are no longer public.
- **An entrant deletes their account after final:** the published results and awards are unchanged
  (constitution V; 004 decided the same). Their award certificate and its verification still work;
  their participation certificate is no longer reachable, since only they could open it.
- **Re-scoring work still queued when judging starts:** finalising is refused until the contest's
  re-scoring is finished, with the number of contacts left.
- **Rules amended during judging:** amendments are refused in judging and final; the organiser
  uses adjustments (judging) or corrections (final).
- **Transition times equal:** a contest whose end and uploads-close are the same moves from open
  straight to judging in one run, recording both steps.
- **Draft contests** never advance automatically; publishing stays an organiser action (003).
- **A segment with no uploads-close time** uses the contest's.
- **Clock skew:** transitions use the scheduled job's time; an upload batch accepted by the server
  before the uploads-close time counts even if its import finishes later.

## Requirements *(mandatory)*

### Functional Requirements

**Lifecycle**

- **FR-001**: The scheduled job MUST advance a published contest to open at its start, an open
  contest to closed at its end, and a closed contest to judging at its uploads-close time; overdue
  transitions MUST be made in order in one run. Draft contests MUST never advance automatically.
- **FR-002**: Every transition MUST be audited (actor "scheduled" or the organiser, the time it was
  due, the time it was made) and appear on the contest's public changelog.
- **FR-003**: From judging on, uploaded and hand-entered contacts MUST no longer count for the
  contest (a log may still count in other contests), and new entries, withdrawals, declaration
  changes, group changes and rules amendments MUST be refused with a message saying results are
  being prepared (or are final).
- **FR-004**: Where segments have their own uploads-close times, contacts in a segment whose uploads
  have closed MUST be refused, while other segments still accept them; the contest MUST move to
  judging only after the last segment's uploads close. A segment's uploads-close time MUST lie
  between the segment's end and the contest's uploads-close time (checked when the rules are
  validated).
- **FR-005**: The move from judging to final MUST be an explicit organiser action with a reason and
  a confirmation, refused while the contest's re-scoring work is unfinished.
- **FR-006**: The organiser MUST be able to make an overdue time-based transition at once (instead
  of waiting for the job), with a reason; transitions MUST never go backwards.

**Adjustments**

- **FR-007**: During judging, the organiser MUST be able to: disallow an entrant's contact in the
  contest; add or subtract a whole number of points for an entrant on a board; and disqualify an
  entrant from one board or from the contest. Each MUST carry a public reason (at most 200
  characters) and MAY carry a private note.
- **FR-008**: A disallowed contact MUST stop earning credits in that contest; for each credit it
  held, the next earliest qualifying contact of the same entrant MUST earn it instead, as if the
  disallowed contact had never been uploaded.
- **FR-009**: A points adjustment MUST change the board total by exactly its amount, shown as its
  own line in the breakdown; a board total MUST never fall below zero.
- **FR-010**: A disqualified entrant MUST leave the board(s) concerned; remaining ranks close up.
- **FR-011**: Adjustments MUST be reflected in leaderboards, entrant pages, the entrant's own
  explanations and award previews within 1 minute, and MUST be reproduced exactly by the
  organiser's full rebuild.
- **FR-012**: An adjustment MUST be undoable during judging (or, after final, while it is an
  unpublished correction) with a reason; the adjustment and its
  undoing MUST both remain in the audit trail and the public list.
- **FR-013**: Adjustments MUST be refused outside judging, except as part of a correction (FR-019).

**Awards and the final record**

- **FR-014**: During judging, the organiser MUST be able to preview the award allocation: each
  award's places in order, the winner(s) of each place, shared places, entrants skipped and why
  (already holds an award; below the minimum score; disqualified), and places not awarded and why.
  The preview MUST equal the engine's allocation for the current standings.
- **FR-015**: Finalising MUST record, as one unchanging record: every visible board's final table
  (rank, callsign, total, breakdown, bonuses), the award allocation, the adjustments, and the
  versions used (rules, country file and lists, engine). Nothing is recorded partially.
- **FR-016**: Once final, the contest's leaderboards, entrant pages, results and certificates MUST
  come from the recorded results; reference-data changes, list changes, rules-engine changes and
  re-scoring MUST NOT change them.
- **FR-017**: Per-segment boards and awards MUST be finalised with the contest and shown per segment.
- **FR-018**: Finalising MUST happen once; a final contest MUST NOT return to judging.
- **FR-019**: After final, the organiser MUST be able to publish a correction: one or more
  adjustments (as FR-007) with a reason, producing a new results revision (with its own tables,
  awards and changelog note) while keeping every earlier revision viewable.
- **FR-020**: When an entrant deletes their account after final, the published results, awards,
  award certificates and verification MUST stay unchanged (constitution V; 004's deletion rule).

**Results pages**

- **FR-021**: A final contest's Results tab MUST show: a podium per award (place, callsign, score;
  shared places; "Not awarded"), each visible board's final table with breakdown columns,
  per-segment winners, and the adjustments with entrant, board, effect and public reason.
- **FR-022**: The Results tab MUST show the current revision and link earlier revisions, each
  dated and with its changelog note.
- **FR-023**: Before final, the Results tab MUST say when uploads close or that results are being
  prepared, and show no provisional awards.
- **FR-024**: The Hall of Fame MUST show a final contest's award winners under its year, and the
  home page MUST show them ("Winners announced") for 30 days after the results are published.
- **FR-025**: Public results MUST never show a worked callsign, a contact time, a private note, or
  a withdrawn or deleted entrant (constitution VII; 006 FR-014).

**Certificates**

- **FR-026**: Each award winner MUST have a certificate (club name, contest title, award, place,
  callsign, score, results date and revision, verification reference) that anyone can open.
- **FR-027**: Each entrant with a final score MUST be able to open a participation certificate
  (contest, callsign, score and rank on each board they're on, results date, reference), visible
  only to them.
- **FR-028**: Certificates MUST print on one A4 landscape page with no site navigation, using only
  the site's own fonts and images, legibly in black and white.
- **FR-029**: A public verification page MUST show, for a certificate reference, what the
  certificate states and its revision, say when a later revision changed it, and say when a
  reference is unknown. References MUST NOT be guessable from public data.

**Organiser commands**

- **FR-030**: An organiser command MUST offer: status (status, next transition and when, adjustment
  count, whether finalising is possible), advance, adjust (disallow, points, disqualify), list
  adjustments, undo, preview awards, finalise and correct, with the same conventions as the other
  organiser commands (local or remote database, organiser name, reason required for writes,
  confirmation, machine-readable output).
- **FR-031**: Finalising and correcting MUST show the award preview and ask for confirmation naming
  the contest before changing anything.

**All of the above**

- **FR-032**: New pages MUST use 004's frame and theme and meet WCAG 2.2 AA in both themes, from
  320 px wide, by keyboard, and make no requests to other sites.
- **FR-033**: Every request and scheduled step MUST fit the Free plan (10 ms CPU, at most 45
  database queries), and a finalisation of the largest expected contest MUST fit the daily rows
  written allowance with room for the day's uploads.

### Key Entities

- **Lifecycle transition**: contest, from status, to status, due time, made time, actor, reason.
- **Adjustment**: contest, entrant, kind (disallow contact, points, disqualify from board or
  contest), target (contact, board or contest), amount (points), public reason, private note,
  made by and when, undone by and when, and the revision it belongs to (judging or a correction).
- **Results revision**: contest, number, published time, actor, reason or changelog note, versions
  used (rules, reference data, engine).
- **Final table row**: revision, board, rank, entrant (callsign as published), total, breakdown,
  bonuses.
- **Award result**: revision, award, place, entrant (or none), score, shared flag.
- **Certificate**: revision, entrant, kind (award or participation), award and place if any,
  verification reference.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every time-based transition happens within one scheduled-job interval (5 minutes) of
  its due time, in order, with no organiser action.
- **SC-002**: After any combination of adjustments, scores equal a full rebuild exactly (verified
  over randomised adjustment sequences).
- **SC-003**: The award preview and the final awards equal the engine's allocation for the final
  standings in every case tested, including ties, one award per entrant and minimum scores.
- **SC-004**: After finalising, applying a new country file, a new list revision and a new engine
  version leaves the published results, awards and certificates byte-for-byte unchanged.
- **SC-005**: An organiser can take a contest from judging to published results (preview, two
  adjustments, finalise) in under 10 minutes with the command and its help text alone.
- **SC-006**: Certificates print on exactly one A4 landscape page, and carry no meaning in colour
  alone, so they read the same printed in black and white.
- **SC-007**: With 200 entrants and 17 boards, every results and certificate request stays within
  10 ms CPU and 45 queries; finalising fits within 10% of the daily rows-written allowance.
- **SC-008**: No public results page, certificate or verification response contains a worked
  callsign, a contact time, a private note, or a withdrawn or deleted entrant (verified by test).
- **SC-009**: Every new page passes automated accessibility checks (WCAG 2.2 AA) in both themes at
  desktop and phone widths, and the results journey works by keyboard alone.

## Assumptions

- **Segments close separately but judge together**: a contest with segments has one judging period
  and one finalisation; segments' own uploads-close times only stop uploads for their contacts.
- **Public reason and private note**: an adjustment's public reason is written by the organiser
  for publication; anything identifying a worked station belongs in the private note, which only
  the organiser sees. The site doesn't parse reasons for callsigns, but warns the organiser when a
  public reason contains something that looks like a callsign other than the entrant's.
- **Points adjustments are whole numbers** and per board; a contest-wide adjustment is made on
  each board concerned.
- **Participation certificates are private** to the entrant (signed in); award certificates and
  the verification page are public, since winners are public on the results.
- **Corrections publish revisions**: the master spec says final results are immutable; this
  feature keeps every published revision unchanged and adds new ones, so nothing published is
  ever rewritten.
- **Deletion after final** leaves published results unchanged, as 004 decided under constitution V
  (final standings persist permanently).
- **Notifications** (email to winners) are out of scope; there is no email in the system.
- **The organiser interface is the command line**; a web admin interface is not part of this
  feature (008 extends the organiser tooling).
- **Scale**: ≤ 200 entrants, ≤ 17 boards and ≤ 50 awards per contest, ≤ 100 adjustments per
  contest, ≤ 10 revisions per contest.
- **Dependencies**: 002 (ranking and award allocation), 003 (contest store, changelog, amendments,
  scheduled jobs), 004 (entries, deletion), 005 (scores, credits, explanations, rebuild), 006
  (public site, cache, Hall of Fame).
