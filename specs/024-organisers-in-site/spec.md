# Feature Specification: Organisers in the site

**Feature Branch**: `024-organisers-in-site`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Feature 024: Organisers in the site (owner decisions 2026-12-05). … (1) Scope: approvals AND contests … (2) Alerts: an "Organiser" link with a count of waiting items, plus email … (3) Granting: … any organiser can promote another registered entrant or remove an organiser from the site; safeguards … Security … Constraints …" (full text in the session record).

## Context

Every organiser task today is a command run by someone with access to the installation's
Cloudflare account and a copy of the code. That suits one technical owner, but not a committee: the
owner wants several people to manage Worked All from the website.

Things already waiting on organisers are reported by the season watch (feature 015), a daily
GitHub notice. On its first run (2026-12-05) it reported one waiting alias request.

The owner's decisions (2026-12-05):
- **Scope:** approvals and contests (not backups, the country file or installation set-up, which
  stay on the command line).
- **Alerts:** a count in the site, plus email.
- **Granting:** organisers can promote others in the site, with safeguards.

## Clarifications

### Session 2026-12-05

- Q: What may organisers do in the site? → A: approvals (alias requests, recovery codes, held
  members syncs, what needs attention) and contests (draft, publish, amend, judging to final
  results). Everything stays available on the command line.
- Q: How are organisers alerted? → A: a count on an "Organiser" link when signed in, and email. The
  owner accepts storing organisers' email addresses (organisers only, never entrants'). The GitHub
  notice continues.
- Q: Who can make someone an organiser? → A: any organiser, in the site, with safeguards; the
  first organiser is made on the command line, which can always add or remove organisers.
- Q: Finalising and correcting results rebuild a whole contest, which constitution I keeps out of
  website requests. How should they work? → A: they stay on the command line. The site takes a
  contest up to that point (moving it to judging, adjustments) and then shows what blocks
  finalising and the exact command to run.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An organiser deals with what's waiting (Priority: P1)

A committee member who is an organiser signs in with their usual access key. An "Organiser" link
in the header shows "2", meaning two things are waiting. They open it and see a list:
- an alias request ("M0ZZZ asks to link 2E0ZZZ");
- a held members sync ("the sheet would remove 14 members").

They approve the alias with a short reason, check the sync's list of removals and confirm it. Both
leave the list, and the audit trail records each, with their callsign and reason.

**Why this priority**: the most common organiser work, and what the owner can't delegate today.

**Independent Test**: on a local installation with synthetic data, create an alias request, a
held members sync and a recovery request. Sign in as an organiser and handle each from the site.
Check the outcome, and the audit row with the organiser's callsign and reason, are the same as the
command line produces.

**Acceptance Scenarios**:

1. **Given** an organiser is signed in, **When** something needs organisers, **Then** an
   "Organiser" link shows the number waiting; entrants who aren't organisers see no such link.
2. **Given** the organiser page, **When** it opens, **Then** it lists everything waiting, the same
   items the season watch reports, each with what it is, when it arrived, and the action to take.
3. **Given** a waiting alias request, **When** the organiser approves or rejects it with a reason,
   **Then** the outcome is exactly the command line's: the alias is linked or refused, and the
   entrant sees the result.
4. **Given** a held members sync, **When** the organiser views it, **Then** they see the counts and
   which callsigns would be added or removed, and can confirm or reject it with a reason.
5. **Given** an entrant who has lost their key and been checked by the club's usual means, **When**
   an organiser issues a recovery code for that callsign, **Then** the code is shown once, to that
   organiser, to pass on, and the audit trail records who issued it and why.
6. **Given** any organiser action, **When** it completes, **Then** the audit trail records the
   organiser's callsign, the time, the action, its target and the reason they gave.

---

### User Story 2 - An organiser runs a contest through its year (Priority: P1)

An organiser prepares next year's contest:
1. In the site, they paste or upload its rules file. The engine checks it and lists any problem
   with where it is, and the rules page it would publish is previewed.
