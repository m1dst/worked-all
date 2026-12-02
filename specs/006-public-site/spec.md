# Feature Specification: Public Site

**Feature Branch**: `006-public-site`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Public site for Worked All (feature 006, WORKED_ALL_SPEC.md §9): home with current contests, countdown, top-5 teaser, upload call to action and recent activity; contest pages with Overview, Rules, Leaderboards, Activity and Changelog; leaderboards ranked at read time with breakdowns, category/club switcher, search and weekly movement, withdrawn and deleted entrants hidden; entrant pages with score card, progress grid, map without third-party tiles, 'what you need next' and own explanations; a Hall of Fame of every scheme by year, with past SDARC results from archived published standings (owner's decision 2026-12-02: kept in data/private, loaded by an organiser command, shown as published); a Help page; all in 004's frame and theme, WCAG 2.2 AA, no external requests, within the Cloudflare Free plan."

## Context

Features 002–005 built the rules engine, the reference data, entrants and entries, and the scoring
of uploaded logs. Scores exist, but only entrants can see their own. This feature is the site
everyone sees: what contests are running, who is leading, how each entrant is getting on, and the
club's history of past schemes.

Everything shown is derived from what 005 stores, ranked when it's read (constitution IV: the
server is the authority). Results and certificates for finished contests are feature 007; this
feature shows live standings and leaves a place for final results.

Past SDARC schemes (before this site) are shown from their **published results**, recorded as they
were published. They are not re-scored and no contacts are invented (owner's decision,
2026-12-02).

Actors: **visitors** (anyone, not signed in), **entrants** (signed in, 004), and the **organiser**
(loads archived results from the CLI).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See who's leading (Priority: P1)

A visitor opens a contest's leaderboard. They see every entrant ranked, with their score and its
breakdown (for example countries per band), can switch between the contest's leaderboards (overall,
a club, a power category), search for a callsign, and see who has moved up or down since last week.

**Why this priority**: Leaderboards are what makes a year-long scheme a competition; WAE 2027 opens
on 1 January 2027 and entrants will look at them first.

**Independent Test**: With WAE 2027 scored for several entrants (005), open its leaderboards as a
visitor; check ranks (shared ranks for ties), breakdown columns, switching boards, search, movement
since the weekly snapshot, and that withdrawn and deleted entrants don't appear.

**Acceptance Scenarios**:

1. **Given** five entrants with scores 30, 30, 20, 12 and 0, **When** a visitor opens the overall
   leaderboard, **Then** they see ranks 1, 1, 3, 4 and 5 in the order the contest's tie-break rules
   give, each with total and breakdown.
2. **Given** a contest with club and category leaderboards, **When** the visitor switches board,
   **Then** only entrants on that board appear, ranked on it.
3. **Given** an entrant who rose from 4th to 2nd since last week's snapshot, **When** the board is
   shown, **Then** an arrow and text ("up 2 since last week") say so; new entrants show "new".
4. **Given** a withdrawn entrant and a deleted account with scores, **When** the board is shown,
   **Then** neither appears and the others' ranks close up.
5. **Given** a search for "G4O", **When** typed, **Then** matching rows are shown with their real
   ranks (searching doesn't re-rank).

---

### User Story 2 - Find out what's on, and the rules (Priority: P1)

A visitor lands on the home page and sees the contests running now, how long is left to upload, the
top five of each, and recent activity. They open a contest and read its overview, its rules (the
same generated text the organiser published), its activity and its changelog.

**Why this priority**: It's the front door, and the rules page is how entrants know what counts.

**Independent Test**: With two open contests and one published (not yet open), check the home page
shows the right contests, countdowns and teasers; open each contest's tabs and check the rules text
equals the engine's generated rules and the changelog lists 003/005 entries newest first.

**Acceptance Scenarios**:

1. **Given** WAE 2027 open and Counties 2027 published, **When** a visitor opens the home page,
   **Then** WAE 2027 shows with the days left until uploads close and its top five; Counties shows as
   "opens on …".
2. **Given** a signed-in entrant, **When** they open the home page, **Then** it offers "Upload your
   log"; a visitor is offered "Register" and "Sign in" instead.
3. **Given** WAE 2027, **When** the Rules tab is opened, **Then** it shows the contest's generated
   rules, identical to the organiser's preview.
4. **Given** a country-file update applied in March, **When** the Changelog tab is opened, **Then**
   it lists "Country file updated to … N entrants' totals changed." with its date.
5. **Given** recent new credits, **When** the Activity tab or home page is shown, **Then** lines
   such as "G4OED worked Andorra · 6m · Voice" appear, newest first, for entrants on a leaderboard only.

---

### User Story 3 - How am I doing? (Priority: P2)

An entrant opens their own page for a contest: their score card (total, rank, breakdown), a
progress grid of what they've worked against what the contest counts (countries × bands, or squares,
or members, as the contest defines), a map for geographic contests, and suggestions of what to work
next. Anyone can see an entrant's score card, grid and map; only the entrant sees their contacts'
explanations (005).

