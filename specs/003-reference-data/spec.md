# Feature Specification: Reference Data

**Feature Branch**: `003-reference-data`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Reference data for Worked All (feature 003, WORKED_ALL_SPEC.md §8, decisions D2, D7, D9, D11): the versioned AD1C country file fetched automatically and regularly, compared with the previous version, applied to open contests that follow updates (results rebuilt, public changelog), pinned contests left alone, versions frozen when uploads close, the real file never committed; named lists (`members` synced daily from a CSV URL, callsign column only, plus admin additions and removals that survive the sync; `invited` clubs with a group per entry; static versioned lists shipped with the code, including the full lists the historical presets need, 002 T081), each with a change history so membership can be evaluated at QSO time or now; Maidenhead sets as valid sets; the reference snapshot the rules engine consumes, with each contest's results recording which versions produced them; admin operations for lists and country-file versions; all within the Cloudflare Free plan limits. Lessons from the Scrabble 2026 replay: membership callsigns must be validated (MOIEP with a letter O), and entries with designators (G4AJA/M0PBZ) resolve to base callsigns."

## Context

Every Worked All scheme depends on reference data the club doesn't write itself: which country a
callsign belongs to (and so which continent), who is a member, which clubs are invited, and the
fixed sets some schemes collect (UK and Irish squares, postcode areas, counties, parishes). The
rules engine (feature 002) already scores against a *snapshot* of this data. This feature keeps
that data correct, current and private, and makes every result traceable to the exact versions
that produced it (constitution V).

Actors: the **organiser** (club admin who runs contests), **entrants** (members and invited-club
operators), the **site** itself (scheduled work with no one watching), and the **club's
membership secretary**, who maintains the membership spreadsheet the site reads.

## Clarifications

### Session 2026-12-01

- Q: Who can see the membership lists? → A: Signed-in entrants and the organiser only; public pages
  show counts and callsigns already on public leaderboards (FR-019).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The country file stays current on its own (Priority: P1)