2. They register it as a draft, then publish it, confirming first.
3. Mid-season they amend a rule. The site shows how the rules page changes, and asks for a reason.
4. After the season they move it into judging and make any adjustments. The page then shows what,
   if anything, blocks finalising, and the command the owner runs to publish the final results
   (finalising stays on the command line; constitution I).

**Why this priority**: the second half of the owner's chosen scope. It removes the need for
Cloudflare access to run a contest.

**Independent Test**: on a local installation, take a synthetic contest from a preset through
draft, publish, an amendment, judging and an adjustment using only the site. Then check the stored
contest, its rules revisions, adjustments and audit rows are identical to the same steps run on
the command line, and that finalising on the command line then works as before.

**Acceptance Scenarios**:

1. **Given** a rules file, **When** an organiser checks it in the site, **Then** every error and
   warning appears with its location and reason, exactly as the command line's check reports them,
   and nothing is stored.
2. **Given** a valid file, **When** the organiser previews it, **Then** they see the rules page as
   entrants will see it.
3. **Given** a valid file, **When** the organiser registers it as a draft, **Then** it is stored
   as a draft, visible to organisers only, and audited.
4. **Given** a draft, **When** the organiser publishes it, **Then** the site first asks them to
   confirm (naming the contest and its dates); once published it appears on the site and is
   audited.
5. **Given** a published, open or closed contest, **When** an organiser submits an amended file,
   **Then**:
   - the site shows what changes on the rules page;
   - the organiser must give a reason and confirm;
   - the amendment is recorded as a new rules revision with an audit row;
   - entrants see it in the contest's changelog.
6. **Given** a contest whose timed step is overdue (the scheduled job hasn't made it, for example
   closed to judging), **When** an organiser makes it now, **Then** it is the command line's
   `results advance`, refusing when nothing is due and saying when the next step is.
7. **Given** a contest in judging, **When** an organiser adds or undoes an adjustment with a
   reason, **Then** it has the command line's effect and audit row.
8. **Given** a contest in judging, **When** an organiser opens it, **Then** they see what blocks
   finalising (if anything) and the exact command to finalise; the site never finalises or
   corrects results itself.
9. **Given** a published contest's rules, **When** an organiser tries to edit them in place,
   **Then** the site offers only an amendment (published rules are frozen; constitution V).

---

### User Story 3 - Organisers hear when something needs them (Priority: P2)

An organiser adds their email address on their organiser page and confirms it. From then on, when
something new needs organisers, they get an email, at most one digest per day, saying what is
waiting and linking to the organiser page. They can remove their address at any time.

**Why this priority**: the owner chose email so that organisers needn't keep checking the site.

**Independent Test**: on a local installation with a test mail capture, give an organiser an
address and create two waiting items. Check one digest is sent listing both, then nothing more
until something new arrives. Remove the address and check no more mail goes to it.

**Acceptance Scenarios**:

1. **Given** an organiser, **When** they add an email address, **Then** it is stored for them only,
   shown only to organisers, and included in their data download; they can remove it.
2. **Given** an address, **When** something new needs organisers, **Then** the organisers with
   addresses get one digest listing the new items, at most once per day per organiser.
3. **Given** nothing new since the last digest, **When** the daily check runs, **Then** no email is
   sent.
