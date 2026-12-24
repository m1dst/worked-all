# Feature Specification: Switching the primary callsign to an alias

**Feature Branch**: `040-primary-callsign-switch`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "switching the primary callsign to an alias" (owner, 2026-12-24): "I also
want a user and an organiser to be able to switch the primary callsign used by a user. EG: They
might register as 2e0whq, add m9whq as an alias and then want that alias to be the one that shows
on the site."

## Background

Every account has one **primary callsign**, the one it registered with. It is the callsign the site
shows (boards, profile, account, organiser pages), the one used to sign in, and the one checked
against the club's lists (members, invited) for eligibility. An account can also have **aliases**:
other callsigns the same person holds, requested by the entrant and approved by an organiser
(spec 004, User Story 5). Contacts made under an approved alias count for the account.

Amateur callsigns change. A licence upgrade (2E0WHQ to M9WHQ, M7ABC to M0ABC) gives the same person a
new callsign they now want to be known by. Today the alias makes those contacts count, but the site
still shows the old callsign everywhere, and there is no way to change that short of a new account,
which would split the person's history.

This feature lets the entrant, or an organiser for them, make one of the account's approved aliases
the primary callsign. The old primary becomes an approved alias, so its contacts still count and no
one else can register it.

What already holds, and stays as it is:

- Results, standings and history belong to the account, not to a callsign, so they follow the switch.
- Published final results show the callsign as it was when they were published, and never change
  (spec 007; constitution Principle V). A switch does not rewrite them.
- An existing bingo card keeps the callsign it was drawn for (spec 011).

### Owner decisions (2026-12-24)

- **Sign-in:** any of the account's approved callsigns signs in with the account's one access key:
  the primary or any approved alias. A requested, rejected or revoked alias does not.
- **Lists:** a list entry (members, invited, or any other club list) under any of the account's
  approved callsigns counts for the account, whether or not the primary has been switched. This
  applies to every account with aliases, not only switched ones.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An entrant shows their new callsign (Priority: P1)

An entrant registered as 2E0WHQ. They upgraded, added M9WHQ as an alias, and an organiser approved
it. On their account page they choose M9WHQ as the callsign the site shows. From then on the site
shows M9WHQ wherever it shows them, and 2E0WHQ is listed among their other callsigns.

**Why this priority**: This is the request. Without it, an upgraded entrant is shown under a callsign
they no longer use.

**Independent Test**: Register an account, add and approve an alias, switch to it from the account
page, then check the boards, the entrant page, the account page and the organiser's account page
all show the alias as the primary, and the old primary appears as an approved alias.

**Acceptance Scenarios**:

1. **Given** an entrant with primary 2E0WHQ and approved alias M9WHQ, **When** they choose M9WHQ as
   their primary and confirm, **Then** their primary is M9WHQ, 2E0WHQ is an approved alias, and the
   account page says so.
2. **Given** that switch, **When** anyone views a live board, the home page or the entrant's page,
   **Then** the entrant appears as M9WHQ, within a minute of the switch.
3. **Given** an entrant with an alias that is only requested (not yet approved), or revoked, **When**
   they look at their callsigns, **Then** they cannot choose it as the primary.
4. **Given** an entrant who switched to M9WHQ, **When** they switch back to 2E0WHQ, **Then** 2E0WHQ is
   the primary again and M9WHQ an approved alias.
5. **Given** a switch, **When** the entrant's contacts are re-scored, **Then** every contact that
   counted before still counts, under either callsign, and their totals are unchanged unless the
   home country flag depends on the callsign (see FR-008).

---

### User Story 2 - An organiser switches it for an entrant (Priority: P1)

An entrant asks the club to show their new callsign, or an organiser tidies up after approving an
upgrade. From the entrant's organiser account page, or from the admin command line, the organiser
makes one of the entrant's approved aliases the primary, giving a reason.

**Why this priority**: The owner asked for organisers to be able to do it too, and some entrants
will ask rather than do it themselves.

**Independent Test**: As an organiser, open an entrant's account page, switch the primary to an
approved alias with a reason, and check the entrant sees the new primary and the audit trail
records who, when and why.

