# Feature Specification: Bonus detail in period tables

**Feature Branch**: `034-month-bonus-detail`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "Can you indicate in the grid, how qsos, best score, how many double
bonuses, triple bonuses. In the intro of the month, say what the bonuses were. Indicate what the
highest scoring QSO was for each person and if it was a bonus, what kind of bonus it was." (owner,
2026-12-13, looking at the Scrabble 2026 January table)

## Background

A contest can be split into periods, such as the months of Scrabble 2026. Each period has its own
table on the Leaderboard and Results tabs. Today a period's table shows only each entrant's place,
callsign and score. In a contest that scores points per contact, members can't see from the table
how the score was made. They can't see how many contacts counted, how many earned a double or
triple bonus, or which contact was their best.

In a points contest, every contact the site counts is stored with its points. It also records which
bonus, if any, applied to it, and the station worked. Everything this feature shows is already
recorded. Nothing new is collected from members.

In Scrabble 2026, a member's month score is their single best contact of the month. So the best
contact explains the month score, and the bonus counts show how often a member hit the bonus times.

### Owner decisions (2026-12-13)

1. **The worked callsign is shown.** The best contact is shown with the callsign of the station
   worked, its points and its bonus, for example "AT3WWA · 42 points · ×3 Friday at five". This is a
   deliberate exception to the earlier rule (2026-12-11) that public pages show no worked callsigns.
   The exception covers only each entrant's single best contact in each period. Contact lists stay
   private.
2. **Secret bonuses stay secret.** While a contest is running, bonus detail appears only for periods
   whose bonuses have been revealed (feature 023). Once the contest is final, it appears for every
   period.
3. **It is a spec of its own** (this one), not a quick fix.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See how each score was made (Priority: P1)

A member opens the January table of Scrabble 2026. Beside each callsign and score, the table shows:

- how many contacts counted that month;
- how many of them earned a double bonus, and how many a triple;
- the member's best contact: the station worked, its points and its bonus, if it had one.

The member can see at a glance why the leader is ahead, for example "two triple bonuses and a best
contact of 42 points with Friday at five".

**Why this priority**: it is the owner's main request, and it turns a bare list of numbers into a
story members can talk about.

**Independent Test**: open a period's table of a final points contest with bonuses. Check that each
row's contact count, bonus counts and best contact match that entrant's counted contacts for the
period.

**Acceptance Scenarios**:

1. **Given** a final points contest with bonuses, **When** anyone opens a period's table on the
   Leaderboard or Results tab, **Then** each row shows the entrant's counted contacts for the
   period, their count of contacts with each bonus size the period offers (×2, ×3), and their best
   contact.
2. **Given** an entrant whose best contact earned a bonus, **When** the row is shown, **Then** the
   best contact names the bonus in plain words and its size, for example "×3 Friday at five".
3. **Given** an entrant whose best contact earned no bonus, **When** the row is shown, **Then** the
   best contact shows the worked callsign and points, with no bonus.
4. **Given** an entrant with no contact that earned a given bonus size, **When** the row is shown,
   **Then** that count reads 0. It is never blank or a dash, so the column is easy to compare.
5. **Given** two contacts with the same top points, **When** the best contact is chosen, **Then**
   the earlier contact is shown. The choice is the same every time the page is shown.
6. **Given** Scrabble 2026, which is already final, **When** this feature is deployed, **Then** its
   month tables show the new detail without republishing its results or changing any score, place
   or award.

---

### User Story 2 - The month's bonuses in its introduction (Priority: P1)

Above a period's table, a short introduction lists that period's bonuses, each with its size and
description, for example:

> January's bonuses: ×3 Friday at five (17:00–17:59 UTC on Fridays) · ×2 Nine o'clock (09:00 UTC).

**Why this priority**: the owner asked for it directly. Without it, a "×3" count means nothing to a
member who doesn't know the bonus times.

**Independent Test**: open each period's table of a final points contest with bonuses. Check that
its introduction lists exactly the bonuses the rules give that period, with their sizes and
descriptions.

**Acceptance Scenarios**:

1. **Given** a period with bonuses, **When** its table is shown, **Then** the introduction lists
   every bonus for that period with its size and plain description, largest bonus first.
2. **Given** a period with no bonuses, **When** its table is shown, **Then** the introduction says
   there were no bonuses that period, and the bonus count columns are not shown.
