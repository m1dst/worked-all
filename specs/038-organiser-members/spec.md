# Feature Specification: Organisers manage registered members

**Feature Branch**: `038-organiser-members`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "There doesn't appear for an Organiser to see all the people
registered on the site and remove them (including their data)" (owner, 2026-12-23). Offered a
members page, a page per member, suspend and restore, delete with a typed confirmation, and
safeguards for organisers' own accounts, the owner said "yes, write spec 038" (owner, 2026-12-23).

## Background

Everything in this feature already exists on the command line (feature 004, user story 6):
`entrants list`, `entrants show`, `entrants suspend`, `entrants restore` and
`entrants delete <CALL> --confirm <CALL>`. A member can also delete their own account in the site.
Feature 024 brought organisers into the site but limited it to approvals and contests, so an
organiser who isn't at the command line can't see who has registered or remove anyone. The members
list on the activity dashboard (030) leaves out suspended and deleted accounts and has no actions.

### What deleting an account does today (unchanged by this feature)

Deleting an account removes the member's sign-in keys, sessions, photos, Bingo cards, QRZ links and
records, activity summary, waiting alias requests and organiser role. It revokes their approved
aliases, withdraws their entries in contests that aren't final, and asks for those contests to be
rescored without their contacts. Final results stay as published (constitution V). The callsign
stays reserved as "deleted" and can't be registered again by someone else (constitution VII); only
an organiser's recovery code brings it back. This feature puts the same deletion in the site: it
doesn't change what deletion removes.

### What a member's record holds

An account holds a callsign and nothing personal: no name, email or address (constitution VII).
The members page therefore lists callsigns, not names.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An organiser sees everyone who has registered (Priority: P1)

A committee member is asked "is G4ABC signed up?" They open the organiser area and choose
Accounts. They see every account: callsign, status (active, suspended or deleted), when it
registered and when it was last seen signed in. They type "G4A" to narrow the list, or choose
"Suspended" to see only suspended accounts.

**Why this priority**: the owner's first complaint is that organisers can't see who has registered.
Every other story starts from this list.

**Independent Test**: on a local installation with active, suspended and deleted accounts, sign in
as an organiser, open Accounts, and check that every account appears with the right status and
dates, that search and the status filter narrow the list, and that a non-organiser can't open it.

**Acceptance Scenarios**:

1. **Given** accounts in all three statuses, **When** an organiser opens Accounts, **Then** every
   account is listed with its callsign, status, registration date and last-seen date, newest
   registration first.
2. **Given** the list, **When** the organiser types part of a callsign, **Then** only callsigns
   containing that text are shown (case ignored); an approved alias matches its account too.
3. **Given** the list, **When** the organiser chooses a status, **Then** only accounts in that
   status are shown, with the count for each status visible.
4. **Given** an account that is an organiser, **When** it is listed, **Then** it is marked as an
   organiser.
5. **Given** a signed-in member who isn't an organiser, **When** they open the Accounts address,
   **Then** they get the same plain "not available" page as other organiser pages.

---

### User Story 2 - An organiser looks at one member (Priority: P1)

From the list the organiser opens G4ABC. They see the account's status and registration date, how
many devices are signed in and when it was last seen, its aliases (approved, revoked and waiting
requests), its entries in each contest with group and status, its uploads (when, how many contacts
received and accepted), and the history of organiser actions on the account (suspended, restored,
recovery codes issued), each with who did it, when and why.

**Why this priority**: an organiser has to see what an account holds before they suspend or
delete it.

**Independent Test**: open a member with entries, aliases and uploads and compare each section with
`entrants show` for the same callsign.

**Acceptance Scenarios**:

1. **Given** a member with entries, aliases and uploads, **When** an organiser opens their page,
   **Then** it shows the same entries, aliases, alias requests and sign-in summary as
   `entrants show`, plus their uploads.
2. **Given** a deleted account, **When** an organiser opens its page, **Then** it says the account
   was deleted, when, by whom (the member or an organiser) and why, and that the callsign is
   reserved; it offers the existing recovery-code action to restore it.
3. **Given** a member page, **When** it is shown, **Then** it shows no key, token, verifier or
   QRZ key, and none of the member's uploaded log files.

---

### User Story 3 - An organiser suspends and restores an account (Priority: P2)

An entrant's uploads look like abuse. The organiser suspends the account with the reason "logs
under review". The member is signed out everywhere and can't sign in, recover or upload. The
member's standings don't change. A week later the organiser restores the account with a reason.

**Why this priority**: suspension is the safe first step, short of deletion, and can be undone.

**Independent Test**: suspend an account in the site, then check that its sessions end, that sign-in
is refused, that the audit row and notice exist, and that the command line shows it suspended.
Restore it and check the same.

**Acceptance Scenarios**:

