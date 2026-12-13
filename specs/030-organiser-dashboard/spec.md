# Feature Specification: Organiser Activity Dashboard

**Feature Branch**: `030-organiser-dashboard`

**Created**: 2026-12-13 (from the owner's draft of 2026-12-12)

**Status**: Draft

**Input**: User description: "An organiser dashboard showing who's active, who's gone quiet and
which schemes are getting the most uploads, so organisers know where to encourage people."

## Background

Organisers can already work from the site (024): an Organiser area lists what's waiting (alias
requests, recovery codes, held members syncs) and lets them run contests up to judging. The season
watch (015) posts a daily GitHub notice about what needs attention.

What organisers can't see is **how the season is going**: how many members have taken part, who
uploaded recently, who entered but never uploaded, who has gone quiet, and which schemes are
popular. Today they'd have to read leaderboards one by one or query the database. A committee that
can see this can encourage people in person, on the club net or in the club's group chats, which
is the only way the site reaches members (it holds no email addresses for entrants).

The site already records what the dashboard needs, without any new personal data:
- every upload (`imports`: member, when, contacts received, accepted, duplicates, rejected, removed,
  which contests it affected);
- every entry (`entries`: member, contest, entered when and how, first upload, withdrawn);
- the members list and invited clubs (`lists`, members syncs);
- standings per board, and the weekly rank snapshots (006).

The site's principles apply: the Free plan only (10 ms CPU per request; 5 million database rows
read a day, of which the public site may use up to 3.5 million), organisers only, the least
personal data, and every change audited.

## Clarifications

### Session 2026-12-12

- Q: When does a member count as "gone quiet"? → A: They've uploaded to a scheme at least once, the
  scheme is still open, and they haven't uploaded for 30 days. The organiser can change the number
  of days in the site's settings.
- Q: Should the dashboard also list members who are close to finishing a set (User Story 5)? → A:
  Yes. Members only see their own "What you need next" when they visit the site, so organisers can
  pass on a word of encouragement, and the weekly newsletter (031) can use the same list.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - How's the season going? (Priority: P1)

An organiser opens the Organiser area and chooses Activity. At the top they see a few big numbers
for the open schemes: members taking part, members who uploaded in the last 7 and 30 days, uploads
and contacts added this week compared with last week, and new members this month. Below is a chart
of uploads per week across the season.

**Why this priority**: The single view the committee asked for.

**Independent Test**: on a rehearsal installation (`npm run rehearse`), open Activity as an
organiser and check every figure against a query of the same tables.

**Acceptance Scenarios**:

1. **Given** open schemes with uploads, **When** an organiser opens Activity, **Then** they see the
   headline figures and the weekly chart, each with a short explanation of what it counts.
2. **Given** a week-on-week figure, **When** it is shown, **Then** it says up or down and by how much,
   in words as well as colour.
3. **Given** no scheme is open, **When** an organiser opens Activity, **Then** they see the most recent
   season's figures, labelled as such.
4. **Given** someone who isn't an organiser, **When** they try to open Activity, **Then** they are
   refused, as for the rest of the Organiser area (024).

---

### User Story 2 - Which schemes are popular? (Priority: P1)

The organiser sees each open scheme as a row: entrants, how many have uploaded, uploads and
contacts in the last 30 days, a small trend line of weekly uploads, and how many entered but
never uploaded. They can sort by any column and open a scheme for its own view.

**Why this priority**: Directly asked for: which schemes are getting the most uploads.

**Acceptance Scenarios**:

1. **Given** several open schemes, **When** the organiser views the list, **Then** each shows the
   figures above, and sorting by "uploads in the last 30 days" puts the busiest first.
2. **Given** a scheme's own view, **When** opened, **Then** it shows the same figures plus a weekly
   chart of uploads, uploaders and contacts accepted, and how many members' scores changed each week.
3. **Given** one upload counted towards three schemes, **When** figures are shown, **Then** it counts
   once in each scheme's figures and once in the overall upload count.

---

### User Story 3 - Who's active, who's gone quiet? (Priority: P1)

The organiser sees a list of members taking part, each with their callsign, the schemes they've
entered, when they last uploaded, how many uploads they've made, and a status: **Active** (uploaded
in the last 30 days), **Gone quiet** (uploaded before, but not for 30 days), **Entered, never
uploaded**, or **On the members list, not registered**. They can filter by status and scheme, and
sort by last upload.

**Why this priority**: Directly asked for: who's active and who's gone quiet.

**Acceptance Scenarios**:

1. **Given** members in each state, **When** the organiser filters by "Gone quiet", **Then** only those
   members show, with how long since their last upload.
2. **Given** a member who entered a scheme but never uploaded, **When** shown, **Then** their status
   says so, with when they entered.
3. **Given** callsigns on the club's members list who never registered on the site, **When** the
   organiser filters by "Not registered", **Then** those callsigns show (callsigns only, as already
   held on the list).
4. **Given** a member with an alias, **When** shown, **Then** they appear once, under their registered
   callsign, with their aliases listed.
5. **Given** a suspended or deleted account, **When** the list is shown, **Then** it isn't included.
6. **Given** the list, **When** the organiser presses Download, **Then** it downloads as a CSV of what's
   on screen (callsign, schemes, last upload, uploads, status), recorded in the audit log.