**Acceptance Scenarios**:

1. **Given** an entrant with an approved alias, **When** an organiser switches the primary from the
   entrant's account page with a reason, **Then** the switch takes effect as in User Story 1 and the
   audit trail records the organiser, the time, the old and new callsigns and the reason.
2. **Given** the same, **When** an organiser runs the admin command for it with a reason, **Then** the
   result is the same as from the site.
3. **Given** an organiser switches an entrant's primary, **When** the entrant next signs in or opens
   their account page, **Then** they are told their primary callsign changed, from what to what, and
   that they sign in with the new one.
4. **Given** an organiser switches without a reason, **Then** the switch is refused and nothing
   changes.

---

### User Story 3 - Nothing breaks for the entrant after a switch (Priority: P1)

After the switch the entrant carries on as before: they stay signed in, their access key still works,
their saved sign-in on their devices works, their QRZ logbook link keeps pulling, and links people
shared to their old entrant page still lead to them.

**Why this priority**: A switch that signs the entrant out of everything, or breaks shared links,
would cost more than the old callsign on the board.

**Independent Test**: Sign in on a device with "remember me", connect a QRZ logbook, switch the
primary, then check the session is still signed in, signing in again works, the QRZ pull still runs
without re-entering the key, and the old entrant-page link reaches the entrant.

**Acceptance Scenarios**:

1. **Given** an entrant signed in on several devices, **When** their primary is switched, **Then**
   every session stays signed in and shows the new primary.
2. **Given** an entrant's device remembers their sign-in, **When** they next sign in on it after a
   switch, **Then** sign-in succeeds without them retyping their callsign or key.
3. **Given** an entrant's access key, **When** they sign in after a switch, **Then** the same key
   works with the new primary, with the old primary, and with any other approved alias.
7. **Given** an alias that is requested, rejected or revoked, **When** someone signs in with it and
   the account's key, **Then** sign-in fails with the same message as a wrong key.
4. **Given** an entrant with a QRZ logbook link under either callsign, **When** their primary is
   switched, **Then** the link keeps pulling and no key needs entering again on any device.
5. **Given** a link to the entrant's page or avatar under the old callsign, **When** someone opens
   it after the switch, **Then** they reach the entrant's page under the new callsign.
6. **Given** an organiser opens the entrant's account history or the entrant exports their data,
   **When** the primary has been switched, **Then** the history before the switch is still there.

---

### User Story 4 - Eligibility follows the person, not one callsign (Priority: P2)

The club's lists (members, invited, and others a contest uses) hold callsigns. An entrant listed as
2E0WHQ is the same member whichever of their approved callsigns is the primary. They should not
drop off the members' boards or change group because of a switch, and the club should not have to
re-list them under every callsign they hold.

**Why this priority**: Without it a switch could quietly remove a member from results. It is P2
because the switch itself works without it.

**Independent Test**: Put 2E0WHQ on the members list, register it, approve alias M9WHQ (not on the
list), switch, re-score, and check the entrant is still a member in the same group. Then register a
different account as M0XYZ (not on the list), approve alias G4XYZ (on the list), and check that
account is now a member without any switch.

**Acceptance Scenarios**:

1. **Given** the switch above, **When** the entrant is re-scored, **Then** they are still eligible
   and in the same group, because the old primary's list entry still counts.
2. **Given** an account whose primary is not on a list but one of its approved aliases is, **When**
   the account is scored, **Then** it counts as on that list.
3. **Given** an account with list entries under two of its callsigns in different groups, **When**
   it enters a contest, **Then** the primary's entry decides the group; if the primary has none, the
   approved alias that comes first in alphabetical order decides it. (An entrant's group is set
   when they enter, or by an organiser, and is not changed by a later switch.)
4. **Given** an alias is revoked, **When** the account is re-scored, **Then** list entries under that
   callsign no longer count for it.
5. **Given** this change is deployed, **When** contests that can still change are re-scored, **Then**
   any entrant whose eligibility or group changes because of an alias's list entry is shown in the
   contest's public changelog as a count, like other re-scores.