1. **Given** an active account that isn't an organiser, **When** an organiser suspends it with a
   reason, **Then** it becomes suspended, every session ends at once, the change is audited, and
   every organiser is notified.
2. **Given** a suspended account, **When** an organiser restores it with a reason, **Then** it
   becomes active again and the member can sign in with their existing key.
3. **Given** no reason, **When** the organiser tries either action, **Then** the site refuses until
   a reason is given.
4. **Given** an account that is already suspended (or active), **When** an organiser tries to
   suspend (or restore) it, **Then** the site says so and changes nothing.

---

### User Story 4 - An organiser deletes an account and its data (Priority: P1)

A member writes to the committee asking for their account and data to be removed, but can't
sign in to do it themselves. The organiser opens their page and chooses Delete. The site explains
what will go: their sign-in, photos, Bingo cards, QRZ links, aliases, and their entries in the
contests still open or being judged, which will be rescored without them. It names those contests,
says that final results stay as published, and says the callsign stays reserved. The organiser
types the callsign and a reason and confirms. The account is deleted; every organiser is told.

**Why this priority**: this is the second half of the owner's request ("remove them (including
their data)").

**Independent Test**: delete an account with entries in an open contest and a final contest. Check
that the result matches `entrants delete` for an identical account: the same rows are removed, the
open contest is rescored without them, the final results are unchanged, the callsign is refused at
registration, and the audit row and notice exist.

**Acceptance Scenarios**:

1. **Given** an account that isn't an organiser, **When** an organiser chooses Delete, **Then**
   the confirmation lists what will be removed, which contests will be rescored, that final
   results stay, and that the callsign stays reserved.
2. **Given** the confirmation, **When** the typed callsign doesn't match the account (case
   ignored) or no reason is given, **Then** the delete can't be confirmed.
3. **Given** a confirmed delete, **When** it completes, **Then** the account is deleted exactly as
   `entrants delete` deletes it, the action is audited with the organiser, time and reason, and
   every organiser is notified in the same way as an organiser grant.
4. **Given** a deleted account, **When** anyone tries to register that callsign, **Then**
   registration is refused as it is today.