---

### User Story 4 - Are we within the Free plan? (Priority: P2)

The organiser sees how much of today's Free plan allowance has been used (rows written for
uploads, the uploads quota the site already tracks), and a 30-day chart of it, so they know before
a busy weekend whether uploads might pause.

**Acceptance Scenarios**:

1. **Given** today's usage, **When** shown, **Then** it gives the share used and when it resets
   (00:00 UTC), from the same figures `uploadsOpen` uses.
2. **Given** a day when uploads paused because the allowance ran out, **When** the chart is shown,
   **Then** that day is marked.

---

### User Story 5 - Who's nearly there? (Priority: P2)

The organiser sees members who are close to finishing something in an open scheme: one or two
entities from a completion bonus, a set, or the next award level, with what they still need. The
organiser can then encourage them in person or on the club net.

**Why this priority**: Members already see "What you need next" on their own page (006), but only
when they visit. This shows the same information to organisers, who can pass it on.

**Acceptance Scenarios**:

1. **Given** a scheme with completion bonuses or award levels, **When** the organiser opens "Nearly
   there", **Then** members within a set number (draft: 2) of one are listed with what they need.
2. **Given** a scheme with no sets, bonuses or levels, **When** opened, **Then** it says there's
   nothing to show for that scheme.

### Edge Cases

- A replace upload that removed contacts: counted as an upload; contacts removed shown separately,
  never as negative contacts added.
- An upload still receiving (not finished): not counted until finished.
- A member entered automatically by an upload (004): counted as entered and uploaded at once.
- A scheme that opened this week: trend lines show only the weeks it has been open.
- Contacts entered by hand by an organiser (`hand_entered`): counted separately from uploads.
- QRZ pulls (032; drafted as 028 and renumbered by the owner on 2026-12-12), once built: counted
  as uploads, with the source shown.

## Requirements *(mandatory)*

### Functional Requirements

**Access and privacy**

- **FR-001**: Activity MUST be part of the Organiser area (024) and only open to organisers; every
  request MUST check the organiser's session as the rest of that area does.
- **FR-002**: The dashboard MUST use only data the site already holds; it MUST NOT add new personal
  data, and MUST show members by callsign only.
- **FR-003**: Downloading the members list MUST be recorded in the audit log with the organiser's
  callsign.

**Figures**

- **FR-004**: Headline figures MUST include, for the open schemes: members taking part, members who
  uploaded in the last 7 and 30 days, uploads and contacts accepted this week and last week, new
  registrations this month, and members entered but never uploaded.
- **FR-005**: Each open scheme MUST show entrants, members who uploaded, uploads and contacts accepted
  in the last 30 days, members entered but never uploaded, and a weekly trend of uploads.
- **FR-006**: Each member taking part MUST show callsign, aliases, schemes entered, last upload, number
  of uploads, and a status: Active, Gone quiet, Entered never uploaded, or Not registered (members
  list only). The "gone quiet" number of days MUST be an organiser setting (default 30), changed
  with a reason and audited.
- **FR-007**: Every figure MUST say in words what it counts, and every chart MUST have a text or table
  version, meeting the site's accessibility checks (019).

**Free plan**

- **FR-008**: Weekly figures MUST be kept as small summary rows (one per scheme per week: uploads,
  uploaders, contacts accepted, removed), updated when an upload finishes, so the dashboard never
  reads the contacts table.
- **FR-009**: Each dashboard page MUST load in one request that reads only summary rows, `entries`,
  `imports` (by its existing index) and the members list, in one database batch, within the Free
  plan's CPU limit; its rows read MUST be measured and added to FREE_TIER_BUDGET.md, and MUST stay
  well within the 1.5 million a day left after the public site's budget for a club of 300 members.
- **FR-010**: Summary rows for past weeks MUST be backfilled once from `imports` by an organiser
  command (`npm run admin -- activity backfill`), run in local Node.
- **FR-011**: "Nearly there" (US5) MUST use the standings and progress the site already
  keeps for "What you need next", not re-score anything in the request.

### Key Entities

- **Weekly activity**: scheme, ISO week, uploads, members who uploaded, contacts accepted, contacts
  removed, contacts entered by hand. Updated on each finished upload.
- **Activity settings**: the "gone quiet" number of days.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An organiser can answer "who hasn't uploaded for a month?" and "which scheme is busiest?"
  within 30 seconds of opening Activity.
- **SC-002**: Every figure matches a direct query of the same tables on a rehearsal installation
  (tested).
- **SC-003**: Each dashboard page loads in under 1 second, uses under 8 ms of CPU, and reads fewer than
  5,000 rows for a club of 300 members (measured).
- **SC-004**: No dashboard page is reachable by anyone who isn't an organiser (tested).

## Assumptions

- Organisers in the site (024) is in place, with its sign-in, roles and audit.
- Members are encouraged by organisers in person, on the club net or in group chats; the site sends
  no messages to members.

## Out of scope

- Messaging or emailing members from the dashboard (the site holds no entrant email addresses).
- Analytics of page visits or who looked at what.
- Comparing with other clubs' installations.