AD1C publishes a new country file every few weeks; its exact-call entries correct real callsigns
(an operator living abroad, a reassigned region). The site checks for a new version
automatically, accepts it only if it is complete and newer, records what changed, and applies it
to every open contest that follows updates. Entrants see the change in each contest's changelog
("Country file updated to 2027-03-14: R9X now counts as European Russia; 3 of your contacts
changed"). Contests pinned to a version, and contests whose uploads have closed, are untouched.

**Why this priority**: The first live contest (Worked All Europe 2027, D1) is scored entirely from
the country file (D9). Without this, the organiser must download and apply files by hand all year.

**Independent Test**: With a stored version and a newer published file, run the scheduled check;
the new version is stored with its source and date, a change summary is produced, an open
"follow" contest's affected scores change and its changelog shows the update, and a pinned
contest's scores do not.

**Acceptance Scenarios**:

1. **Given** the site holds version 2026-11-30 and version 2027-01-15 is published, **When** the
   scheduled check runs, **Then** 2027-01-15 is stored with its source address, publication date
   and time retrieved, and a summary of what changed (entities, prefixes and exact calls added or
   removed, and continent changes).
2. **Given** a stored newer version, **When** it is applied, **Then** every open contest whose rules
   follow country-file updates is re-scored for the contacts whose worked callsign now resolves
   differently, and its public changelog records the version, the time applied and the number of
   entrants whose totals changed.
3. **Given** a contest pinned to version 2026-11-30, **When** newer versions arrive, **Then** that
   contest keeps scoring with 2026-11-30.
4. **Given** a contest whose uploads closed on 5 December, **When** a version published on
   10 December arrives, **Then** the contest keeps the version it had when uploads closed.
5. **Given** the published file is unreachable, truncated, older than the current version or
   materially smaller, **When** the check runs, **Then** the current version stays in use and the
   organiser can see why the new file was refused.

---

### User Story 2 - The members list follows the club's spreadsheet (Priority: P1)

The membership secretary keeps the club's membership spreadsheet as they do today. The site reads
a configured copy of it once a day, takes only the callsign column, and updates the `members` list.
The organiser can add a callsign the spreadsheet lacks (a new member not yet entered) or remove
one it wrongly includes; those changes survive later syncs until the organiser withdraws them.
Every change is dated, so a member who joins in June doesn't earn credit for February contacts,
and a member who lapses in August keeps the credit they earned before (unless a contest says
membership is judged "now").

**Why this priority**: Who may enter (D2) and what counts in Worked All Members depend on this
list, and it changes all year.

**Independent Test**: Point the sync at a test spreadsheet; add, remove and malform rows; run the
sync; check the list, its dated history, the report of rejected rows, and that organiser
additions and removals persist across syncs.

**Acceptance Scenarios**:

1. **Given** a spreadsheet with callsigns in a column named "Callsign" (and other columns with
   names and emails), **When** the sync runs, **Then** only the callsigns are read and stored, and
   nothing else from the spreadsheet is kept or logged.
2. **Given** the spreadsheet lists "MOIEP" (a letter O for a zero), **When** the sync runs,
   **Then** the row is rejected as not a valid callsign and appears in the sync report; the rest of
   the list is applied.
3. **Given** a row "G4AJA/M0PBZ" or "m0kyb/p ", **When** the sync runs, **Then** it is stored as the
   base callsign (G4AJA, M0KYB) and the report notes the normalisation.
4. **Given** G0ABC first appears in the spreadsheet on 20 June, **When** a Members contest judges
   membership at QSO time, **Then** a contact with G0ABC on 1 June doesn't count as a member contact
   and one on 21 June does. **And** if the organiser records that G0ABC joined on 1 June, the 1 June
   contact counts and affected results are re-scored.
5. **Given** the organiser removed G9XYZ from the list, **When** later syncs still find G9XYZ in
   the spreadsheet, **Then** G9XYZ stays removed until the organiser withdraws the removal.
6. **Given** a sync would remove more than a fifth of the list at once (for example, a column was
   renamed or the sheet was emptied), **When** it runs, **Then** nothing is removed, the organiser is
   told, and the previous list stays in force until they confirm.

---

### User Story 3 - Invited clubs and their groups (Priority: P2)

Some schemes accept members of invited clubs (Swindon, Andover in 2022–2023) and run a leaderboard
per club. The organiser maintains each invited club's callsigns, each tagged with its club, either
by importing a list the club sends or from a spreadsheet address the club provides.

**Why this priority**: Needed for club leaderboards and invited entry, but WAE 2027 can open with
members alone if invited lists arrive late.

**Independent Test**: Import two clubs' callsign lists, check each entry carries its club, and that
a contest's "Swindon" leaderboard includes exactly the Swindon entrants.

**Acceptance Scenarios**:

1. **Given** a list of Andover callsigns, **When** the organiser imports it as group "ANDOVER" into
   `invited`, **Then** each callsign is stored with that group, invalid callsigns are reported, and
   the change is dated.
2. **Given** a callsign appears in both `members` and `invited`, **When** a contest assigns groups,
   **Then** the rule in the contest decides which group applies, and the organiser can see the
   overlap in the list report.

---

### User Story 4 - Fixed lists ship with the software (Priority: P2)

Several schemes collect from a fixed set: UK and Irish locator squares, UK postcode areas, the 88
counties of the 2015 form, and the 2023 parishes. These lists are part of the software, versioned
and sourced, so every installation has them and the historical presets score against the full
lists rather than test subsets (002 T081).

**Why this priority**: Required to prove the historical presets fully (002 SC-001) and to offer
those schemes again; not needed for WAE 2027.

**Independent Test**: Each fixed list has a version, a source and a count; each historical preset
validates against them, and its fixture scores to hand-computed results with the full list.

**Acceptance Scenarios**:

1. **Given** the shipped lists, **When** an organiser lists reference data, **Then** each fixed list
   shows its name, version, number of entries and source.
2. **Given** the historical presets, **When** their fixtures are scored with the full lists,
   **Then** every result matches its hand-computed expectation.
3. **Given** a contest that defines its valid set as Maidenhead squares within named fields (e.g.
   IO and JO squares), **When** it is validated, **Then** the set is computed from the definition,
   with its size shown on the rules page, without a shipped list.

---

### User Story 5 - Every result says which data produced it (Priority: P2)

Each contest's results record the country-file version and the version of every list they were
scored with. Anyone can re-score a closed contest from its stored contacts and those recorded
versions and get identical results, years later.

**Why this priority**: Constitution IV and V; the basis for trusting automatic updates.

**Independent Test**: Score a contest, apply a country-file update and a list change, close it,
then rebuild it from scratch with its recorded versions; the results are identical.

**Acceptance Scenarios**:

1. **Given** a contest's results, **When** anyone views its changelog, **Then** they see each
   reference-data version applied and when.
2. **Given** a closed contest, **When** the organiser rebuilds it from its stored contacts,
   **Then** the rebuild uses the recorded versions, not today's, and matches the stored results
   exactly.

---

### User Story 6 - The organiser can inspect and steer reference data (Priority: P3)

The organiser can see every version of the country file and every list, compare two versions,
add or remove members, refresh the country file or membership now instead of waiting, and pin a
draft contest to a country-file version. Every change records who made it, when and why.

**Why this priority**: The automatic paths (US1, US2) cover the normal year; these operations
cover mistakes and special cases. Feature 008 builds the full organiser tool on them.

**Independent Test**: Perform each operation through the organiser tooling and check its effect
and its audit record.

**Acceptance Scenarios**:

1. **Given** two stored country-file versions, **When** the organiser compares them, **Then** they
   see entities, prefixes and exact calls added or removed, and continent changes.
2. **Given** the organiser adds M7NEW with reason "joined 3 March, sheet not yet updated" and date
   3 March, **When** the change is saved, **Then** the list history, the audit trail and affected
   results reflect it.
3. **Given** a draft contest, **When** the organiser pins it to the current country-file version,
   **Then** later versions don't apply to it, and its rules page says which version it uses.

---

### Edge Cases

- **Country file**: unreachable source, a partial download, an older or same version, a file that
  parses but has collapsed (far fewer entities), two new versions published between checks (the
  latest is applied; both are recorded), and an update that changes nothing any contest uses (no
  re-scoring, still recorded).
- **Pinned version unavailable**: a contest pinned to a version the installation doesn't hold
  cannot open; the organiser is told which version is missing.
- **Spreadsheet**: unreachable or not a spreadsheet (previous list stays, organiser told); the
  callsign column missing or renamed; blank rows; duplicates (one entry); lower case and spaces;
  invalid callsigns (rejected and reported); designators (base callsign stored, noted); a callsign
  removed and re-added (two dated periods of membership); the sheet briefly published empty.
- **Organiser overrides vs sync**: an added callsign that later appears in the sheet (one entry,
  the override becomes redundant and is reported); a removed callsign the sheet still lists (stays
  removed).
- **After close**: list or country-file changes after a contest's uploads close don't change that
  contest. Organiser adjustments after close are feature 007's audited adjustments, not list edits.
- **Membership "now"**: a contest judging membership now changes when the list changes, until
  uploads close; the changelog says so.
- **Large changes**: an update that changes the entity of many callsigns re-scores only the contacts
  with those callsigns, spread over scheduled runs if needed, and the contest page shows that a
  re-score is in progress.
- **Real file never committed**: the country file is installation data; the repository holds only
  synthetic test files.

## Requirements *(mandatory)*

### Functional Requirements

**Country file**

- **FR-001**: The site MUST check the published AD1C country file at least daily without organiser
  action, and MUST accept a file only if it parses completely, is newer than the current version,
  and passes sanity checks (radio-kit's updater, 001 FR-027).
- **FR-002**: Each accepted version MUST be stored with its version identifier (from the file's
  version marker), its publication date, the source address, the time retrieved, and a summary of
  changes against the previous version.
- **FR-003**: A refused file MUST NOT replace the current version; the reason MUST be recorded and
  visible to the organiser.
- **FR-004**: A new version MUST be applied to every open contest whose rules follow country-file
  updates, re-scoring only contacts whose worked callsign resolves to a different country or
  continent under the new version, and recording in the contest's public changelog the version,
  the time applied and how many entrants' totals changed.
- **FR-005**: Contests pinned to a version MUST keep it. A contest MUST NOT open while pinned to a
  version the installation doesn't hold.
- **FR-006**: When a contest's uploads close, the country-file version in force MUST be frozen for
  that contest (constitution V).
- **FR-007**: The real country file MUST NOT be committed to the repository; tests use synthetic
  files.

**Named lists**

- **FR-010**: The site MUST sync the `members` list at least daily from an organiser-configured
  spreadsheet address, reading only the callsign column, which the organiser names.
- **FR-011**: Only callsigns, an optional group, and dated membership periods MAY be stored for any
  list entry (constitution VII). Spreadsheet contents other than the callsign column MUST NOT be
  stored or logged, and the spreadsheet address MUST be treated as a secret.
- **FR-012**: Every list entry MUST be validated as a callsign. Invalid entries are rejected and
  reported; entries with designators are stored as their base callsign and the normalisation
  reported; duplicates collapse to one entry.
- **FR-013**: Each sync MUST produce a report (added, removed, rejected, normalised, unchanged
  counts and the affected callsigns), visible to the organiser.
- **FR-014**: The organiser MUST be able to add or remove a list entry with a reason and an
  effective date. Additions and removals MUST persist across syncs until the organiser withdraws
  them.
- **FR-015**: A sync that would remove more than 20% of a list's current entries MUST NOT be
  applied until the organiser confirms it; the previous list stays in force. For `invited`, the
  20% is measured per club, against that club's current entries.
- **FR-016**: Every list MUST keep a dated history of membership so that membership can be
  evaluated at the time of each contact (the default) or at the present moment, as each contest's
  rules declare. A callsign added by sync is a member from the date of the sync that first found
  it, unless the organiser records an earlier date; entries present at the first sync count as
  members from the start of recorded history.
- **FR-017**: The `invited` list MUST hold callsigns tagged with their club (group). The organiser
  MUST be able to replace one club's entries from an imported list, or sync them from a
  spreadsheet address the same way as `members`.
- **FR-018**: A change to a list MUST re-score only the affected contacts or entrants of open
  contests that use that list, with the change recorded in each affected contest's changelog.
- **FR-019**: The contents of the `members` and `invited` lists MUST be visible only to signed-in
  entrants (who can see the full lists and the members they still need) and the organiser. Public
  pages MAY show list sizes, and callsigns that already appear on public leaderboards, but MUST NOT
  publish the lists themselves. (Clarified 2026-12-01: option B.)

**Fixed lists and sets**

- **FR-020**: The software MUST ship these fixed lists, each with a version, a source and an entry
  count: UK and Irish locator squares (including the Channel Islands and Isle of Man), UK postcode
  areas (England, Wales, Scotland and Northern Ireland), the 88 counties of the 2015 Worked All
  Counties form, and the 2023 Worked All Parishes parishes.
- **FR-021**: Any further list a historical preset needs MUST also ship in full, so that every
  historical preset's fixture scores with full lists rather than subsets (002 T081).
- **FR-022**: Maidenhead sets defined by fields and level in a contest's rules MUST be computed from
  the definition, with no shipped list.
- **FR-023**: Changing a shipped list MUST produce a new version; contests already using the old
  version keep it until reopened under an audited rules amendment.

**Snapshot and provenance**

- **FR-030**: For any contest and moment, the site MUST be able to assemble the reference snapshot
  the rules engine consumes: the country table and every list the contest uses, at the versions in
  force for that contest.
- **FR-031**: A contest's results MUST record the country-file version and each list version they
  were scored with, and each version change with the time it was applied.
- **FR-032**: Rebuilding any contest from its stored contacts with its recorded versions MUST
  reproduce its results exactly.
- **FR-033**: Stored versions in use by any contest, open or closed, MUST NOT be deleted.

**Organiser operations**

- **FR-040**: The organiser MUST be able to: list reference data and versions; compare two versions
  of the country file or of a list; trigger a country-file check or a membership sync now; add,
  remove and withdraw list overrides; import an invited club's list; confirm a held sync; and pin a
  draft contest to a country-file version.
- **FR-041**: Every organiser change to reference data MUST record who, when, what and why.
- **FR-042**: These operations MUST be available to feature 008's organiser tooling without
  depending on the public website.

**Budget**

- **FR-050**: Scheduled reference-data work MUST stay within the Free-plan limits recorded in
  `docs/FREE_TIER_BUDGET.md`, including the five scheduled triggers per account, 10 ms of CPU per
  invocation, and the daily rows-written allowance; work too large for one run MUST be split across
  runs and resume where it left off.

### Key Entities

- **Country file version**: an accepted AD1C file. Identifier, publication date, source, time
  retrieved, change summary against the previous version, and the compiled table the engine uses.
- **Refused file record**: a check that didn't produce a version. Time, reason, version seen.
- **List**: a named set (`members`, `invited`, or a fixed list), with kind (synced, organiser-managed
  or shipped), source and versions.
- **List entry**: a callsign or value, an optional group, and one or more dated membership periods.
- **List override**: an organiser addition or removal with reason, effective date and author,
  active until withdrawn.
- **Sync run**: one membership sync. Time, outcome (applied, held, failed), counts and the
  callsigns affected.
- **Contest reference policy**: per contest, follow or pinned for the country file, membership at
  QSO time or now, the versions in force and, after close, the frozen versions.
- **Changelog entry**: a public, dated record that a contest's reference data changed, with the
  effect on results.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A newly published country file is in use by every following open contest within 48
  hours, with no organiser action, and its change is in each contest's public changelog.
- **SC-002**: In fault tests (unreachable, truncated, older, collapsed file; unreachable,
  renamed-column, emptied spreadsheet), the reference data in force is never replaced by a bad
  version: 100% of cases keep the previous version and record why.
- **SC-003**: A change in the membership spreadsheet is reflected in entry eligibility and scoring
  within 24 hours, and 100% of organiser overrides survive subsequent syncs.
- **SC-004**: Rebuilding a closed contest from its recorded versions reproduces its stored results
  exactly, including after country-file and list changes during the contest.
- **SC-005**: Every historical preset scores its fixture with full shipped lists to its
  hand-computed results (completes 002 SC-001 and T081).
- **SC-006**: On a normal day, reference-data work uses no more than 10% of the daily database
  write allowance, and no scheduled run exceeds the per-invocation limits.
- **SC-007**: An inspection of stored data and logs finds no personal data from the membership
  spreadsheet other than callsigns.
- **SC-008**: An organiser can find why a given callsign is or isn't a member on a given date, or
  why a contact's country changed, in under two minutes.

## Assumptions

- The membership spreadsheet is reachable by the site at a URL without interactive sign-in (for
  example a published-to-web CSV link), and has one column of callsigns; the organiser sets the
  URL and the column name during setup. Its owner is responsible for what else it contains.
- Invited clubs send callsign lists to the organiser, or publish their own spreadsheet; either is
  supported.
- AD1C's file stays at its current address and format, and is published every few weeks. Version
  freshness within 48 hours is sufficient; the source is not polled more than a few times a day.
- Where the daily check and the file processing run, within the Free-plan limits, is a planning
  decision; the requirement is that it happens without organiser action.
- The fixed lists come from public, freely usable sources (SDARC's past scheme pages and published
  geographic lists), with provenance recorded. The 2023 parishes are those on the 2023 score sheet.
- The Europe schemes use the country file, not lists (D11). Historical schemes use today's lists
  and conventions where the old ones are not available.
- The rules engine already evaluates dated list entries (002); this feature supplies the dates.
- Archive schemes from D7 (Parishes 2023, UK/EI Locators 2016, Members 2016) already exist as
  presets (002); this feature supplies their full lists. Hall-of-fame entries are feature 007.
- Contest opening, closing and the public changelog page belong to features 006 and 007; this
  feature supplies the reference-data entries they show.