5. **Given** a deleted account, **When** an organiser issues a recovery code for it, **Then** it
   is restored as it is today (this feature doesn't change recovery).

---

### User Story 5 - Organisers' own accounts are protected (Priority: P1)

An organiser can't remove the committee by accident or on purpose from this page. They can't
suspend or delete their own account here. They can't suspend or delete another organiser's
account until that person's organiser role has been removed, which feature 024 already audits,
notifies and guards (it never removes the last organiser).

**Why this priority**: without it, one organiser could lock every other organiser out, or the site
could be left with no organiser.

**Independent Test**: as an organiser, try to suspend and delete your own account and another
organiser's account; each is refused with the step to take. Remove the other organiser's role,
then the suspend and delete work.

**Acceptance Scenarios**:

1. **Given** an organiser on their own member page, **When** it is shown, **Then** suspend and
   delete aren't offered; the page points to their own account settings to delete their account.
2. **Given** another organiser's member page, **When** it is shown, **Then** suspend and delete
   aren't offered, and the page says the organiser role must be removed first, linking to it.
3. **Given** a request to suspend or delete an organiser's account that reaches the server anyway
   (an old page, a second tab), **When** it arrives, **Then** it is refused and nothing changes.
4. **Given** the only organiser, **When** they use this page, **Then** no action on this page can
   leave the site without an organiser.

---

### Edge Cases

- **Two organisers at once:** two organisers act on the same account. The first wins; the second
  is told what happened, by whom, and nothing else changes.
- **The account changed after the page loaded:** the member was made an organiser, or deleted
  their own account, after the organiser opened the page. The server checks the current state
  when the action arrives and refuses with the reason.
- **The member is signed in:** a suspended or deleted member's next request is refused; they
  aren't left signed in until a session expires.
- **A member in the middle of an upload:** an upload still being received when the account is
  suspended or deleted doesn't complete.
- **An account with nothing:** a member who registered but never entered or uploaded has a page
  with empty sections, and can be deleted the same way.
- **Many accounts:** the list stays usable with a few thousand accounts: it is shown a page at a
  time, and search covers every account, not only the page shown.
- **Unknown last sign-in:** an account whose sessions have all expired and been cleared shows
  "not known" for last seen, not a wrong date.
- **The command line:** an account suspended, restored or deleted on the command line looks the
  same in the site as one changed in the site, and every organiser is notified in both cases.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The organiser area MUST have an Accounts page, reachable only by organisers, that
  lists every account in every status, with callsign, status, registration date, last-seen date
  and whether it is an organiser.
- **FR-002**: The Accounts page MUST let an organiser search by part of a callsign or approved
  alias (case ignored) and filter by status, and MUST show how many accounts are in each status.
- **FR-003**: The Accounts page MUST show the list a page at a time, with search and filters
  applied across every account.
- **FR-004**: Each account MUST have a member page showing its status, registration date, sign-in
  summary (devices signed in, last seen), aliases and alias requests, entries in each contest
  (group, declarations, status), uploads (when, source, contacts received and accepted), and the
  history of organiser actions on the account, each with actor, time and reason.
- **FR-005**: The member page MUST NOT show keys, tokens, verifiers, QRZ keys or uploaded log files.
- **FR-006**: An organiser MUST be able to suspend an active account and restore a suspended one,
  each with a reason. Suspension MUST have the same effect as `entrants suspend`: every session
  ends at once, and sign-in, recovery and uploads are refused until it is restored; standings are
  unchanged.
- **FR-007**: An organiser MUST be able to delete an account that isn't already deleted, with the
  same effect as `entrants delete`. The site MUST NOT change what deletion removes or keeps.
- **FR-008**: Before a delete is confirmed, the site MUST show what will be removed, name the
  contests that will be rescored, and say that final results stay and that the callsign stays
  reserved.
- **FR-009**: A delete MUST need the account's callsign typed exactly (case ignored) and a reason;
  suspend and restore MUST need a reason. Reasons follow the same length limits as elsewhere in
  the organiser area.
- **FR-010**: Every suspend, restore and delete, in the site or on the command line, MUST be
  audited with the actor, time, target and reason, and MUST notify every organiser in the same way
  as an organiser grant (feature 024).
- **FR-011**: An organiser MUST NOT be able to suspend or delete their own account from the
  Accounts page; their member page MUST point to the existing self-delete in their account settings.
- **FR-012**: The site MUST refuse to suspend or delete the account of anyone who is an organiser
  when the request arrives, and MUST say that the organiser role must be removed first.
- **FR-013**: No action on the Accounts page may leave the site without an organiser. (This follows
  from FR-011 and FR-012, with 024's guard on removing the last organiser.)
- **FR-014**: A deleted account's member page MUST offer the existing recovery-code action to
  restore it; this feature MUST NOT add another way to restore a deleted account.
- **FR-015**: Every action MUST check the account's current state when it arrives. An action
  that no longer applies (already suspended, already deleted, now an organiser) MUST be refused
  with what changed, and change nothing.
- **FR-016**: The organiser area's link to Accounts MUST appear alongside its other sections, and
  the pages MUST meet the site's accessibility and layout standards (constitution IX).
- **FR-017**: Every command-line entrant command MUST keep working unchanged, apart from the
  organiser notice that FR-010 adds.

### Key Entities

- **Account**: a registered callsign, with status (active, suspended, deleted), registration date
  and whether it is an organiser. It holds no personal details.
- **Member page**: one account's entries, aliases, alias requests, uploads, sign-in summary and
  organiser-action history, read from data the account already holds.
- **Organiser action**: a suspend, restore or delete, with actor, time, target and reason, recorded
  in the audit log and announced to every organiser.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An organiser can find any registered callsign and open its member page in under
  30 seconds, without the command line.
- **SC-002**: An organiser can delete an account, from opening Accounts to the confirmation that it
  is done, in under 2 minutes.
- **SC-003**: For the same account, deleting it in the site and with `entrants delete` leave
  identical data: the same rows removed, kept and changed, and the same contests queued for
  rescoring.
- **SC-004**: A suspended or deleted member's very next request after the action is treated as
  signed out.
- **SC-005**: In testing, no sequence of actions on the Accounts page leaves the site with no
  organiser, and no organiser account is suspended or deleted from it.
- **SC-006**: Every suspend, restore and delete, in the site or on the command line, has an audit
  row and an organiser notice, with none missing.
- **SC-007**: The Accounts page shows its first page in under 2 seconds with 5,000 accounts.

## Assumptions

- "Name" in the request is read as the callsign: accounts store no names, and constitution VII
  forbids adding them.
- The page is called Accounts, not Members, because the organiser area already uses "members" for
  the club membership sync and for Activity's Members page (plan research R1).
- Notifying every organiser covers suspend and restore as well as delete, since each changes what
  a member can do. The notice says what was done, to which callsign, by whom and why.
- The command line's suspend, restore and delete start sending the same organiser notice, so
  organisers see every change whichever way it was made (FR-010).
- Last seen comes from the account's sign-in sessions. Once they have expired and been cleared,
  it isn't known.
- Uploads are listed from the upload records the site already keeps, not from log files, which
  are never stored (constitution VII).
- Deletion keeps doing its heavy work (rescoring) in the scoring queue, not in the organiser's
  request (constitution I).
- Other entrant commands (correcting an entry's group or declarations, withdrawing or restoring an
  entry, the registration mode and allowlist) stay on the command line; they aren't part of this
  request.
- No data download of the members list is added; the activity dashboard's download (030) remains.