**Why this priority**: Progress is what keeps entrants operating through a year-long scheme.

**Independent Test**: For an entrant with credits in WAE 2027 and in a squares contest, open their
page; check the grid matches their credits, the map shows worked entities, suggestions list unworked
ones, a visitor sees the same grid and map but no contact list, and the entrant also sees a link to
their explained contacts.

**Acceptance Scenarios**:

1. **Given** G4OED has worked Germany on 20m and 40m CW, **When** their WAE 2027 page is opened,
   **Then** the grid marks DL as worked on those bands and modes and needed elsewhere, and the score
   card shows their total and rank on each board they're on.
2. **Given** a squares contest, **When** the page is opened, **Then** a map shows worked squares
   without loading anything from another site.
3. **Given** a visitor (or another entrant), **When** they open G4OED's page, **Then** they see the
   score card, grid and map, but no contact list, worked callsigns or contact times.
4. **Given** G4OED signed in, **When** they open their own page, **Then** it also offers "What you
   need next" and a link to their contacts with explanations.

---

### User Story 4 - The club's history (Priority: P2)

A visitor opens the Hall of Fame and sees every scheme by year: its winners and, for past SDARC
schemes, the full published standings as they were published. The organiser loads each past
scheme's published results from a file with one command.

**Why this priority**: The club has run Worked All schemes since 2015; the owner wants that history
on the site (2026-12-02). It doesn't block running 2027, hence P2.

**Independent Test**: Load an archive file describing two past schemes; check they appear in the
Hall of Fame by year with winners, their standings pages match the file exactly, a file with
errors is refused with reasons and changes nothing, and contests run on this site show "Results
pending" until feature 007 finalises them.

**Acceptance Scenarios**:

1. **Given** an archive file for Worked All Countries 2015 with its published standings per
   category, **When** the organiser imports it with a reason, **Then** it appears in the Hall of Fame
   under 2015 with each category's winners, and its page shows the standings exactly as in the file,
   with a note that they are shown as published at the time.
2. **Given** a file with a duplicate callsign in one table, a place out of order, or a missing
   field, **When** imported, **Then** nothing is stored and each problem is reported with its line.
3. **Given** the same scheme imported again with corrections and a reason, **When** imported,
   **Then** it replaces the earlier version, and the audit log records both.
4. **Given** WAE 2027 still open, **When** the Hall of Fame is shown, **Then** WAE 2027 is listed
   under 2027 as "in progress"; once closed but not final, "Results pending".

---

### User Story 5 - Help (Priority: P3)

An entrant who doesn't know how to get an ADIF file from their logger, or why a contact made as an
operator at another station counts, finds the answer on the Help page.

**Why this priority**: It reduces questions to the organiser but isn't needed to run a contest.

**Independent Test**: Open Help; check it covers exporting ADIF from the common loggers, the station
and operator rules as the site applies them, and the FAQ topics listed below.

**Acceptance Scenarios**:

1. **Given** Help, **When** opened, **Then** it explains exporting ADIF from at least five common
   loggers, the station/operator rules (STATION_CALLSIGN, then OPERATOR, else assumed; aliases), and
   answers the listed FAQs.

---

### Edge Cases

- **A contest with no entrants yet**: leaderboards say so ("No scores yet") rather than showing an
  empty table.
- **A board the visitor's search matches nothing on**: "No callsign matches …".
- **Hidden boards** (002 `hidden`) aren't shown publicly.
- **A tie on every key**: shared rank; listed by callsign order as the engine does.
- **firstToComplete bonus**: shown as part of the total with a note, as `rankBoard` applies it.
- **A deleted account** never appears anywhere public, including activity and the Hall of Fame for
  contests run on this site (archived published results are historical records and keep their
  callsigns as published; the organiser can remove a person on request, see FR-028).
- **No weekly snapshot yet** (first week): no movement arrows; "new" isn't shown for everyone.
- **A contest frozen or closed**: leaderboards still show, marked "Uploads closed" or "Final results
  pending"; activity stops.
