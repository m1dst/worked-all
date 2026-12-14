# Feature Specification: QRZ Logbook Sync

**Feature Branch**: `032-qrz-logbook-sync`

**Created**: 2026-12-13 (from the owner's draft of 2026-12-12, first numbered 028)

**Status**: Draft

**Input**: User description: "Members should be able to pull their contacts from their QRZ.com
logbook instead of exporting and uploading an ADIF file each time. Members can choose to let the
site keep their key and pull new contacts every day, or keep the key in their own browser and
press a button to pull. A member with several callsigns may have one logbook or several, so they
can add more than one key."

## Background

Today a member gets contacts onto the site by exporting an ADIF file from their logger and uploading
it (005). The file is read in the member's browser first, so they see what it adds to each open
scheme before anything is sent. The browser then sends the parsed contacts in batches through the
import protocol (`POST /api/v1/imports`), and each contact's fingerprint stops it counting twice.
Contacts made under an entrant's approved aliases (004 US5) count for that entrant.

Many members already keep their log on QRZ.com, often synced there automatically by their logger.
QRZ's Logbook API lets a program fetch a logbook's contacts as ADIF using that logbook's access
key. Fetching needs a paid QRZ subscription (XML level or higher), so this feature is for the
members who have one. QRZ has **one key per logbook**: there is no OAuth, no read-only key, no way
to make a second key for one app, and no push notification. The key gives **full read and write
access** to the logbook (insert, delete and fetch), and the member's other logging apps use the same
key, so the site must treat it like a password. Contacts can be fetched in pages (`MAX:250`)
starting after the last logbook record already seen (`AFTERLOGID`), so after the first fetch only
new contacts are downloaded. Each record carries a QRZ log id (`app_qrzlog_logid`) that stays the
same when the record is edited. `MODSINCE:YYYY-MM-DD` returns records changed since a date,
`BETWEEN:start+end` limits by contact date, and `TYPE:LOGIDS` returns only the log ids, not the
contacts. QRZ requires each request to send an identifiable User-Agent.

A member with several callsigns may keep them all in one QRZ logbook, or keep one logbook per
callsign. Either way, each record carries the station callsign it was made under
(`STATION_CALLSIGN`, or `OPERATOR` when that is missing).

The site's principles apply: the Free plan only (10 ms CPU per request or cron run, 50 outgoing
requests per request), the least personal data possible, no request to an outside service when a
page loads, and every change audited.

Club Log is out of scope here (see Out of scope).

## Clarifications

### Session 2026-12-12

- Q: Does the site keep the member's QRZ key? → A: The member chooses, per key. **Kept on the site**
  (encrypted), and the site pulls new contacts automatically once a day. Or **kept on this device
  only** (in the browser), and the member presses a button to pull; the site never stores it.
- Q: What about members with several callsigns? → A: A member can add several keys, one per QRZ
  logbook, each optionally labelled with the callsign (registered or alias) it is for. Every key is
  pulled, and each contact is matched to the member's callsigns by the station callsign on the
  record. One logbook holding all their callsigns needs only one key.
- Q: Is the daily sync in the first release? → A: Yes, as an opt-in.
- Q: Where does the first pull start, and how does the site know where it got to? → A: The first
  pull of a key starts at the earliest start date of the schemes currently open (`BETWEEN`), so old
  contacts that can't count aren't fetched. After that the site keeps the highest QRZ log id it has
  pulled for that key, not the latest contact date, because a member may log an old contact late
  and a date marker would miss it.
- Q: What happens when a member edits or deletes a contact on QRZ after it was pulled? → A: The
  site remembers which QRZ record each pulled contact came from. Every pull also asks for records
  changed since the last pull (`MODSINCE`) and replaces the old version of each with the new one.
  Deletions are found by comparing the logbook's list of log ids (`TYPE:LOGIDS`) with the ones the
  site holds, and contacts whose record has gone are removed.
