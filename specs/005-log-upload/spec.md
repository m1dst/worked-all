# Feature Specification: Log Upload and Multi-Contest Scoring

**Feature Branch**: `005-log-upload`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Log upload and multi-contest imports for Worked All (feature 005, WORKED_ALL_SPEC.md §2, §4 incremental scoring, §7; hand-offs from 003 ADR-0009 and 004): a signed-in entrant picks or drops an ADIF log; it is parsed, normalised (station resolution and operator credit, War Machines ADR-0018; approved aliases count) and enriched in the browser, and a preview shows for every contest open to them what it adds and what doesn't count and why (a 20,000-QSO log in under 10 s on a mid-range phone); only QSOs that could count are sent, in idempotent, resumable batches (the shared import protocol, 250 QSOs per batch), as merge or replace per contest; the server stores minimal QSO fields only, re-maps every QSO with the authoritative engine, keeps per-entrant credits and standings incrementally so that incremental equals a full rebuild, within the Free plan; automatic entry, first-upload time, declarations asked in the upload flow, suspended entrants refused; re-scoring from reference-data and entrant changes in bounded chunks, a deleted entrant's contacts removed, and a byte-identical local full rebuild; fill-in of custom fields ADIF lacks, and single-QSO entry; upload history and each contact's explanation; pages in 004's frame; leaderboards are 006."

## Context

Features 002–004 built the rules engine, the reference data it scores against, and entrants with
their entries. This feature is where scores come from: entrants send their logs, the site works
out what each contact earns in every contest they're in, and keeps those results correct as logs,
reference data and entries change (constitution IV, V).

Scoring follows the master spec's incremental model (§4): each contact is **mapped** to credits on
its own; each entrant's credits are **reduced** to a score per leaderboard; only the earliest
contact per credit key counts. Uploads touch only the uploading entrant's credits, so each request
stays small enough for the Free plan, and any order of uploads gives the same result as rebuilding
everything from scratch.

The browser does the heavy work of reading the log and previewing it (constitution I). The server
re-checks everything and is the only authority on scores (constitution IV).

Actors: **entrants** (signed in, 004), the **organiser** (re-scoring and rebuilding from the CLI),
and the **site** (scheduled re-scoring with no one watching).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Upload my log and see what it earns (Priority: P1)