---

### Edge Cases

- **Switching during an open contest:** allowed. The entrant is re-scored in every contest that can
  still change (open, closed, judging), as an alias approval does today.
- **The home country flag** is worked out from the primary callsign. A switch between, for example,
  an English and a Welsh callsign changes the flag in contests that can still change, after the
  re-score. Finished contests keep the flag they were published with.
- **Final contests:** published results, awards, certificates and the hall of fame keep the callsign
  they were published with. The entrant's account and live pages show the new one. A correction
  published after the switch shows the callsign as at that correction.
- **Adjustments shown beside published results** use the callsign the results were published with,
  so one table never shows two callsigns for the same entrant.
- **An alias held by someone else:** impossible, because a callsign belongs to one account at most.
- **Two switches at once** (entrant and organiser together): one wins, the other is refused with a
  message that the primary just changed; nothing is half-switched.
- **Suspended or deleted accounts:** an organiser can switch a suspended account's primary; a deleted
  account cannot be switched.
- **The entrant is an organiser:** their organiser role follows the switch. Past audit entries keep
  the callsign they were made under.
- **Bingo:** a card already drawn keeps its callsign. A card drawn after the switch uses the new
  primary.
- **Uploads after a switch:** a log with no station callsign in it is taken as the current primary.
  Uploading a log again after a switch still finds the contacts already stored and does not count
  them twice.
- **Rate of switching:** an entrant can switch at most once a day, so the boards don't flicker and
  the re-score queue isn't flooded. Organisers are not limited.
- **The old primary is never freed:** it stays an approved alias. To give it up, the entrant asks an
  organiser to revoke it, as for any alias.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An entrant MUST be able to make any of their own approved aliases their primary
  callsign, from their account page, after a confirmation step.
- **FR-002**: An organiser MUST be able to make any approved alias of an entrant that entrant's
  primary, from the entrant's organiser account page and from the admin command line, with a
  required reason.
- **FR-003**: A switch MUST make the chosen alias the primary and the old primary an approved alias,
  together, so the account never has zero or two primaries, and no callsign is freed.
- **FR-004**: Only approved aliases MUST be choosable. Requested, rejected, withdrawn and revoked
  aliases MUST NOT be.
- **FR-005**: Every switch MUST be recorded in the audit trail with who did it (the entrant or the
  organiser), when, the old and new primary, and the reason when an organiser did it. The account's
  alias history MUST show the old primary as an approved alias from the time of the switch.
- **FR-006**: After a switch, the site MUST show the new primary everywhere it shows the account live:
  boards, home, entrant pages, account, organiser pages, avatars, wrapped. It MUST show within a
  minute.
- **FR-007**: A switch MUST NOT change published final results, awards, certificates, verification
  pages or the hall of fame. Those keep the callsign they were published with.
- **FR-008**: A switch MUST queue a re-score of the entrant in every contest that can still change,
  so derived values that depend on the callsign (eligibility, group, home country flag) are brought
  up to date. Contacts made under either callsign MUST still count.
- **FR-009**: A list entry under any of an account's approved callsigns MUST count for the account
  when eligibility and group are worked out, in every contest that can still change, whether or not
  the primary was switched. When entries under different callsigns give different groups, the
  primary's entry MUST decide; failing that, the approved alias first in alphabetical order. Entries
  under requested, rejected or revoked aliases MUST NOT count. Approving or revoking an alias MUST
  re-score the account so this takes effect.
- **FR-009a**: When this rule is first deployed, contests that can still change MUST be re-scored
  under it, and any changes to eligibility or group MUST appear in each contest's public changelog
  as a count, as other re-scores do (constitution Principle V). Final contests MUST NOT change.
- **FR-010**: Sessions MUST survive a switch. A device that remembers the entrant's sign-in MUST still
  sign in after a switch without the entrant retyping anything.
