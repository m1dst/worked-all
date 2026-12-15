# Feature Specification: Download my log as ADIF

**Feature Branch**: `035-adif-log-download`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "How about we offer people the chance to download their log as an
adif. How will that perform?" then "go ahead with spec 035, whole log. We should be able to disable
this feature if it gets abused." (owner, 2026-12-15)

## Background

Entrants send contacts to the site by uploading ADIF files, by hand entry and by QRZ logbook sync
(feature 032). The site does not keep the uploaded files. It keeps each contact as a stored record
with the details the scoring needs. Members can see their contacts one contest at a time, and
"Download my data" (feature 004) gives everything else the site holds about them, but there is no
way to get the contacts back out in a form a logging program can read.

This feature lets a signed-in entrant download every contact the site holds for them as one ADIF
file.

### What the file can and cannot contain

The file is rebuilt from the stored contacts, so it carries only what the site stores: the worked
callsign, station callsign, operator, date and time, band (and receive band), mode and submode,
both grid squares, propagation mode and satellite, POTA/SOTA/WWFF references (worked and own),
IOTA, SIG and SIG information, state, county, power, and any contest custom values. It does **not**
contain signal reports, frequency, name, QTH, comments or any other field the site never kept. It is
"your contacts as Worked All holds them", not a copy of the member's original log.

### Why it must be built in the browser (measured 2026-12-15)

The site runs on the Free plan: 10 ms of processor time per request (Principle I). An upload may
hold up to 100,000 contacts. Writing ADIF costs about 2–2.5 µs per contact (1,000 contacts ≈ 4.5 ms,
5,000 ≈ 13 ms, 100,000 ≈ 210–270 ms, 16.8 MB). One request could therefore build a file of only
about 3,000–4,000 contacts. The server hands the contacts over in pages, each well within the limit,
and the member's browser writes the file. Each full download reads one stored row per contact, so a
100,000-contact log uses 2% of the 5 million daily reads. A limit on how often one entrant can
download stops repeated downloads from draining that allowance.

### Owner decisions (2026-12-15)

1. **Whole log only.** One file with all the entrant's contacts, across every contest. There is no
   per-contest download.
2. **It can be turned off.** Organisers must be able to switch the feature off if it is abused, and
   back on again, without a code change or a deploy.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Download my contacts as ADIF (Priority: P1)

A signed-in member opens their account page and chooses "Download my contacts (ADIF)". A short note
explains that the file holds their contacts as Worked All holds them, not their original log, and
lists what is left out. For a large log, the page shows progress ("12,000 of 48,213 contacts").
When it finishes, the browser saves a file such as `M1DST-worked-all-2026-12-15.adi`, which the
member opens in their logging program.

**Why this priority**: it is the feature. It lets members recover a log they lost, check what the
site holds, or move their contacts into another program.

**Independent Test**: sign in as an entrant with contacts from an upload, a hand entry and a QRZ
sync. Download the file. Read it with an ADIF reader and check that it has exactly one record for
each stored contact, with the stored details.

**Acceptance Scenarios**:

1. **Given** a signed-in entrant with 300 stored contacts, **When** they download their contacts,
   **Then** the file holds 300 records, one for each stored contact, oldest first.
2. **Given** an entrant with 100,000 stored contacts, **When** they download their contacts,
   **Then** the download completes, progress is shown while it runs, and the file holds 100,000
   records.
3. **Given** a stored contact with a POTA reference, a satellite name and a custom value for a
   contest, **When** it is downloaded, **Then** its record carries the reference, the satellite
   name and the custom value.
4. **Given** an entrant with no stored contacts, **When** they open the account page, **Then** the
   download is offered but explains there is nothing to download yet, and no empty file is saved.
5. **Given** a downloaded file, **When** it is uploaded back to the site in merge mode, **Then**
   every contact is recognised as a duplicate and no contact is added or changed.
6. **Given** a download that fails part way (connection lost), **When** the failure happens,
   **Then** no partial file is saved and the member is told the download did not finish and can
   try again.

---

### User Story 2 - Turn downloads off and on (Priority: P1)

An organiser notices that someone is downloading their log over and over. On the Organiser page
they switch "Contact downloads" off, giving a reason. Members then see that contact downloads are
switched off for now, and any download in progress stops. Later the organiser switches it back on.

**Why this priority**: the owner made it a condition of the feature (owner decision 2).

**Independent Test**: as an organiser, switch downloads off. Check that a member's download is
refused and the account page says downloads are off. Switch it on and check that downloads work
again. Check that both changes are in the audit log with who made them and why.