4. **Given** sending fails (for example an address the mail service can't deliver to), **When**
   the check runs, **Then** the site records the failure for organisers to see, and nothing else
   breaks.
5. **Given** an email, **When** it is read, **Then** it holds counts and kinds of items and a link,
   not entrants' personal details beyond the callsigns involved.

---

### User Story 4 - Organisers manage who is an organiser (Priority: P2)

The owner makes the first organiser on the command line. That organiser then promotes two more
committee members from the organiser page: each must already be a registered entrant. Later one
steps down and is removed. Every change is audited, and every organiser is told, by a notice in the
site and by email where they have an address.

**Why this priority**: the owner chose in-site granting so the committee can manage itself.

**Independent Test**: on a local installation:
1. make an organiser on the command line;
2. promote and remove others in the site;
3. check the audit rows, the notices to every organiser, the last-organiser guard, and that the
   command line can still add or remove any organiser.

**Acceptance Scenarios**:

1. **Given** a registered entrant, **When** an organiser promotes them (confirming first, with a
   reason), **Then** they become an organiser, the change is audited, and every organiser is
   notified.
2. **Given** an organiser, **When** another organiser removes them, **Then** they lose organiser
   access at once (their next request is refused organiser pages), and everyone is notified.
3. **Given** only one organiser, **When** they try to remove themselves, **Then** the site refuses
   and says the command line can do it.
4. **Given** a callsign that isn't registered, **When** an organiser tries to promote it, **Then**
   the site refuses.
5. **Given** a compromised organiser's key, **When** the owner runs the command to remove that
   organiser, **Then** their access ends at once, whatever was done in the site.

---

### Edge Cases

- **Not an organiser:** an entrant who isn't an organiser opens an organiser address. They get a
  plain "not available" page; nothing about organiser data is revealed.
- **Two organisers at once:** two act on the same waiting item. The first wins; the second is told
  it was already dealt with, by whom.
- **A long-lived session:** an organiser removed while signed in loses access on their next
  request, not at the end of the session.
- **Large files:** an uploaded rules file over the engine's size limit is refused with the limit
  named.
- **Steps that aren't allowed yet:** an amendment or results step the contest's state doesn't
  allow is refused with the reason, as on the command line.
- **The entrant's own data:** an organiser's own entrant data (their contacts, entries) is
  unchanged by being an organiser; organisers don't score differently.
- **Email addresses:** an organiser gives an address the mail service hasn't verified. The site
  says it can't send to it yet and how the installation owner verifies it.
- **Data requests:** an organiser who deletes their account loses the role, and their email
  address is deleted.
- **The free plan's daily write limit:** when it's reached, organiser actions that write are
  refused with the same message entrants see; reading still works.

## Requirements *(mandatory)*

### Functional Requirements

**The role**

- **FR-001**: An organiser MUST be a registered entrant with an organiser role. Signing in is
  unchanged (the same access key).
- **FR-002**: The command line MUST be able to add and remove organisers and list them. This is
  how the first organiser is made, and it always works, whatever the site holds.
- **FR-003**: An organiser MUST be able to promote another registered entrant and remove an
  organiser from the site, confirming first and giving a reason.
- **FR-004**: The site MUST refuse to remove the last organiser, and refuse to promote a callsign
  that isn't a registered, active entrant.
- **FR-005**: Every grant and removal MUST be audited, and every organiser MUST be notified (in the
  site, and by email where they have an address).
- **FR-006**: Losing the role MUST take effect on the next request.

**Access and safety**

- **FR-007**: Organiser pages and actions MUST need a signed-in organiser. Others MUST get a
  refusal that reveals nothing.
- **FR-008**: Every organiser action that changes something MUST pass the site's existing
  protections for changes (origin checks, rate limits, the daily write allowance), and MUST ask
  for confirmation and a reason where the command line asks for a reason.
- **FR-009**: Publishing, amending, making an overdue step and granting MUST ask the organiser to confirm,
  naming what will happen.

**Approvals**

- **FR-010**: The organiser page MUST list everything waiting: the same items and wording as the
  organiser status report and the season watch. The header link MUST show the count.
- **FR-011**: Organisers MUST be able to approve or reject alias requests, issue a recovery code
  (shown once, to them), and confirm or reject a held members sync after seeing its additions and
  removals.
- **FR-012**: Each approval MUST have exactly the effect and audit record the command line's
  equivalent has (one implementation, used by both).

**Contests**

- **FR-013**: Organisers MUST be able to check a rules file (pasted or uploaded) and see every
  error and warning with its location and reason, without storing anything.
- **FR-014**: Organisers MUST be able to preview a valid file's rules page, register it as a draft,
  and publish a draft.
- **FR-015**: Organisers MUST be able to amend a published, open or closed contest. They see the
  change to the rules page and give a reason; the amendment becomes a new rules revision, shown in
  the changelog.
- **FR-016**: Organisers MUST be able to make a contest's overdue timed steps, and add or undo
  adjustments during judging, under the conditions the command line enforces. Finalising and
  correcting results MUST stay on the command line (constitution I); the site shows what blocks
  finalising and the command to run.
- **FR-017**: Contest actions MUST have exactly the effect and audit record of the command line's
  (one implementation).

**Email**

- **FR-018**: An organiser MAY add, change and remove their own email address. Addresses MUST be
  stored only for organisers, shown only to organisers, included in their data download, and
  deleted when they stop being organisers or delete their account.
- **FR-019**: When something new needs organisers, each organiser with an address MUST get at most
  one digest per day, listing the new items and linking to the organiser page. Nothing is sent when
  nothing is new.
- **FR-020**: Organiser-list changes MUST be emailed to every organiser with an address, promptly
  (not held for the digest).
- **FR-021**: Emails MUST use only the installation's own sending (no outside mail service),
  holding counts, kinds and callsigns only. Sending failures MUST be visible to organisers and break
  nothing else.

**Limits**

- **FR-022**: Backups, restores, the country file, members sheet set-up, installation settings,
  finalising and correcting results stay on the command line in this feature.
- **FR-023**: Nothing changes for entrants who aren't organisers, and no scoring changes.
- **FR-024**: Organiser pages meet the same accessibility checks as the rest of the site.

### Key Entities

- **Organiser role**: which registered entrants are organisers, when and by whom each was
  granted. It is changed by organisers in the site or by the command line, and audited.
- **Organiser email**: an organiser's optional address, and when it was last sent a digest.
  Personal data: organisers only.
- **Waiting item**: something that needs an organiser (alias request, recovery request, held sync,
  overdue contest step and the others the status report lists), with when it arrived.
- **Organiser notice**: a message shown to every organiser in the site (organiser-list changes,
  sending failures).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An organiser without Cloudflare access handles a waiting alias request in under 1
  minute from signing in.
- **SC-002**: A contest goes from a rules file to published, through an amendment, into judging
  with an adjustment using only the site, and what is stored is identical to the command line's for
  the same steps.
- **SC-003**: 100% of organiser actions appear in the audit trail with the organiser's callsign
  and reason.
- **SC-004**: An entrant who isn't an organiser can reach no organiser data or action: every
  attempt is refused.
- **SC-005**: An organiser with an email address hears about a new waiting item within a day, and
  gets no email on days with nothing new.
- **SC-006**: Removing an organiser, from the site or the command line, ends their access on their
  next request.
- **SC-007**: The installation stays within the free plan (no new paid service; email volume
  within the free sending allowance).

## Assumptions

- **Email sending:** the installation sends through Cloudflare's own email sending, which delivers
  only to addresses the account owner has verified. Adding an organiser's address therefore
  includes a one-off verification step by the owner (documented). No third-party mail service is
  used.
- **The daily check:** the digest is sent by the site's existing scheduled jobs (the same ones that
  close contests and sync members). The GitHub season watch is unchanged.
- **Identity:** organiser identity is the entrant's account: the same access key and sessions, and
  the same recovery rules (recovery still needs an organiser to approve).
- **Shared services:** the organiser actions reuse the same services the command line runs, so the
  two can't disagree. Where a command today combines checking and doing, the site uses the same
  pieces in the same order.
- **Privacy:** storing organisers' email addresses is a deliberate exception the owner accepted
  (constitution VII); entrants' emails are still never stored.
- **Deployment:** this follows the usual path: merged to `main`, it deploys automatically.