- Q: How many keys can one member add? → A: No more than the callsigns they hold on the site: their
  registered callsign plus each approved alias. So a member with no aliases has one key, and a
  member with two approved aliases can have up to three. Each key is for one of those callsigns,
  and no two of a member's keys can be for the same callsign.
- Q: When does the daily pull happen? → A: Spread across the whole day, not at one time or in an
  evening window. Each stored key gets its own "next due" time, picked at random when the key is
  saved, and is booked again about 24 hours later after each pull. The existing five-minute
  scheduled job pulls whichever keys are overdue. Runs with nothing due do nothing, so there is no
  window to size and no backlog to catch up: 288 runs a day, and anything a run can't finish rolls
  into the next one.
- Q: Should a run fetch as many logbooks as it can and process them afterwards? → A: Each run
  fetches the next few overdue keys at the same time (waiting on QRZ costs no CPU time) and then
  processes the replies until its CPU budget is used. What limits a run is the CPU time to read and
  score the contacts, not fetching, so fetching far ahead wouldn't make pulls finish sooner. Raw
  replies MUST NOT be kept between runs (the site stores no raw ADIF); a reply that can't be
  processed in the run is dropped and fetched again next run, which costs one more request to QRZ.

### Session 2026-12-13 (from /speckit-analyze)

- Q: An edit that changes a contact's fingerprint: removed at once, or set aside and re-scored? → A:
  Set aside as a whole-log replace does (005), with the member's open entries re-scored at the next
  scheduled run. For those few minutes the old credits can still show (FR-008c, US4-2).
- Q: Is any part of a device-only key kept on the site? → A: Only the salted hash. The last four
  characters shown for a device key come from the browser's own copy (FR-003).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pull my contacts with a button (Priority: P1)

On the upload page, a signed-in member chooses "Pull from QRZ" instead of choosing a file. The first
time, they add their QRZ logbook key (with a short note on where to find it on QRZ.com) and choose
"Keep on this device only". They press Pull. The site fetches their new contacts from QRZ and shows
the same preview a file upload shows: what will count in each open scheme. They confirm, and the
contacts are sent just like an uploaded file. Next time, they just press Pull.

**Why this priority**: It removes the export-and-upload step for every member who logs to QRZ,
without the site holding their key, and it reuses the existing preview, scoring and import pipeline.

**Independent Test**: with a recorded QRZ reply served by a stub, pull as a synthetic member, check
the preview matches an upload of the same contacts as an ADIF file, confirm, and check the
leaderboard changes identically. Check the key appears nowhere in the database or logs.

**Acceptance Scenarios**:

1. **Given** a device-only key, **When** the member presses Pull, **Then** the browser sends the key
   with that one request through the site's relay, sees QRZ's reply, and shows the upload preview;
   nothing is stored on the site until they confirm, and the key is never stored on the site.
2. **Given** the member confirms, **When** the contacts are sent, **Then** the result is the same as
   uploading the same contacts in an ADIF file (same credits, same fingerprints).
3. **Given** an earlier pull on this device, **When** they press Pull again, **Then** only records
   after the highest QRZ log id seen for that key are requested.
4. **Given** a logbook larger than one page, **When** it is pulled, **Then** pages are requested one
   after another until a short page arrives, with progress shown, and the member can stop.
5. **Given** the member wants to start again, **When** they choose "Pull my whole log", **Then**
   every record since the earliest open scheme's start is fetched and the preview offers the usual
   replace option (005).
6. **Given** the browser can't keep the key (private window, storage blocked), **When** they pull,
   **Then** pulling still works with the key typed in, and they're told it won't be remembered.
7. **Given** a device-only key, **When** the member chooses "Remove" or signs out, **Then** the key
   and its pull position are removed from the device.

---

### User Story 2 - Let the site pull every day (Priority: P1)