**Acceptance Scenarios**:

1. **Given** downloads are on, **When** an organiser switches them off with a reason, **Then**
   members can no longer download, the account page says contact downloads are switched off for
   now, and the change is recorded in the audit log with the organiser and the reason.
2. **Given** downloads are off, **When** a member asks the site for contacts to download in any
   way, **Then** the site refuses, even if the page they have open still shows the button.
3. **Given** a member's download is in progress, **When** downloads are switched off, **Then** the
   download stops at the next page, no partial file is saved, and the member is told why.
4. **Given** downloads are off, **When** an organiser switches them back on, **Then** members can
   download again and the change is recorded in the audit log.
5. **Given** a new installation, **When** it is set up, **Then** downloads are on.

---

### User Story 3 - Stop one entrant from draining the allowance (Priority: P2)

A member starts a full download many times in a row. After a few full downloads in an hour, the
site refuses another and tells them when they can try again. Other members are not affected.

**Why this priority**: it protects the daily read allowance without an organiser having to notice
and switch the feature off.

**Independent Test**: as one entrant, complete full downloads until the limit is reached. Check
that the next is refused with a "try again after" time, and that another entrant can still
download.

**Acceptance Scenarios**:

1. **Given** an entrant has completed the allowed number of downloads in the past hour, **When**
   they start another, **Then** it is refused before any contacts are sent, with the time they can
   try again.
2. **Given** one entrant has reached their limit, **When** another entrant downloads, **Then** the
   download works.

---

### Edge Cases

- **A contact changes during a download**: an upload, hand entry or QRZ sync adds or replaces
  contacts while a download runs. The file must not hold the same contact twice or skip a contact
  that was stored before the download began. Contacts added during the download may or may not be
  included.
- **Many contacts at the same time**: two or more contacts share the same date and time. Paging must
  neither repeat nor drop any of them.
- **Contacts left out of a contest by a replace upload**: they are still stored contacts and are in
  the file. The whole log is about the entrant's contacts, not their contest entries.
- **Withdrawn entries or entrants who are not in any contest**: their stored contacts are still
  downloaded.
- **Callsigns, references or custom values with non-ASCII characters**: field lengths in the file
  are correct, so ADIF readers do not misread the records.
- **Custom values for several contests on one contact**: each contest's values are kept apart, so it
  is clear which contest each belongs to.
- **Not signed in**: the download is not offered, and the site refuses requests for contacts.
- **An entrant asks for another entrant's contacts**: impossible. The site only ever returns the
  signed-in entrant's own contacts.
- **The member closes the page part way**: nothing is saved. The started download still counts
  towards the hourly limit, or the limit could be dodged by abandoning downloads.
- **Daily read allowance nearly used up**: downloads are refused before uploads and scoring are
  affected, in line with the site's existing daily guards.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A signed-in entrant MUST be able to download every contact the site stores for them,
  across all contests, as one ADIF file. There is no per-contest download (owner decision 1).
- **FR-002**: The file MUST hold exactly one record for each contact stored for the entrant when the
  download began, ordered oldest first, and no record for any other entrant's contact.
- **FR-003**: Each record MUST carry every stored detail of the contact that has a value: worked
  callsign, station callsign, operator, date, time, band, receive band, mode, submode, grid square,
  own grid square, propagation mode, satellite name, POTA, SOTA and WWFF references (worked and
  own), IOTA, SIG, SIG information, state, county, power and contest custom values. Empty details
  MUST be left out of the record.
- **FR-004**: Contest custom values MUST be written as application-defined fields that name the
  contest they belong to, so values for different contests on the same contact stay distinct.
- **FR-005**: The file MUST be valid ADIF 3.1, with a header naming Worked All as the program and
  the time of export. Field lengths MUST count bytes correctly for non-ASCII values.
- **FR-006**: Uploading a downloaded file back to the site MUST NOT add or change any contact. Every
  record matches the contact it came from.
- **FR-007**: Before the download, the page MUST say plainly that the file holds the member's
  contacts as Worked All holds them, not their original log, and MUST name what is left out (signal
  reports, frequency, name, QTH, comments and other fields the site does not keep).
- **FR-008**: The download MUST work for logs up to the largest the site accepts (100,000
  contacts). No single request to the site may exceed the Free-plan limits (Principle I). The site
  hands contacts over in pages, and the member's browser writes the file.