- **An entrant page for someone not entered**: "Not entered in this contest".
- **A non-geographic contest** (members, prefixes): no map; the grid lists entities instead.
- **Very large or unbounded sets** (all squares in Europe, any square): the grid lists the worked
  entities and the count worked; it lists needed entities only for bounded sets (for example the
  EU countries, a members list), so the page stays usable on a phone.
- **JavaScript off**: public pages show a notice that the site needs JavaScript, as 004 does, unless
  the plan finds server-rendered pages affordable (see Assumptions).
- **The daily read allowance**: pages that don't change between score updates are cached so popular
  pages don't exhaust the Free plan's 5 million rows read a day.

## Requirements *(mandatory)*

### Functional Requirements

**Home and contest pages**

- **FR-001**: The home page MUST show each contest that is open or closed-but-taking-uploads with its
  title, the time left until uploads close, its main leaderboard's top five, and a link to it;
  published (not yet open) contests MUST show when they open.
- **FR-002**: The home page MUST offer signed-in entrants "Upload your log", and visitors "Register"
  and "Sign in".
- **FR-003**: Each contest MUST have a page with Overview (dates, who can enter, leaderboards,
  entrants count), Rules (the engine's generated rules for the published rules document, identical to
  the organiser's preview), Leaderboards, Activity and Changelog. Feature 007 adds Results.
- **FR-004**: The Changelog MUST list the contest's public changelog entries (003, 004, 005) newest
  first, with dates.
- **FR-005**: Activity MUST show recent new credits as "<entrant> worked <credit label>", where the
  label is the engine's description of the credit (the entity and dimensions the contest counts,
  for example "G4OED worked Andorra · 6m · Voice"), newest first, at most 50, only for
  entrants with an active entry on a visible board; never the worked station's callsign, the
  contact's time beyond its date, or anything else from the contact.

**Leaderboards**

- **FR-006**: Every visible leaderboard MUST rank the active entries' current scores at read time
  with the engine's ranking (competition ranks 1, 1, 3; the contest's tie-breaks; firstToComplete),
  showing rank, callsign, club where the contest has groups, total and the board's breakdown
  columns.
- **FR-007**: Withdrawn entries and deleted accounts MUST NOT appear; remaining ranks close up.
- **FR-008**: Visitors MUST be able to switch between a contest's visible leaderboards and search
  by callsign (part of a callsign matches), without the search changing ranks.
- **FR-009**: Each row MUST show movement since the weekly snapshot (up/down by N, same, or new),
  as text as well as an arrow. Snapshots MUST be taken weekly by the scheduled job, keep the last 8
  weeks, and stop when the contest is final.
- **FR-010**: Sorting MUST be possible by rank (default), callsign and each breakdown column.
- **FR-011**: A leaderboard MUST reflect a new score within 1 minute of it being stored.

**Entrant pages**

- **FR-012**: Each entrant with an active entry MUST have a public page per contest with a score card
  (total, rank and breakdown on each board they're on) and a progress grid of worked against needed
  entities over the dimensions the contest counts (for example entity × band, or entity × mode
  group), built from their credits.
- **FR-013**: For contests whose entities are geographic (countries, Maidenhead fields, squares), the
  page MUST show a map of worked entities drawn by the site itself, with no tiles, fonts, scripts or
  requests to other sites.
- **FR-014**: The public view MUST show only what credits imply (entities and dimensions worked):
  no contact list, no worked callsigns, no contact times. Contest windows and entities come from the
  published rules.
- **FR-015**: Signed in, an entrant's own page MUST add "What you need next" (unworked entities and
  combinations, most common first, at most 20) and a link to their explained contacts (005).
- **FR-016**: Entrant pages MUST be reachable from leaderboards and from the entrant's account.

**Hall of Fame and archived results**

- **FR-017**: The Hall of Fame MUST list every scheme by year: contests run on this site (in
  progress, Results pending, or final results from 007) and archived past schemes, each with its
  winners per award or category.
- **FR-018**: Archived results MUST be loaded by the organiser from a file with an organiser command,
  with a reason; each archived scheme records title, year, dates if known, the source (URL of the
  original results page), and one or more published tables (category or award name, then rows of
  place, callsign, score, and optional extra published columns such as club or details).
- **FR-019**: An import MUST be validated before anything is stored: required fields, valid
  callsigns, places that are whole numbers in order (ties allowed), no callsign twice in one table,
  sizes within limits. Any problem MUST refuse the whole file and report each problem with its
  location.
- **FR-020**: Re-importing a scheme MUST replace its earlier version atomically; imports, replacements
  and removals MUST be audited (actor, time, scheme, reason).