On their account page, a member adds a QRZ key and chooses "Keep on the site and pull every
day". From then on the site fetches their new contacts once a day, at that key's own time, scores them and adds
them, and their account page lists what each pull added. They can press "Pull now" at any time, and
turn it off, which deletes the key from the site.

**Why this priority**: The owner wants contacts to arrive without the member doing anything.

**Independent Test**: store a key for a synthetic member against a QRZ stub, add two records to the
stub, run the scheduled job, and check exactly those two contacts are added and listed on the
account page, with credits identical to uploading them as a file.

**Acceptance Scenarios**:

1. **Given** a stored key, **When** its daily time comes round and the next scheduled run reaches it, **Then** only records after its
   saved position are fetched, parsed, scored and recorded, and the position moves on.
2. **Given** a stored key, **When** the member views their account page, **Then** they see when it
   was last pulled, how many contacts it added, and any problem, but never the key itself (at most
   its last four characters).
3. **Given** a stored key that QRZ refuses (wrong key, lapsed subscription), **When** the job runs,
   **Then** pulls stop for that key and the account page asks the member to enter it again; the
   job doesn't keep retrying it.
4. **Given** QRZ is down or limits the site, **When** the job runs, **Then** it tries that key again
   at its next daily time (and backs off if it keeps failing), and the account page says the last pull failed.
5. **Given** uploads are closed, or the day's allowance is used up (`uploadsOpen`), **When** the job
   runs, **Then** it waits and doesn't move any key's position.
6. **Given** the member turns sync off or deletes their account (004), **Then** the stored key is
   deleted at once.

---

### User Story 3 - Several callsigns, one or many logbooks (Priority: P1)

A member with an approved alias (for example, an old callsign or a club callsign they operate)
adds either one key for a logbook holding all their callsigns, or one key per logbook, each
labelled with its callsign. Every key is pulled, and each contact counts under the callsign it was
made with.

**Why this priority**: Aliases already exist (004), and QRZ makes many members keep a logbook per
callsign.

**Independent Test**: give a synthetic member a registered callsign and an approved alias; (a) one
stub logbook with records under both callsigns and one key; (b) two stub logbooks with two keys.
Check both give identical credits, and that a record made under a callsign the member doesn't hold
is not counted.

**Acceptance Scenarios**:

1. **Given** one key for a logbook with records under the member's callsign and alias, **When** it
   is pulled, **Then** both callsigns' contacts count for the member.
2. **Given** two keys, one per logbook, **When** both are pulled, **Then** each keeps its own pull
   position, and both callsigns' contacts count.
3. **Given** two logbooks that both hold the same contact, **When** both are pulled, **Then** it
   counts once (fingerprints).
4. **Given** a record made under a callsign the member doesn't hold (registered or approved alias),
   **When** it is pulled, **Then** it is skipped and shown as "not one of your callsigns", as a file
   upload does today.
5. **Given** a key for an alias that is later revoked, **When** the alias is revoked, **Then** the key
   is paused (and a stored key is deleted after 30 days if not moved), its records under that
   callsign stop counting, and the account page asks the member to move the key to another of their
   callsigns that has no key, or remove it.
6. **Given** a member who already has one key per callsign they hold, **When** they try to add
   another, **Then** it is refused, and the page says they can request an alias for another callsign
   (004) or replace an existing key.
7. **Given** a member mixing choices, **When** they add keys, **Then** each key can be device-only
   or kept on the site, independently.

---

### User Story 4 - Edits and deletions on QRZ follow through (Priority: P2)

A member corrects a contact on QRZ (a wrong band, a mistyped callsign), or deletes one. At the next
pull, button or daily, the site replaces or removes its copy and re-scores, without the member
uploading a whole log.

**Why this priority**: Without it, the site and QRZ drift apart and the only fix is a whole-log
replace. It isn't P1 because "Pull my whole log" with replace (US1 scenario 5) covers it meanwhile.

**Independent Test**: pull a stub logbook; change one record's band and delete another in the stub;
pull again and check the changed contact now credits the new band, the old credit is gone, the
deleted contact no longer counts, and standings match an upload of the stub's current contacts.

