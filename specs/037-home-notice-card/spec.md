# Feature Specification: Home notice card

**Feature Branch**: `037-home-notice-card`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "We also have a war machines contest available this year. Can we add a
fake contest (or whatever best fits) that reminds people the current contest is War Machines and
point them to the website?" then, offered a fake contest, a home-page notice card or a notice on
every page, the owner chose "Home notice card" (owner, 2026-12-17). Correction from the owner the same day: "War Machines will be the 2027 competition."

## Background

The club's 2027 contest is War Machines, which runs on its own site
(https://warmachines.sdarc.net). Visitors to Worked All see the Contests list on the home page, and
once Scrabble 2026 finished there is nothing in it. Nothing tells them that the club's next contest is
running somewhere else.

### Why not a fake contest (owner decision, 2026-12-17)

A contest on Worked All is more than a heading. It brings an **Enter** button, entry and upload
flows, leaderboards and an entrant count. It also feeds the Hall of Fame, the history archive, the
weekly newsletter and Year on the Air. A placeholder contest would let people enter a contest that
doesn't exist here, and every one of those places would then have to learn to hide it. A notice is
a different thing from a contest, so the site gets a notice instead.

### What a notice is

A notice is one installation setting, like the club's name, website and invitation contact
(feature 021). It holds a title, one line of text and a link to another site. Organisers set and
clear it with the organiser command line, and each change is audited. When a notice is set, the
home page shows it as a card at the top of the Contests list. When none is set, the home page
looks exactly as it does today.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A visitor finds the club's contest on another site (Priority: P1)

A member opens the Worked All home page. At the top of the Contests list is a card titled
"War Machines 2027", labelled "On another site", with the line "The club's 2027 contest runs on
its own site." and a link "Go to War Machines". The member follows the link and arrives at
warmachines.sdarc.net.

**Why this priority**: it is the feature. Without it, members who come to Worked All looking for
the club's contest find an empty list.

**Independent Test**: with a notice set, open the home page signed out and signed in; the card is
first in the Contests list and its link opens the address that was set.

**Acceptance Scenarios**:

1. **Given** a notice is set and Worked All has no contests on the home page, **When** anyone opens
   the home page, **Then** the notice card is shown in the Contests list, and the line below it
   reads "There are no Worked All contests to enter at the moment." rather than "There are no
   contests to enter at the moment."
2. **Given** a notice is set and Worked All also has contests on the home page, **When** anyone
   opens the home page, **Then** the notice card comes first and the Worked All contest cards
   follow, unchanged.
3. **Given** a notice is set, **When** the card is shown, **Then** it has no Enter button, no top
   five, no leaderboard link and no entrant count, and it carries a visible "On another site"
   label.
4. **Given** a notice is set, **When** a keyboard or screen-reader user reaches the card, **Then**
   its title is a heading at the same level as the contest cards' titles, the link text says where
   it goes, and the link is announced as leaving the site.
5. **Given** no notice is set, **When** anyone opens the home page, **Then** it is exactly as
   before this feature.

---

### User Story 2 - An organiser puts up and takes down a notice (Priority: P1)

An organiser runs one organiser command giving the title, the line of text, the address and, if
they want, the link's wording and the last day to show it. The command checks the values and
replies with what the home page will now show. When War Machines ends, they clear the notice with
one command, or they let it lapse on the day they set. Both changes are audited with the reason
given.

**Why this priority**: without it there is no way to set a notice, and the owner must be able to
change it without a code change or a deploy.

**Independent Test**: set a notice with the command, see it on the home page within a minute,
clear it, and see it gone; the audit log holds both changes with their reasons.

**Acceptance Scenarios**:

1. **Given** valid values, **When** an organiser sets a notice with a reason, **Then** the command
   replies with the notice as it will appear, the home page shows it within a minute, and the
   audit log records who set it, when, the values and the reason.
2. **Given** a notice is set, **When** an organiser clears it with a reason, **Then** the home page
   no longer shows it and the audit log records the clearing.
3. **Given** a notice with a last day to show it, **When** that day (UTC) has passed, **Then** the
   home page no longer shows it, without anyone running a command.
4. **Given** an address that is not a usable http(s) address, a title or text that is empty or too
   long, or a last day that is not a valid date, **When** an organiser tries to set the notice,
   **Then** the command refuses with a message saying which value is wrong and what it must be,
   and nothing is stored.
5. **Given** a notice is set, **When** an organiser asks to see it, **Then** the command shows the
   current notice, or says none is set (or that the stored one has lapsed or is unusable).

### Edge Cases

- A stored notice that no longer passes the checks (for example, edited by hand in the database) is
  not shown; the site behaves as if none is set.
- The link wording is optional; without it the link reads "Go to" followed by the title.
- A notice set again replaces the one before it; there is only ever one notice.
- Long titles and text wrap within the card on a narrow phone screen without overflowing.
- The notice does not appear anywhere other than the home page: not in the Hall of Fame, the
  history archive, the newsletter, Year on the Air, the organiser pages or any contest page.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The installation MUST hold at most one notice, made of a title, one line of text, an
  address on another site, an optional link wording and an optional last day to show it.
- **FR-002**: The title MUST be 1–80 characters, the text 1–200 characters and the link wording
  1–40 characters when given, after surrounding spaces are removed; the address MUST pass the same
  check as the club's website address (http or https, a full host name, at most 200 characters, no
  user name or password); the last day MUST be a calendar date.