- **FR-021**: Archived schemes MUST be shown read-only and exactly as imported, with the note
  "Shown as published at the time; not re-scored", and a link to the original source.
- **FR-022**: The archive files MUST be kept outside the repository (the project's private data
  folder); the repository MUST contain only synthetic examples for tests.

**Help**

- **FR-023**: The Help page MUST explain exporting ADIF from common loggers (at least Log4OM,
  N1MM Logger+, Logger32, MacLoggerDX, WSJT-X/JTDX, HRD Logbook, QRZ.com logbook), the station and
  operator rules as the site applies them, aliases, replace, custom values, and FAQs (why a contact
  didn't count, the daily allowance, privacy).

**All pages**

- **FR-024**: Pages MUST use 004's frame, theme (light and dark) and accessibility rules: WCAG 2.2
  AA, keyboard-only use, visible focus, nothing scrolling sideways at 320 px, tables usable on a
  phone, information never by colour alone (medals and arrows have text).
- **FR-025**: Pages MUST make no requests to other sites (the CSP forbids it).
- **FR-026**: Public data MUST be readable without signing in; entrant-only parts (explanations,
  suggestions) MUST require the entrant's session.
- **FR-027**: Every public request MUST fit the Free plan (10 ms CPU, at most 45 database queries),
  and public pages MUST be cached between score updates so that a busy day stays within the daily
  read allowance.
- **FR-028**: The organiser MUST be able to remove a person's row from an archived scheme on request
  (with a reason, audited), the only change allowed to archived results besides re-import.

### Key Entities

- **Standing** (derived): an entrant's rank, total and breakdown on a board at a moment; not stored
  except as the weekly snapshot.
- **Weekly snapshot**: per contest, board and entrant, the rank and total at the snapshot time; up to
  8 kept per contest.
- **Activity item** (derived from credits): entrant, entity label, dimensions, date.
- **Archived scheme**: title, year, dates, source URL, import reason, imported by and at, and its
  tables.
- **Archived table**: category or award name, column headings, and ordered rows (place, callsign,
  score, extra columns).
- **Hall of Fame entry** (derived): a scheme and year with its winners, from this site's contests or
  archived schemes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor reaches any contest's leaderboard from the home page in at most two clicks,
  and the page is usable (content shown) within 2 seconds on a mid-range phone over 4G.
- **SC-002**: Leaderboards match the engine's ranking of the stored scores exactly (ranks,
  tie-breaks, firstToComplete) for every preset fixture and a simulated WAE 2027 season.
- **SC-003**: A newly stored score appears on the leaderboard and entrant page within 1 minute.
- **SC-004**: With 200 entrants and 3 open contests, every public page request stays within 10 ms
  CPU and 45 database queries (cold included), and 10,000 page views a day use under 20% of the
  Free plan's daily request and read allowances.
- **SC-005**: No public page or response contains a worked station's callsign, a contact time, a
  withdrawn entrant or a deleted account (automated scan after a scripted season).
- **SC-006**: Every archived scheme shown is identical, row for row, to its import file, and a file
  with any error changes nothing.
- **SC-007**: Every new page passes automated accessibility checks (WCAG 2.2 AA) in both themes at
  desktop and 360 px widths, and the main journeys work by keyboard alone.
- **SC-008**: Pages load nothing from other sites (verified by test).

## Assumptions

- **Results and certificates** of finished contests, adjustments and award allocation are feature
  007; this feature reserves the Results tab and Hall of Fame entries for them.
- **Archive contents**: the owner supplies the original results pages' URLs; extracting their tables
  into the archive file format is done once, outside the site (by the organiser, or with help), and
  the files live in `data/private/`. The site only validates, stores and shows them.
- **Archived schemes keep their published callsigns and scores**; they are a historical record of
  what was published, separate from accounts on this site (an archived callsign needn't be
  registered). Removal on request is handled by FR-028.
- **Public entrant pages** follow the master spec (§9): progress grids are public, at the level of
  entities and dimensions worked; contact-level data stays with the entrant (constitution VII).
- **Activity** names entities, not worked stations, and only entrants on a visible board.
- **No server-side rendering requirement**: the site remains a single-page app with 004's noscript
  notice; the plan may choose server-rendered public pages if they fit the Free plan better.
- **Caching**: public responses may be cached for up to 60 seconds, and invalidated by score
  changes where the platform allows.
- **Maps** are drawn from data the site already holds (country centres from the country file, square
  geometry from the locator), as simple vector shapes; no base map.
- **Scale**: ≤ 200 entrants, ≤ 20 contests listed, ≤ 1,000 archived rows per scheme, ≤ 30 archived
  schemes.