**Acceptance Scenarios**:

1. **Given** a pulled contact edited on QRZ, **When** the next pull runs, **Then** it is fetched by
   `MODSINCE` (from the day before the last pull, so nothing on the boundary day is missed), and the
   old contact is replaced by the new one with the same QRZ log id, and the member's open entries
   are re-scored.
2. **Given** an edit that changes the fields the fingerprint is made from (callsign, time, band,
   mode), **When** it is replaced, **Then** the old fingerprint's contact is set aside and its
   credits are gone after the re-score (the next scheduled run), so the contact never counts twice
   once that run is done.
3. **Given** a record re-fetched by `MODSINCE` but unchanged, **When** it is processed, **Then** nothing
   is written (no row written to the database).
4. **Given** a pulled contact deleted on QRZ, **When** the deletion check runs (once a week for stored
   keys, and on "Pull my whole log" or "Check for deletions" for device-only keys), **Then** the
   contact is removed and the member's open entries are re-scored.
5. **Given** a device-only pull, **When** edits or deletions are found, **Then** the preview lists them
   ("2 contacts changed, 1 removed") before the member confirms.
6. **Given** a scheme that has closed for uploads or been published, **When** a contact in it is
   edited or deleted on QRZ, **Then** that scheme's results don't change (as with uploads today);
   only open schemes are affected.

### Edge Cases

- A QRZ record with no callsign, date or band: skipped and counted as "couldn't be read", as in a
  file upload.
- A record with no `STATION_CALLSIGN` or `OPERATOR`: counted under the callsign the key is for.
- A huge first pull of a stored key: split across runs, a page at a time within
  the CPU limit, carrying on the next run until done.
- The same key added twice, or added by two different members: refused (the site compares a salted
  hash of the key, never the key itself); the second member is told the logbook is already linked.
- QRZ changes its reply format or returns an error page: a plain message, nothing recorded, and the
  reply isn't shown raw.
- A contact the member also uploaded in a file (so it has no QRZ log id) and then pulled: the
  fingerprint matches, so it counts once, and the site records its QRZ log id from then on.
- A contact edited on QRZ to a callsign the member doesn't hold: the old version is removed and
  the new one is skipped as "not one of your callsigns".
- A huge logbook's id list for the deletion check: fetched and compared a page at a time within
  the CPU limit.

## Requirements *(mandatory)*

### Functional Requirements

**Keys**

- **FR-001**: A signed-in member MUST be able to add and remove QRZ logbook keys, each for one of the
  callsigns they hold (their registered callsign or an approved alias), at most one key per
  callsign. So a member can have no more keys than they have callsigns on the site. A key for one
  callsign MAY still bring in contacts under the member's other callsigns (one logbook for all).
- **FR-002**: For each key the member MUST choose where it is kept: on this device only, or on the
  site with a daily pull. The page MUST say plainly what each means, that QRZ's key can also
  change the logbook but the site only ever reads with it, and that a QRZ subscription is needed.
- **FR-003**: A device-only key MUST NOT be stored on the site in any form except a salted hash used
  only to spot duplicates (edge cases). The browser MAY keep it in local storage and MUST remove it
  on "Remove" or sign-out.
- **FR-004**: A key kept on the site MUST be stored encrypted (AES-GCM) with a key held only as a
  Worker secret, never in the database or the repository. It MUST be decrypted only inside the
  request or job that calls QRZ, and MUST never be returned to any browser, organiser view, export
  (004 export) or log.
- **FR-005**: Turning sync off, removing the key or deleting the account MUST delete a stored key at
  once. Rotating the Worker secret MUST be possible with `npm run admin` (re-encrypting every key).

**Fetching**

