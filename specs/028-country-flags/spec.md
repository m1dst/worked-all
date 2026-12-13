# Feature Specification: Country Flags

**Feature Branch**: `028-country-flags`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Country flags on the site. Show a small national flag beside country (DXCC entity) names wherever the site lists them, and beside entrants' callsigns. Owner's choices (2026-12-12): all of these places: (1) the entrant page's country grid; (2) the map and the "still to work" lists; (3) a country column with flag in My contacts and in the upload preview; (4) the rules page's list of countries/entities; and (5) a small flag beside callsigns on leaderboards, results, entrant pages and similar, worked out from the callsign's prefix using the contest's country file. Not on certificates. Flags are decorative: the country name or callsign stays as the text, so screen readers don't read the flag twice. Emoji flags don't show on Windows, so the flags are pictures served from the site itself (the site's security policy allows only its own images); no outside requests. Many DXCC entities aren't countries with their own flag (for example islands, territories, Antarctica, the UN in Geneva): each entity needs a sensible flag (its parent country's, or its own where it has one) or a neutral placeholder when none fits, and the mapping is maintained and testable. The entity-to-flag mapping and the flag pictures are generic radio code and belong in radio-kit. It must stay within the Free-plan budgets (no extra database queries per page for callsign flags beyond what the page already reads; small download size), meet WCAG AA, and work on phones."

## Background

Most contests on the site are about countries: in amateur radio a "country" is a DXCC entity, a
list of about 340 places kept for award purposes. Some are nations (France), some are parts of
nations (England, Scotland, Wales and Northern Ireland are separate entities), and some are islands,
territories or special places (the Azores, Antarctica, the United Nations in Geneva). The site
already knows each contact's entity from the published country file, and shows entity names in
several places as plain text.

The owner wants flags beside those names, and beside each entrant's callsign, so pages are quicker
to scan and look more like the rest of the hobby (logging programs and cluster pages commonly show
flags). Today the site shows no flags anywhere.

The site's principles shape how: no request to any outside service when a page loads (so no flag
service or web font of flags), pictures and data bundled with compatible licences, no colour as the
only way to tell things apart, nothing read twice by a screen reader, and the generic radio parts
(which flag belongs to which entity) shared with the club's other site through the shared radio
toolkit rather than copied.

## Clarifications

### Session 2026-12-12

- Q: Where should flags appear? → A: All of: the entrant page's country grid; the map and the
  "still to work" lists; a country column in My contacts and the upload preview; the rules page's
  list of countries; and beside entrants' callsigns on leaderboards, results, entrant pages and
  similar. Not on certificates.
- Q: How should the progress map show flags? → A: No flags on the map itself (its dots are too
  small); the country grid beside it carries them.
- Q: Which flag does Northern Ireland show? → A: The Union flag.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Flags beside country names (Priority: P1)

A visitor or entrant reading a page that lists countries (an entrant's country grid, the "What you
need next" list, the rules page's list of countries that count) sees a small flag before each
country's name, so they can find a country at a glance.

**Why this priority**: Country lists are the heart of a Worked All contest and the place flags help
most; every other story reuses the same flags.

**Independent Test**: Open an entrant page for a country contest and the contest's rules page;
every listed country has a flag (or the neutral placeholder) before its name, the names read the
same as before, and a screen reader announces each name once.

**Acceptance Scenarios**:

1. **Given** an entrant page for a contest scored by country, **When** it shows the progress grid,
   **Then** each row's country name has its flag before it, and the worked and needed marks are
   unchanged.
2. **Given** an entrant looking at their own page, **When** "What you need next" lists countries,
   **Then** each has its flag.
3. **Given** a contest whose countries that count are defined from the country file (for example
   "European countries"), **When** anyone opens its rules page, **Then** a list of those countries,
   each with its flag, is shown under the rules, sorted by name.
4. **Given** a country with no flag of its own and no suitable parent (for example Antarctica),
   **When** it is listed, **Then** it shows the neutral placeholder, the same size as a flag.
5. **Given** a contest scored by something other than country (grid squares, letters, Bingo
   cells), **When** its pages are shown, **Then** no flags appear in those lists.

---

### User Story 2 - Flags beside entrants' callsigns (Priority: P2)

Anyone reading a leaderboard, results table, award list or entrant page sees a small flag beside
each entrant's callsign, showing the country the callsign belongs to, so a club with members across
England, Scotland, Wales and abroad can see where entrants are at a glance.

**Why this priority**: It's on the busiest pages, but it depends on the flags from Story 1 and on
working out each callsign's country.

**Independent Test**: Open a leaderboard with entrants whose callsigns belong to different
countries (for example G, GM, GW and EI); each row has the right flag beside the callsign and
photo or badge, and the page makes no more database reads than before.

**Acceptance Scenarios**:

1. **Given** a leaderboard, **When** it shows G4ABC, GM4ABC and EI4ABC, **Then** they carry the
   flags of England, Scotland and Ireland.
2. **Given** a results page, **When** it shows award winners and final tables, **Then** each
   callsign has its flag, as on the leaderboard.
3. **Given** an entrant page, **When** it opens, **Then** the flag appears beside the callsign in
   the page heading.
4. **Given** a callsign whose country can't be worked out from the country file, **When** it is
   shown, **Then** it has no flag (not the placeholder), and nothing else on the row changes.
5. **Given** a certificate, **When** it is shown or printed, **Then** it has no flags.

---

### User Story 3 - A country column in My contacts and the upload preview (Priority: P3)

An entrant checking their own contacts, or previewing a log before uploading, sees a Country column
giving each worked station's country with its flag, so they can see why a contact did or didn't
count without looking the prefix up elsewhere.

**Why this priority**: Useful for entrants checking their own work; it adds a column rather than
decorating an existing name, so it touches more of the page.

**Independent Test**: Upload a log with contacts in several countries; the preview and My contacts
both show a Country column with name and flag for each contact, and "country not recognised"
contacts say so in that column.

**Acceptance Scenarios**:

1. **Given** an entrant's contacts in a contest scored by country, **When** they open My contacts,
   **Then** a Country column shows each contact's country name with its flag.
2. **Given** a log being previewed before upload, **When** the preview table appears, **Then** it
   has the same Country column, matching what My contacts will show after upload.
3. **Given** a contact whose country isn't recognised, **When** it is listed, **Then** the Country
   column says "Not recognised" with no flag.
4. **Given** a phone at 320 pixels wide, **When** either table is shown, **Then** the page doesn't
   scroll sideways (the table may scroll inside its own frame, as tables do today).

---

### User Story 4 - The progress map stays as it is (Priority: P4)

The progress map keeps its dots without flags: they are too small to hold one. The country grid
beside it, its full text alternative, carries the flags (Story 1).

**Why this priority**: It is a check that nothing changes, not new work.

**Independent Test**: The map looks and reads as before; the grid beside it has flags.

**Acceptance Scenarios**:

1. **Given** the progress map of a country contest, **When** it is shown, **Then** it has no flags,
   and its title and summary are unchanged.

### Edge Cases

- An entity whose flag is another country's (for example the Azores and Madeira show Portugal's
  flag, Corsica shows France's): the mapping says which, and tests pin it.
- An entity with its own recognised flag although part of another state (for example Scotland,
  Wales, the Faroe Islands, Greenland, Gibraltar): it shows its own flag.
- An entity that no longer exists (deleted DXCC entities appear in old logs): shows the
  placeholder if listed; such contacts don't count anyway.
- A new entity added to the country file after release: shows the placeholder until the mapping is
  updated, and an automated check lists any entity in the country file with no mapping.
- A callsign with a portable prefix or suffix (EA8/G4ABC, G4ABC/P): the entrant's callsign as
  registered decides the flag, in the same way the country file already decides its country.
- The flag picture fails to load: the name or callsign still shows; nothing shifts.
- High-contrast and forced-colours modes: flags stay as pictures; the text beside them is unchanged
  and still readable.
- A very long country name on a phone: the flag stays beside the first line and the name wraps.
- Printing a results page: flags may print; certificates never show them.

## Requirements *(mandatory)*

### Functional Requirements

**Flags and the mapping**

- **FR-001**: Every entity in the country file MUST map to exactly one of: its own flag, another
  entity's or nation's flag (stated in the mapping), or the neutral placeholder.
- **FR-002**: The mapping and the flag pictures MUST live in the shared radio toolkit, so the
  club's other site can use the same flags; Worked All MUST NOT keep its own copy.
- **FR-003**: An automated check MUST fail when an entity in the bundled country file has no entry
  in the mapping, and MUST report which.
- **FR-004**: The neutral placeholder MUST be visibly a placeholder (not a real flag), the same size
  as a flag.
- **FR-005**: Flag pictures MUST carry licences compatible with the site's open-source licence, and
  the site's licence notices MUST list them.

**Display**

- **FR-006**: Flags MUST be served from the site itself; showing them MUST NOT make any request to
  another site.
- **FR-007**: Flags MUST be decorative: the country name or callsign beside them stays the text, and
  assistive technology MUST NOT announce the flag as well.
- **FR-008**: Flags MUST appear only where the listed thing is a DXCC entity (a country); lists of
  grid squares, letters, Bingo cells, counties or other kinds MUST NOT show flags.
- **FR-009**: A flag MUST be the same small size wherever it appears beside text (about the height
  of a capital letter in that text), with a thin edge so white and pale flags show on the white
  background.
- **FR-010**: Pages MUST keep their current layout at 320 pixels wide and on desktop: no page
  scrolls sideways because of a flag, and rows don't jump when flags load.
- **FR-011**: Certificates (shown, printed or downloaded) MUST NOT show flags.

**Where flags appear**

- **FR-012**: The entrant page's progress grid MUST show each country row's flag before its name.
- **FR-013**: "What you need next" MUST show each country's flag before its name.
- **FR-014**: The rules page of a contest scored by country MUST list the countries that count,
  each with its flag, sorted by name, with how many there are; the list MAY be collapsed by default
  when it is long.
- **FR-015**: My contacts and the upload preview MUST have a Country column giving each worked
  station's country name with its flag, or "Not recognised" when the country file doesn't know it,
  in contests scored by country.
- **FR-016**: Leaderboards, results (award winners and final tables), entrant pages, and Hall of
  Fame entries for contests that have a country file, MUST show a flag beside each entrant's callsign, from the country the contest's country file
  gives that callsign.
- **FR-017**: When a callsign's country can't be worked out, no flag MUST show beside it (no
  placeholder), so an unknown is never shown as a real country.
- **FR-018**: The progress map MUST NOT show flags; the country grid beside it carries them
  (FR-012).

**Budgets**

- **FR-019**: Showing callsign flags MUST NOT add database reads to any page beyond those it already
  makes.
- **FR-020**: A page MUST download only the flags it shows, and a page of 200 leaderboard rows MUST
  add no more than 50 KB to what it downloads when flags are first shown, and nothing when they're
  cached.
- **FR-021**: Flags MUST be cached by browsers so a returning visitor doesn't download them again.

### Key Entities

- **Flag**: a small picture of a national or regional flag, identified by a short code; or the
  neutral placeholder.
- **Entity-to-flag mapping**: for each DXCC entity in the country file, which flag it shows and,
  where it borrows another's, a note of why. Kept in the shared radio toolkit, with a test against
  the country file.
- **Callsign's country**: the DXCC entity the contest's country file gives an entrant's callsign;
  worked out by the site, not stored by the entrant.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the entities in the bundled country file have a mapping entry, and the check
  of FR-003 passes.
- **SC-002**: On every page listed in FR-012 to FR-016, every country name and entrant callsign has
  its flag (or, for names, the placeholder), and none appear on certificates or on lists that
  aren't countries.
- **SC-003**: Loading a leaderboard, results page or entrant page makes the same number of database
  reads before and after this feature.
- **SC-004**: A first visit to a 200-row leaderboard downloads at most 50 KB more than before; a
  second visit downloads no flags.
- **SC-005**: Automated accessibility checks pass on every changed page, and a screen reader reads
  each country name and callsign exactly once.
- **SC-006**: No changed page scrolls sideways at 320 pixels wide.
- **SC-007**: No page makes a request to another site.

## Assumptions

- The DXCC entity list is the one in the published country file the site already imports; no other
  list of countries is needed.
- An entrant's flag comes from their registered callsign, worked out against the contest's country
  file as the site already does for contacts; entrants can't choose their own flag.
- England, Scotland and Wales show their own flags (St George's cross, the Saltire, the Welsh
  dragon); Guernsey, Jersey and the Isle of Man show their own. Northern Ireland, which has no
  official flag of its own, shows the Union flag (owner, 2026-12-12).
- Where an entity is a part of a nation with no widely used flag of its own, it shows the nation's
  flag; where it isn't part of any nation (Antarctica, international waters, the UN in Geneva and
  similar), it shows the placeholder unless an established flag exists (the UN flag for the UN
  entity, for example).
- Flags are small simple pictures; detail that can't be seen at that size may be simplified.
- The rules page list of countries is new: the rules page today says which countries count in
  words, without listing them.
- The War Machines site may adopt the shared flags later; this feature doesn't change it.
- The Hall of Fame shows archived published tables; flags appear there only where it shows an
  entrant's callsign with a country file to work it out from.

## Dependencies

- A new release of the shared radio toolkit with the flags and mapping, adopted deliberately (the
  owner approves each toolkit release).
- The country file already imported by the site.