An entrant chooses their log file, or drops it on the page. Within seconds the site shows, for
each contest they can take part in, what the log adds ("14 new credits in Worked All Europe 2027:
DL 20m CW, OE 40m SSB …") and how many contacts don't count, grouped by reason ("312 outside the
contest dates", "41 not in Europe", "6 already counted"). They press Upload; the contacts go up in
small parts with a progress bar, and the site confirms the result, which matches the preview.

**Why this priority**: Scoring logs is the reason the site exists. WAE 2027 (D1) opens on
1 January 2027 and is scored entirely from uploaded logs.

**Independent Test**: As an entered member, upload a fixture log containing European, non-European,
duplicate and out-of-period contacts; check the preview per contest, the counts by reason, that the
server's confirmed result equals the preview, and that the entrant's credits and score are stored.

**Acceptance Scenarios**:

1. **Given** G4OED has entered WAE 2027 and has a log of 1,200 contacts, **When** they choose it,
   **Then** the preview lists the new credits per contest, and the contacts that don't count with
   each reason and how many, before anything is sent.
2. **Given** the preview, **When** they upload, **Then** only contacts that could count in a contest
   open to them are sent; the site shows progress, and then the confirmed number of new credits and
   new score per contest, which equal the preview.
3. **Given** a log of 20,000 contacts on a mid-range phone, **When** it is chosen, **Then** the
   preview appears in under 10 seconds and the page stays responsive.
4. **Given** the connection drops halfway through an upload, **When** the entrant tries again,
   **Then** only the missing parts are sent, and no contact is counted twice.
5. **Given** the same log is uploaded twice, **When** the second upload completes, **Then** nothing
   changes and the site says "No new contacts".
6. **Given** a contact made under the entrant's approved alias, or by the entrant operating another
   station (the log's operator is the entrant), **When** it is uploaded, **Then** it counts for the
   entrant; a contact whose station and operator are both someone else's is refused as "not your
   station".
7. **Given** an eligible member who hasn't entered WAE 2027 uploads, **When** the first contacts are
   accepted, **Then** they are entered automatically, and the time of that first upload is
   recorded.
8. **Given** a contest that asks for a power category, **When** an entrant who hasn't chosen one
   uploads, **Then** the upload page asks for it before sending, and their contacts for that
   contest don't score until it is chosen.
9. **Given** a suspended entrant, **When** they try to upload, **Then** the upload is refused with
   the reason.

---

### User Story 2 - Scores stay right as things change (Priority: P1)

Scores must be the same whatever order entrants upload in and however their logs are split, and
must follow the changes features 003 and 004 announce: a new country file (a callsign now counts as
European Russia), a member added from 1 June, an alias approved, a club corrected, an entry
withdrawn or an account deleted. The site works through these on its own, a little at a time, and
the organiser can rebuild any contest from scratch on their own computer and get exactly the same
results.

**Why this priority**: A year-long contest receives thousands of uploads and several reference-data
changes; results that drift or depend on upload order would be wrong and unfair (constitution IV, V).

**Independent Test**: Upload the same contacts in many random orders and batch splits and compare
with a full rebuild; apply a country-file change, a membership change and an alias approval, let
the scheduled work run, and compare with a full rebuild under the new data.

**Acceptance Scenarios**:

1. **Given** any set of logs, **When** they are uploaded in any order and split into any batches,
   **Then** every entrant's credits, scores and the standings equal a full rebuild from the stored
   contacts.
2. **Given** a new country file that moves R9X to European Russia is applied to WAE 2027, **When**
   the scheduled work has run, **Then** contacts with R9X callsigns are re-scored, affected totals
   change, and the contest's changelog says how many entrants' totals changed.
3. **Given** G0ABC is added to the members list from 1 June, **When** the scheduled work has run,
   **Then** a Worked All Members contest counts contacts with G0ABC from 1 June, and not before.
4. **Given** an alias is approved, a club corrected, a declaration changed or an entry withdrawn or
   restored, **When** the scheduled work has run, **Then** that entrant's scores and the affected
   leaderboards reflect it.
5. **Given** an account is deleted, **When** the scheduled work has run, **Then** its contacts in
   contests that aren't final are gone, and it no longer appears in their standings.
6. **Given** a contest at any point, **When** the organiser rebuilds it from scratch on their own
   computer, **Then** the result is byte-for-byte the same as the site's, and the command says so.

---

### User Story 3 - Replace what I uploaded before (Priority: P2)

An entrant who uploaded a partial or wrong log uploads a corrected one and chooses "replace": for
the contests they pick, their earlier contacts are replaced by this log's.

**Why this priority**: Common with year-long contests (a logger re-export, a fixed callsign), and the
old SDARC process supported it; merge covers most uploads.

**Independent Test**: Upload a log, then a shorter corrected log as replace for one contest; check
the contacts only in the old log are gone from that contest and kept for other contests.

**Acceptance Scenarios**:

1. **Given** G4OED uploaded 500 contacts, **When** they upload a corrected log of 480 as "replace"
   for WAE 2027, **Then** the 20 contacts not in the new log no longer count in WAE 2027, and the
   preview said so before sending ("20 contacts from your earlier uploads will be removed").
2. **Given** the same contacts also count in another open contest the entrant didn't choose to
   replace, **When** the replace completes, **Then** they still count there.
3. **Given** a replace is interrupted, **When** it is retried, **Then** nothing is removed until all
   parts have arrived.

---

### User Story 4 - Fill in what my log doesn't say (Priority: P2)

Some schemes collect things ADIF doesn't record, such as the county or postcode area of the station
worked. The upload page lists the contacts that need such a value, with a quick way to fill them
in (choosing from the contest's list), and entrants without logging software can enter a single
contact by hand.

**Why this priority**: The historical Counties, Postcodes and Parishes schemes need it; WAE 2027 does
not, so it can follow the first live contest.

**Independent Test**: With a contest that collects a county from a fixed list, upload a log; fill in
some counties in the preview; check those contacts score and the others are reported as missing a
county; add one contact through the single-contact form.

**Acceptance Scenarios**:

1. **Given** a contest collecting "County" from a list of 88, **When** the log is previewed, **Then**
   the contacts that need a county are listed with a field accepting only listed counties (with
   suggestions as the entrant types), and the preview updates as values are filled in.
2. **Given** some counties are left blank, **When** the log is uploaded, **Then** those contacts are
   stored but don't score in that contest, and the entrant can fill them in later from their
   contacts page.
3. **Given** an entrant with no logging software, **When** they use the single-contact form (callsign,
   date and time in UTC, band, mode, and any values the contest asks for), **Then** the contact is
   validated and scored like an uploaded one.

---

### User Story 5 - My uploads and my contacts, explained (Priority: P3)

An entrant sees their upload history and, for each contest, their contacts with whether each one
counts and why ("Counted: new country DL on 20m CW" or "Not counted: duplicate of 4 March 14:02").

**Why this priority**: Builds trust and answers "why didn't this count?" without the organiser; the
upload confirmation covers the essentials first.

**Independent Test**: After uploads, open the account page and a contest's "my contacts" view;
check the history entries and the explanation of a counted, a duplicate and a non-European contact.

**Acceptance Scenarios**:

1. **Given** three uploads, **When** the entrant opens their account, **Then** each upload is listed
   with its time, mode (merge or replace), and contacts received, accepted, already held and
   refused.
2. **Given** a contest, **When** the entrant opens their contacts for it, **Then** each contact shows
   whether it counts, for which credit, or why not, in the engine's words, and the list can be
   filtered to "not counted".

---

### Edge Cases

- **Not an ADIF file, or a damaged one**: the preview says so plainly; readable records are still
  used and unreadable ones counted ("3 records couldn't be read").
- **Contacts with no time zone or impossible dates** (31 February): refused with the reason.
- **A log for a different callsign** (all contacts are someone else's station): the preview says
  none of the contacts are the entrant's and nothing is sent.
- **Contest not open**: contests that are only published, or whose uploads have closed, are shown
  but not sent to ("uploads open on 1 January" / "closed on 5 December").
- **Contacts after a contest's end but before uploads close**: not counted (outside the period).
- **Same contact in two logs with different details** (e.g. a corrected band): the two are different
  contacts by fingerprint; replace is the way to correct an earlier upload.
- **Very large logs** (100,000 contacts): previewed in the browser; only contacts in open contests'
  periods are sent; the daily write budget is protected (FR-021).
- **Free-plan quota exhausted mid-upload**: the site says the club's daily allowance is used up and
  the upload can be resumed after 00:00 UTC.
- **Entry withdrawn**: the entrant's contacts are kept but their scores leave the leaderboards; on
  re-entry they come back without re-uploading.
- **Declarations added later**: an incomplete entry's contacts start scoring as soon as the last
  choice is made.
- **Country-file update during an upload**: the server scores each part under the version in force
  when it arrives, and the update's re-scoring then brings every contact to the new version.
- **Two uploads from the same entrant at once**: both are applied; credits stay correct (earliest
  contact wins regardless of arrival order).

## Requirements *(mandatory)*

### Functional Requirements

**Reading and previewing a log (in the browser)**

- **FR-001**: An entrant MUST be able to choose an ADIF log or drop it on the upload page. It MUST
  be read, normalised and enriched in the browser using the shared radio-kit code; the file itself
  MUST never be sent to the site.
- **FR-002**: Each contact's station MUST be resolved as War Machines does (ADR-0018): the log's
  station callsign, else its operator, else assumed to be the entrant; a contact counts for the
  entrant only if that station or operator is the entrant's callsign or an approved alias.
- **FR-003**: Before anything is sent, the preview MUST show for every contest the entrant may take
  part in: the new credits the log would add (with examples), the score it would reach, and the
  contacts that wouldn't count, grouped by reason with counts. The preview MUST use the same engine
  and reference data versions as the server, and MUST say it is a preview.
- **FR-004**: A 20,000-contact log MUST be previewed in under 10 seconds on a mid-range phone,
  without freezing the page.
- **FR-005**: The browser MUST obtain the reference data it needs (country-file version in force,
  the lists the contests use, the entrant's entries and context) from the site, and cache unchanged
  versions.

**Sending and storing contacts**

- **FR-006**: Only contacts that fall in the period, bands and modes of a contest that is open to
  the entrant (open, or closed with uploads still accepted) MUST be sent; whether a contact's entity
  counts is decided by the server, so contacts a later country file could make count are kept.
- **FR-007**: Contacts MUST be sent in idempotent, resumable parts of at most 250 contacts using the
  shared import protocol: sending a part twice changes nothing, parts may arrive in any order, and a
  retried upload sends only missing parts.
- **FR-008**: An upload MUST be either **merge** (the default: add new contacts) or **replace** for
  contests the entrant picks (default: every contest the log was previewed for). Replace MUST remove
  the entrant's earlier contacts for those contests that are not in this log, only once every part
  has arrived.
- **FR-009**: The server MUST store only the fixed set of contact fields the master spec lists
  (§7.2: worked callsign, station/operator resolution, time, band, mode and submode, grid, propagation
  mode, satellite name, POTA/SOTA/WWFF/IOTA/SIG references, state and county, transmit power, own
  grid) plus custom values a contest collects; never comments, names, addresses or the raw log
  (constitution VII).
- **FR-010**: A contact MUST be identified by a fingerprint per entrant, so the same contact
  uploaded again is recognised and stored once.
- **FR-011**: The server MUST re-validate every contact and re-map it with the authoritative engine
  for every contest open to the entrant; the browser's preview MUST never be trusted for scores.
- **FR-012**: For each contest, leaderboard and entrant, the server MUST keep the winning contact per
  credit key (the earliest; ties broken by fingerprint) and the entrant's score, and a standings
  projection per leaderboard, updated after each part, so that the result always equals a full
  rebuild from the stored contacts.
- **FR-013**: Each upload response MUST report, per contest, contacts received, accepted, already
  held and refused (with reasons), new credits, and the new score.
- **FR-014**: Uploading MUST require a signed-in, active entrant (suspended entrants are refused,
  004 FR-028) and same-origin requests, and MUST be rate-limited per entrant.

**Entries (hand-off from 004)**

- **FR-015**: When an upload's contacts are accepted for a contest the entrant hasn't entered, the
  entrant MUST be entered automatically if eligible (004 FR-020); if not eligible, those contacts are
  not stored for that contest and the response says why in the rules page's words.
- **FR-016**: The time an entrant's first upload to a contest is accepted MUST be recorded once
  (004 FR-021).
- **FR-017**: Where a contest needs declarations the entrant hasn't made, the upload page MUST ask
  for them before sending; contacts of an incomplete entry are stored but MUST NOT score until it is
  complete (004 FR-018).

**Re-scoring**

- **FR-018**: The site MUST work through the re-score requests that features 003 and 004 write
  (country file applied, list changed, entrant alias, group, declaration, withdrawal, deletion,
  restore) in bounded steps of its scheduled work, re-mapping only the contacts each request can
  affect, and mark each request done. A deletion MUST delete the entrant's contacts (they aren't per contest)
  and remove their credits and scores from contests that aren't final; final contests' standings
  stay, and those contests are reported as "not replayable" (004 FR-030).
- **FR-019**: After a country-file re-score, the contest's public changelog entry (003) MUST record
  how many entrants' totals changed; list changes likewise (003 FR-018).
- **FR-020**: The organiser MUST be able to rebuild a contest (or all) from the stored contacts, rules
  and reference-data versions on their own computer, and compare it with the site's stored results,
  reporting "identical" or each difference; with `--apply`, the rebuild replaces the site's results
  (audited).

**Budget**

- **FR-021**: Every upload part and every scheduled step MUST fit the Free-plan limits in
  `docs/FREE_TIER_BUDGET.md` (10 ms CPU and ≤ 45 queries per request), including a cold start that
  loads the country table. The site MUST stop accepting uploads for the day before D1's daily write
  allowance runs out, keeping headroom for the scheduled work, and say when uploads resume.

**Missing fields and manual entry**

- **FR-022**: For contests that collect custom values (002 `customFields`), the upload page MUST list
  the contacts needing a value, accept only values from the contest's list (with suggestions), and
  update the preview as they are filled in. Values may be filled in later from the contacts page.
- **FR-023**: An entrant MUST be able to enter a single contact by hand (callsign, UTC date and time,
  band, mode, and the values the contest asks for); it is validated and scored like an uploaded one
  and marked as hand-entered.

**History and explanations**

- **FR-024**: The account page MUST list the entrant's uploads with time, mode, and per-upload
  counts.
- **FR-025**: An entrant MUST be able to see their contacts for a contest, each with whether it
  counts and the credit it earns, or why not, in the engine's explanation words, filterable to the
  ones that don't count.
- **FR-026**: Pages MUST use 004's frame, theme and accessibility rules (constitution IX); the
  upload's progress and results MUST be announced to screen readers.

### Key Entities

- **Contact**: one QSO of an entrant: fingerprint (unique per entrant), the fixed fields of §7.2,
  station resolution (station, operator or assumed), custom values, hand-entered flag, which upload
  first and last brought it.
- **Upload (import)**: one upload by an entrant: client token, mode, the contests chosen for replace,
  number of parts, counters, status, times (the shared protocol's `imports` and `import_batches`).
- **Credit**: for a contest, leaderboard, entrant and credit key, the winning contact, its time and
  points.
- **Score and standing**: an entrant's total per leaderboard (with breakdown and tie-break facts),
  and the ranked projection per leaderboard.
- **Re-score request** (003/004): what changed, for which contest and entrants; done when processed.
- **Scoring state per contest**: the rules hash, engine version and reference-data versions the stored
  results were computed with (003 "versions in force").

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A 20,000-contact log is previewed in under 10 seconds on a mid-range phone (measured
  with a 4× CPU slowdown on a desktop browser), and a 2,000-contact log uploads in under 30 seconds
  on a typical home connection.
- **SC-002**: For randomly generated logs uploaded in random orders and batch splits, the stored
  credits, scores and standings equal a full rebuild in 100% of runs (property test, at least 200
  runs).
- **SC-003**: The confirmed result of an upload equals its preview for every contest in 100% of the
  fixture logs.
- **SC-004**: Re-uploading or retrying any part changes nothing (zero duplicate contacts or credits).
- **SC-005**: Re-scoring work of up to 140,000 contact-contest re-checks (for example, a country-file
  update touching the contacts of 25 entrants with 2,000 contacts each in 3 open contests, or 70
  entrants in one contest) completes on its own within 24 hours of being applied, within the
  scheduled work's budget, even if every scheduled step starts cold (up to about 280,000 when the
  isolate stays warm). Larger re-scores are shown to the organiser with an estimate, and the
  organiser's local `npm run scoring -- step` or rebuild applies them at once. (Revised twice: in
  planning, research R8, from 200,000 contacts × 20 contests; and after the 005 T050 bench, from
  300,000, which needs about 1,040 re-checks per 5-minute step while a step fits 500 cold or 1,000
  warm within 10 ms.) **Superseded by spec 039** (ADR-0041, the scoring runner): a change re-checking
  20,000 contacts is applied within 1 minute and 200,000 within 15 minutes (039 SC-002), and at least
  1,000,000 re-checks within 24 hours, within 2,500,000 rows read a day (039 SC-003). The figures above
  remain what an installation without the runner gets, since the cron then scores alone.
- **SC-006**: Every upload part and scheduled step stays within 10 ms CPU and 45 database queries,
  measured in the Workers runtime, including a cold start, with measurements recorded in
  `docs/FREE_TIER_BUDGET.md`.
- **SC-007**: Uploads stay within the Free plan's daily writes: about 24,000 new contacts a day are
  accepted (a stored contact costs about 2.9 rows written, and uploads stop at 70,000 of the
  100,000-row allowance, leaving the rest for scheduled work and sign-ins). Uploads beyond that are
  refused with "uploads resume at 00:00 UTC", lose nothing already sent, and resume the next day.
  (Revised after the 005 T050 bench: the original "100 entrants × 2,000 contacts in one day under
  100,000 rows" can't hold, since every stored contact is at least one row written.)
- **SC-008**: The organiser's rebuild of every preset fixture and of a simulated WAE 2027 season
  matches the site's stored results byte for byte.
- **SC-009**: No stored contact holds a comment, name or address field, and the raw log never reaches
  the site (checked by an automated scan).
- **SC-010**: Every upload, contacts and manual-entry page passes the accessibility checks of 004
  (SC-011) at phone and desktop widths, in both themes, and works by keyboard alone.

## Assumptions

- Contacts are stored once per entrant and scored for every contest the entrant is in; one upload
  feeds every open contest (master spec goal 6).
- "Could count" (FR-006) means inside an open contest's period, bands and modes; whether the worked
  station's country or list membership counts is decided by the server and may change with later
  reference data, so such contacts are kept.
- Contacts before 2027 or for contests whose uploads have closed are not sent; late logs after
  uploads close are the organiser's adjustment (feature 007).
- The country-file version in force for a contest (003) is what both the preview and the server use;
  the browser downloads the compiled table for that version and caches it.
- Radio-kit's import protocol (001 T064, T069) is extracted from War Machines into the local kit as
  part of this feature, as 004 did for sign-in; War Machines' adoption stays in 001.
- Retention of contacts after a contest is final, and adjudication, are feature 007's; leaderboards,
  entrant progress grids and maps are feature 006's.
- Logs are uploaded in UTC as ADIF requires; contacts without a valid date and time are refused.
- The rate limit per entrant is generous enough for a 20,000-contact log (80 parts) in one go.