- **FR-011**: An account MUST be able to sign in with its access key under any of its approved
  callsigns: the primary or any approved alias. Requested, rejected and revoked aliases MUST NOT
  sign in, and MUST get the same message as a wrong key. Signing in under an alias MUST start the
  same account session as the primary. Organiser-approved key recovery MUST also accept any
  approved callsign of the account.
- **FR-012**: A QRZ logbook link MUST keep working after a switch, whichever of the account's
  callsigns it is for, and MUST NOT need its key entering again on any device.
- **FR-013**: A link to an entrant's page or avatar under any of the account's approved callsigns
  MUST reach the entrant under the current primary.
- **FR-014**: The organiser's account history and the entrant's data export MUST include entries
  made under earlier primaries.
- **FR-015**: When an organiser switched the primary, the entrant MUST be told on their next visit
  to their account, from what to what, and which callsign they now sign in with.
- **FR-016**: An entrant MUST be able to switch at most once in 24 hours. Organisers are not limited.
- **FR-017**: A switch MUST fail as a whole if another switch or an alias change for the same
  account happens at the same moment, and say why.
- **FR-018**: Re-uploading the same log after a switch MUST NOT count contacts twice, including
  records without a station callsign that were taken as the old primary.
- **FR-019**: Nothing logged MUST include access keys, tokens or cookies (constitution Principle VII).
- **FR-020**: The new controls MUST meet the site's accessibility and responsive standards
  (constitution Principle IX), at phone and desktop widths.

### Key Entities

- **Account (player)**: one person, with exactly one primary callsign at any time.
- **Primary callsign**: the callsign the site shows and signs in with. Changes only by a switch.
- **Approved alias**: another callsign the account holds. Its contacts count. After a switch, the old
  primary is one.
- **Primary switch**: an audited event: account, old primary, new primary, who, when, reason.
- **Published result**: a final contest's row, carrying the callsign as published. Never changed by
  a switch.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An entrant can switch their primary in under a minute from opening their account page,
  in at most 3 steps (choose, confirm, done).
- **SC-002**: The new primary shows on every live page within 1 minute of the switch.
- **SC-003**: After a switch, 100% of the entrant's previously counted contacts still count, and
  their totals are unchanged in every contest where eligibility, group and flag are unchanged.
- **SC-004**: After a switch, 0 published final results, awards or certificates change.
- **SC-005**: After a switch, the entrant stays signed in on every device, and signs in again
  without retyping on any device that remembered them.
- **SC-006**: Every old link to the entrant's page or avatar reaches the entrant after a switch.
- **SC-007**: Every switch appears in the audit trail with who, when and the old and new callsigns.
- **SC-008**: No entrant who was eligible before a switch becomes ineligible, or changes group,
  because of the switch.
- **SC-009**: An entrant can sign in with any of their approved callsigns at the first attempt, and
  never with a revoked one.

## Assumptions

- Aliases are approved by an organiser before they can be used, so the entrant's own switch needs no
  further approval: the organiser has already accepted the callsign is theirs.
- A switch is reversible by switching again; no separate "undo" is needed.
- An entrant's contests, entries, scores, adjustments, avatars, wrapped and organiser role belong to
  the account and follow the switch unchanged.
- Audit entries keep the callsign text they were written with. The account history finds them through
  the account's callsigns rather than by rewriting them.
- Contacts need no change in how they are checked: the primary and approved aliases are already the
  entrant's own callsigns. List matching for eligibility and group does change (FR-009): it is part
  of scoring, so it stays deterministic and a full rebuild equals incremental scoring (constitution
  Principle IV).
- Sign-in by callsign lives in the sign-in code shared with War Machines. Accepting approved aliases
  there is changed in the shared package and adopted by this site (constitution Principle VI). War
  Machines is unaffected unless it adopts the change.
- Registration is unchanged: a new account registers under one callsign, which must not already be
  held as anyone's primary or approved alias, and the registration gate checks that callsign.
- The once-a-day limit for entrants is a sensible default; the owner may change it.
- Lists count an account's own callsigns for the account. Whether a station someone *worked* is a
  member is still decided by that station's callsign on the list: the club lists the callsigns it
  means, and other accounts' aliases are not consulted.