- **FR-006**: Every pull MUST request only records after the highest QRZ log id saved for that key
  (`AFTERLOGID`); a whole-log pull MUST be available on request. Pulls in the browser MUST use pages
  of 250 (`MAX:250`, QRZ's suggested size). The scheduled job MUST use pages of `RECORDS_PER_BATCH`
  (125), so each page is one upload batch: FREE_TIER_BUDGET.md measured a cold server batch of 250
  at about 9 ms against the 10 ms limit, and 125 at 5–6 ms cold and 4 ms warm. Parsing QRZ's ADIF
  is extra work that browser uploads don't put on the Worker, so it MUST be measured with
  `npm run bench`, and the page size lowered if a cold page of 125 plus parsing exceeds 8 ms.
- **FR-007**: Each contact MUST be matched to the member by its station callsign (`STATION_CALLSIGN`,
  else `OPERATOR`) against their registered callsign and approved aliases, exactly as a file upload
  does; records under other callsigns MUST NOT count.
- **FR-008**: Pulled contacts MUST produce identical credits to the same contacts uploaded in a file.
- **FR-008f**: As with file uploads (005), only contacts that could count in a scheme open to the
  member MUST be stored; every other pulled record MUST be dropped at once, in the browser for
  device-only pulls and in the scheduled run for stored keys, and MUST NOT be kept anywhere. The
  site MAY keep only each dropped record's QRZ log id range, as the pull position (FR-006). A
  contact set aside by an edit or deletion (FR-008c, FR-008d) is kept as a replace keeps one (005):
  it no longer counts, and uploading or pulling it again brings it back.
- **FR-008a**: The first pull of a key MUST start at the earliest start date of the schemes open for
  uploads (`BETWEEN`); later pulls MUST use the saved highest QRZ log id (`AFTERLOGID`), never a
  contact date.
- **FR-008b**: The site MUST remember, for each contact pulled from QRZ, the link and the QRZ log id it
  came from.
- **FR-008c**: Every pull after the first MUST also fetch records changed since the day before the
  last pull (`MODSINCE`). A changed record MUST replace the contact with the same QRZ log id. If its
  fingerprint changed, the old contact MUST be set aside the way a whole-log replace sets contacts
  aside (005), and the member's open entries MUST be re-scored. The old contact's credits are gone
  once that re-score has run (the next scheduled run, within minutes), and from then on the contact
  never counts twice. An unchanged record MUST write nothing.
- **FR-008d**: The site MUST find contacts deleted on QRZ by comparing the logbook's log ids
  (`TYPE:LOGIDS`) with those it holds for the link: weekly for stored keys, and on request for
  device-only keys. Contacts whose record has gone MUST be removed.
- **FR-008e**: Edits and removals MUST re-score only the member's entries in schemes open for uploads,
  and MUST be recorded in the audit log and shown on the account page (stored keys) or in the
  preview (device-only keys).
- **FR-009**: Errors from QRZ (bad key, no subscription, rate limit, outage, unexpected reply) MUST
  each give the member a plain message and record nothing.

**The relay (device-only keys)**

- **FR-010**: The Worker MUST offer one relay endpoint that forwards a fetch to QRZ's Logbook API and
  returns QRZ's reply to the browser. It MUST only call QRZ's documented address and only the
  `FETCH` action; the browser parses, previews and sends the contacts through the import protocol.
- **FR-011**: The relay MUST require a signed-in session, pass the site's same-origin checks, be
  rate-limited per member (`consumeLimit`), and make exactly one outgoing request per call.

**The daily pull (keys kept on the site)**

- **FR-012**: Each stored key MUST have a "next due" time, picked at random across the 24 hours when the
  key is saved, and set about 24 hours on after each pull. The weekly deletion check (FR-008d) MUST
  be spread the same way.
- **FR-012a**: The existing five-minute scheduled job MUST, on every run, take the overdue keys,
  oldest due first, fetch a page for the first few at the same time (at most a fixed number of
  requests per run, well within the 50-request limit), then parse, score and record pages one at a
  time, saving each key's new position, until the run's CPU budget is used (as the reference-data
  jobs do, 020). A key not finished in one run MUST carry on in the next, from its saved position.
- **FR-012b**: A run with nothing due MUST make no request to QRZ and write nothing.
- **FR-012c**: QRZ replies MUST NOT be stored between runs; a fetched page not processed in its run is
  fetched again in the next.
- **FR-012d**: `npm run doctor` and the daily GitHub notice (015) MUST report when keys are more than a
  few hours overdue, which means pulls aren't keeping up.
- **FR-013**: Contacts recorded by the job MUST go through the same scoring and import store as an
  upload, as an import batch marked as from QRZ, so they show in the member's upload history.
- **FR-014**: The job MUST stop pulling a key that QRZ refuses until the member enters it again, and
  MUST respect `uploadsOpen` and the daily allowance.
- **FR-015**: "Pull now" for a stored key MUST run the same steps on request, rate-limited per member.

**Both**

- **FR-016**: Every request to QRZ MUST send an identifiable User-Agent naming the application, its
  version and the club's installation (e.g. `WorkedAll/<version> (<club callsign>)`), within 128
  characters.
- **FR-017**: Adding, removing and changing where a key is kept, every pull and its outcome (record
  count, contacts added, error) MUST be recorded in the audit log, without the key.
- **FR-018**: The daily GitHub notice (015) MUST mention stored keys that QRZ has refused for more than
  a week, by count only.

### Key Entities

- **QRZ link**: member, the callsign it is for (unique per member), where the key is kept (device or site), the
  encrypted key (site only), a salted hash of the key, the highest QRZ log id pulled, last pull time
  and outcome, and whether it is paused because QRZ refused it.
- **QRZ record link**: link, QRZ log id, and the contact (member and fingerprint) it produced. One
  row per stored contact (not per pulled record), kept only while the contact and the link exist (counted in
  FREE_TIER_BUDGET.md, as each row written counts against the daily allowance).
- **Device key** (browser only): the key and its pull position, per member, link and device.
- **Pull**: link, time, trigger (button, daily, pull now), records fetched, contacts added, outcome.
  Recorded as an import batch (005) plus an audit entry.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member with a QRZ subscription gets their contacts onto the site without exporting
  a file, in under a minute for a typical log.
- **SC-002**: For the same contacts, a QRZ pull (button or daily) and an ADIF upload give identical
  credits and standings (golden test), including contacts under an alias.
- **SC-003**: A pull with no new contacts makes one request to QRZ and records nothing.
- **SC-004**: No relay call and no scheduled run exceeds the Free plan's CPU limit (measured as in
  FREE_TIER_BUDGET.md), and a club of 100 members with stored keys has every key pulled within an
  hour of its due time on a normal day.
- **SC-005**: A device-only key never appears in the site's database, logs or audit records, and a
  stored key appears only encrypted (a test searches them after each kind of pull).
- **SC-006**: After an edit or a deletion on QRZ and one pull (or deletion check), the member's
  standings match an upload of their logbook's current contacts (golden test).

## Assumptions

- QRZ's Logbook API keeps the `FETCH` action, the `MAX`/`AFTERLOGID` options and the ADIF reply as
  documented at <https://www.qrz.com/docs/logbook/QRZLogbookAPI.html> and
  <https://qrz.com/docs/logbook30/api>.
- QRZ's API can't be called from a browser on another site, so device-only keys need the relay. If
  QRZ allows it, the browser can call QRZ directly and the relay can be dropped.
- Members who don't use QRZ keep uploading files as today; nothing about uploads changes.

## Out of scope

- **Club Log.** Its download returns the member's whole log each time, and it needs the member's
  email address and an app password (plus a developer key from Club Log). That conflicts with the
  site's no-email principle and costs more of the allowance. Revisit as its own feature.
- Writing to QRZ, and LoTW or QSL confirmation: the site only reads, and scores stay on the honour
  system.