3. **Given** a bonus that applies across the whole contest, not just one period, **When** a
   period's table is shown, **Then** that bonus is listed too, because it could apply in that
   period.

---

### User Story 3 - Secret bonuses are not given away (Priority: P1)

In a contest with secret bonuses (feature 023), the bonus times are hidden until they are revealed.
Counts of doubles and triples, a best contact's bonus or the bonus list would give the secret away.

**Why this priority**: revealing a bonus early would spoil the game for everyone. It is a fairness
rule from feature 023, so it has to hold from the first release.

**Independent Test**: on a test contest with secret bonuses, before the reveal, check every page and
response for a period's table: none shows a bonus count, bonus name or bonus list. After the reveal,
they all appear.

**Acceptance Scenarios**:

1. **Given** a running contest whose period has unrevealed secret bonuses, **When** anyone opens
   that period's table, **Then** no bonus count, bonus name or bonus list is shown or sent. The
   introduction says the bonuses are secret until they are revealed.
2. **Given** that same table, **When** it is shown, **Then** each row may still show its contact
   count and its best contact's worked callsign and points. Neither reveals a bonus, and scores
   before the reveal already include bonuses (023 FR-009).
3. **Given** a period whose bonuses have been revealed, or a contest that is final, **When** the
   table is shown, **Then** all of the bonus detail appears.
4. **Given** a contest without secret bonuses, **When** it is running, **Then** the bonus detail is
   shown as soon as there are scores, because the bonuses are already public in its rules.

---

### User Story 4 - The same detail while a contest runs (Priority: P2)

While a points contest is running, its period tables on the Leaderboard tab show the same columns,
kept up to date as members upload. The secret-bonus rule above applies.

**Why this priority**: the owner's request came while looking at a finished contest. Showing the
detail live is the natural next step, and it uses the same design.

**Independent Test**: upload a log to a running test contest with public bonuses. The period table
shows the new contact count, bonus counts and best contact without any organiser action.

**Acceptance Scenarios**:

1. **Given** a running contest with public bonuses, **When** a member's upload is scored, **Then**
   their row's contact count, bonus counts and best contact reflect it the next time the table is
   shown.
2. **Given** a member who removes an upload, **When** their scores are recomputed, **Then** the
   detail drops what the removed contacts contributed.

---

### Edge Cases

- **Stacked bonuses**: when a contest multiplies bonuses together, a contact can earn ×6 (×2 and ×3).
  It is counted under its overall size, and a ×6 column appears only when some row has such a
  contact. The best contact names every bonus that applied.
- **Bonus sizes other than ×2 and ×3**: a column is shown for each size the period's bonuses can
  give, labelled with the size (×2, ×3, ×4…). The owner's "double" and "triple" are the common case.
- **A contest that doesn't score points per contact** (for example, a count of countries): no
  contact, bonus or best-contact columns are added. Its tables are unchanged.
- **The whole-contest (year) table**: unchanged. The detail belongs to a period, and the year
  table already breaks a score down by period.
- **Entrants who didn't take part in a period**: they are not in that period's table at all (fixed
  on 2026-12-13), so they get no detail row.
- **A best contact whose worked callsign is unusual** (portable, /P, /MM): it is shown as the
  member logged it, after the site's usual cleaning.
- **A contact later struck out by a judging adjustment or correction**: the detail follows the
  scores of the revision being shown. A struck-out contact is neither counted nor shown as best.
- **Narrow screens**: the table gains columns. At 320 px wide it scrolls sideways inside its own
  box, as other wide tables on the site do, and the callsign column stays readable.
- **Screen readers**: each column has a header naming it in words ("Contacts", "Double bonuses",
  "Triple bonuses", "Best contact"), not just "×2".

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A period's table in a contest that scores points per contact MUST show, for each
  entrant, the number of their contacts that counted in that period.
- **FR-002**: When the period has bonuses that may be shown (FR-007), the table MUST show, for each
  entrant, the number of their counted contacts that earned each bonus size the period can give.
  Columns are ordered by size, smallest first, and a count of zero reads "0".
- **FR-003**: The table MUST show each entrant's best contact in the period: the callsign of the
  station worked, the points it scored, and, when it earned a bonus that may be shown, the bonus's
  size and plain description. Ties go to the earliest contact.