- **FR-003**: Organisers MUST be able to set, show and clear the notice with the organiser command
  line; setting and clearing MUST require a reason and MUST be audited like the other settings.
- **FR-004**: A change MUST appear on the home page within a minute, without a deploy.
- **FR-005**: When a usable notice is set and its last day (if any) has not passed in UTC, the home
  page MUST show it as the first card in the Contests list; otherwise the home page MUST show no
  notice.
- **FR-006**: The notice card MUST look like the contest cards, show the title as a heading, the
  text, a visible "On another site" label and one link to the address, and MUST NOT show an Enter
  button, top five, leaderboard link or entrant count.
- **FR-007**: The link MUST open the other site without giving it access to the Worked All page,
  and MUST tell assistive technology that it leads to another site.
- **FR-008**: When a notice is shown and there are no Worked All contests on the home page, the
  empty-list line MUST read "There are no Worked All contests to enter at the moment."; when no
  notice is shown, the line MUST stay as it is today.
- **FR-009**: The notice MUST NOT appear in, or change, contests, entries, results, the Hall of
  Fame, the history archive, the newsletter, Year on the Air or any other page.
- **FR-010**: The card MUST meet the site's accessibility standard (Principle IX), in light and dark
  themes and at phone widths.

### Key Entities

- **Notice**: an installation setting. Title, text, address, optional link wording, optional last
  day. Set or cleared by an organiser; each change is an audit entry with the organiser, the time,
  the values and the reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the War Machines notice set, a visitor reaches warmachines.sdarc.net from the
  Worked All home page in one click.
- **SC-002**: An organiser can put up or take down a notice with one command, and the home page
  reflects it within one minute.
- **SC-003**: With no notice set, the home page is unchanged: the existing home page tests pass
  without changes.
- **SC-004**: The notice card passes the site's automated accessibility checks with no new
  violations.
- **SC-005**: Showing the notice adds no extra request to the home page and no measurable work to
  the server's daily allowance.

## Assumptions

- The first notice is "War Machines 2027", text "The club's 2027 contest runs on its own site.",
  address https://warmachines.sdarc.net and link wording "Go to War Machines"; the owner can
  change the wording when setting it.
- Organisers set the notice with the existing organiser command line; there is no web form for it,
  as with the other installation settings.
- The notice is plain text: no formatting, images or more than one link.
- The address may be any http(s) site, not only War Machines; the feature is for any club contest
  run elsewhere.
- The notice is the same for everyone, signed in or not.
- Setting the notice on the live site is a separate step the owner approves after the feature is
  deployed.