- **FR-009**: Paging MUST neither repeat nor skip a contact, including contacts with the same date
  and time and contacts added while a download is running (see Edge Cases).
- **FR-010**: For logs large enough to take more than a moment, the page MUST show progress as the
  contacts received so far and how far through the log they reach by date. An exact total would cost
  a second read of every contact (plan research R5).
- **FR-011**: A download that does not finish MUST NOT save a partial file, and MUST tell the member
  it did not finish and why (connection lost, downloads switched off, limit reached).
- **FR-012**: The code that writes ADIF MUST be loaded only when a member downloads, so it does not
  add to the size of the site's main page code.
- **FR-013**: An organiser MUST be able to switch contact downloads off and on from the Organiser
  page, giving a reason. The setting MUST take effect without a deploy, and each change MUST be
  recorded in the audit log with the organiser, the new state and the reason.
- **FR-014**: While downloads are off, the site MUST refuse every request for contacts to download,
  and the account page MUST say that contact downloads are switched off for now instead of offering
  the download. A download in progress MUST stop at its next page.
- **FR-015**: Downloads MUST be on by default in a new installation and after this feature is
  deployed to an existing one.
- **FR-016**: Each entrant MUST be limited to 3 started downloads in each one-hour window, the same
  kind of window as the site's other limits (plan research R6). A started download counts even if
  it is abandoned. A
  download over the limit MUST be refused before any contacts are sent, with the time the member can
  try again. Limits apply to each entrant separately.
- **FR-017**: Downloads MUST be refused when the site's daily read allowance is close to being used
  up, before uploads and scoring are affected.
- **FR-018**: The site MUST return contacts only to the signed-in entrant they belong to. Requests
  from anyone not signed in MUST be refused.
- **FR-019**: Starting a download MUST be recorded in the audit log against the entrant, so
  organisers can see who downloads and how often when deciding whether to switch the feature off.
- **FR-020**: The file name MUST include the entrant's callsign and the date of the download, for
  example `M1DST-worked-all-2026-12-15.adi`.

### Key Entities

- **Stored contact**: a contact the site holds for an entrant, with the details listed in FR-003.
  Already exists. This feature reads it and never changes it.
- **Contact download**: one entrant's request for their whole log. It has a start time, the number of
  contacts it covers, and an outcome. It counts towards that entrant's hourly limit and appears in
  the audit log.
- **Contact downloads setting**: an installation-wide on/off switch, changed only by organisers,
  with each change in the audit log.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member with 5,000 contacts gets their file within 10 seconds of choosing the download
  on a typical home connection. A member with 100,000 contacts gets theirs within 2 minutes.
- **SC-002**: For every test log, the downloaded file holds exactly the entrant's stored contacts:
  no missing, extra or repeated records, and every stored detail is present.
- **SC-003**: Uploading a downloaded file back to the site adds or changes 0 contacts.
- **SC-004**: No request made during a download goes over the Free-plan limit on processor time,
  including for a 100,000-contact log.
- **SC-005**: Downloads add nothing to the size of the code every visitor loads on the site's
  first page.
- **SC-006**: Within one minute of an organiser switching downloads off, no member can download.
- **SC-007**: Downloads together use at most about 1 million of the 5 million daily reads (20%).
  The overrun is bounded by one page per running download. One entrant can start at most 3
  downloads an hour.

## Assumptions

- The download is offered from the account page, next to "Download my data".
- "Download my data" (feature 004) stays as it is. Adding contacts to it is out of scope.
- The hourly limit of 3 full downloads is a starting value. It may be tuned during planning without
  changing this spec's intent.
- Contacts in the file carry the stored time to the second. A contact's identity on the site is its
  station, worked callsign, time to the second, band and mode, all of which the file carries, so a
  re-upload matches every contact (FR-006). Planning confirms that a merge re-upload leaves custom
  values and other stored details unchanged.
- Contacts are written in the time order the site stores them in. Contacts with the same time are
  ordered in a fixed way so repeated downloads give the same file.
- The existing per-entrant rate-limit records and daily guards are reused rather than adding a new
  kind of limit.
- Organisers can switch downloads off for everyone, not for one entrant. Stopping one entrant is
  already possible through existing organiser tools.

## Decided in planning (2026-12-15)

- **The ADIF writer lives in radio-kit** (owner), next to its ADIF reader, tested by reading back its
  own output. It ships in the kit's next tag (0.10.0, or 0.11.0 if 0.10.0 is tagged first), which
  the owner approves before it is tagged.