- **FR-004**: The worked callsign MUST be shown only for each entrant's single best contact per
  period. No other worked callsign, contact time, band or mode from a member's log is added to any
  public page or response by this feature (owner decision 1).
- **FR-005**: Above a period's table, an introduction MUST list the bonuses that can apply in that
  period, each with its size and plain description, largest first. When there are none, it MUST say
  so.
- **FR-006**: The detail MUST appear the same way on the Leaderboard tab's period tables and the
  Results tab's period tables, in the same design and column order.
- **FR-007**: For a period with unrevealed secret bonuses, no page or response MUST contain bonus
  counts, bonus sizes or names on a best contact, or the period's bonus list. The introduction says
  the bonuses are revealed later. Contact counts and best contacts without their bonus MAY be shown.
  Once the period is revealed or the contest is final, everything is shown (owner decision 2).
- **FR-008**: For a final contest, the detail MUST agree with the results revision being shown. A
  correction that publishes a new revision updates the detail with it.
- **FR-009**: Scrabble 2026, already final, MUST show the detail after deployment without
  republishing its results and without changing any score, place, award or certificate.
- **FR-010**: Contests that don't score points per contact, and whole-contest tables, MUST look
  exactly as they do today.
- **FR-011**: The new columns MUST meet the site's accessibility bar (WCAG 2.1 AA): headers in
  words, colours from the site's palette, and the table usable at 320 px wide.
- **FR-012**: Showing the detail MUST NOT make public pages slower to load, and MUST stay within the
  site's per-request processing budget on its current hosting plan.

### Key Entities

- **Period detail** (per entrant, per period): counted contacts; a count for each bonus size;
  the best contact. It is derived from the contacts the site already counted for that entrant,
  never from anything new.
- **Best contact**: the worked station's callsign, the points scored, and the bonuses that applied
  (each with its size and description), or none.
- **Period bonus list**: the bonuses from the contest's rules that can apply in the period, each with
  its size and plain description, and whether it may be shown yet (revealed or public).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On Scrabble 2026, every month table's contact counts, bonus counts and best contacts
  match a recount from the stored contacts for all 20 entrants and 11 months, with no differences.
- **SC-002**: Each month introduction for Scrabble 2026 lists exactly the bonuses in its rules (25
  bonuses across 11 months), with the right sizes.
- **SC-003**: On a test contest with secret bonuses, an automated sweep of every public page and
  response before the reveal finds no bonus name, size, count or list for an unrevealed period; after
  the reveal, all of them are present.
- **SC-004**: No score, place, award or certificate of Scrabble 2026 changes when the feature is
  deployed.
- **SC-005**: A period table opens as quickly as it does today: the page and its data load in the
  same number of steps, and building it stays within the site's per-request budget.
- **SC-006**: A member can answer "how many triple bonuses did the January winner get, and what was
  their best contact?" from the January table alone, without opening another page.
- **SC-007**: Automated accessibility checks pass on a period table with the new columns at 320 px
  and at desktop width.

## Assumptions

- "How many QSOs" means the contacts that counted for the period's score, not every line uploaded.
  Duplicates and contacts that don't count are left out, as everywhere else on the site.
- "Best score" in the owner's request is the best contact's points. In Scrabble 2026 this equals the
  month score, because the month score is the best contact. So the existing Score column stays, and
  no separate "best score" column is added.
- A bonus's plain description is the one already written in the contest's rules (for example
  "January: Friday at five"). The period name at its start may be left off in the table, because the
  table is already that period's.
- Whole-contest bonuses, if a contest has any, appear in every period's introduction.
- The detail is public, like the tables it sits in. No member is told about the change (as for the
  Scrabble 2026 import).
- Exports, certificates, the Year on the Air cards and the weekly newsletter (031) are unchanged by
  this feature. They may use the detail later.

### Dependencies

- 006 (leaderboards and period tables), 007 (results and revisions), 011 (period segments), 023
  (secret bonuses and their reveal), 025 (the Scrabble 2026 re-run whose stored contacts this reads),
  and the 2026-12-13 fix that a period's table lists only those who took part.

### Out of scope

- Showing any contact other than the single best one per entrant per period.
- New columns on whole-contest tables, entrant pages, exports or certificates.
- Fun awards based on bonus counts (a possible follow-up for 026).
