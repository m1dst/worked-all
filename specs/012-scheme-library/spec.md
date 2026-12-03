# Feature Specification: Scheme Library

**Feature Branch**: `012-scheme-library`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Scheme library: the remaining WORKED_ALL_SPEC §6 "New Worked All ideas" as shipped presets (feature 012). Owner's choice (2026-12-03): "§6 scheme library". Every idea except Alphabet Soup is already expressible in the §5 vocabulary, so 012 proves it with presets, not engine work: Parks & Peaks, Kilometre Club, Worked All Fields, Worked All Zones, Worked All Satellites, GB Special-Event Hunter, Club Net Ladder, and Alphabet Soup (one new generic field: the last letter of the worked callsign's suffix). Where a sketch needs something the vocabulary can't express, the preset uses the nearest expressible rule and says so. Each preset validates, scores a hand-computed fixture in every runtime, renders readable rules text, and is selectable in `contest new` and the playground. An organisers' guide lists them. Synthetic data only; Free-plan budgets unchanged; nothing deploys; no new schema version."

## Context

WORKED_ALL_SPEC §6 lists eleven ideas for new Worked All schemes. Three are done:

- the "Worked All Continents series" is the WAE document with another continent;
- Callsign Bingo and Monthly Mini-Challenges were built in 011.

The rest are sketches. A club organiser who wants to run one next year has to work out the rules
document themselves, and nobody has proved that the engine scores them as the sketch intends.

Phase 4's outcome is "next year's scheme designed in an afternoon" (§12). A ready, tested starting
point for each idea is the shortest route there. An organiser picks a preset in the playground or
with `contest new`, reads its rules page, tries it on logs, adjusts it, and publishes it.

Seven of the ideas can be written today. One, Alphabet Soup, needs a fact the engine can't yet
read from a callsign: the last letter of its suffix. Constitution III says that is added as a
generic field, not as scheme-specific code. Some sketches also mention extras the vocabulary can't
express, such as a bonus per continent's fields. Where that happens, the preset says plainly what
it does instead, rather than quietly scoring something else.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Start next year's scheme from a ready preset (Priority: P1)

An organiser wants something new for 2028. In the playground they open the preset list and see
the new schemes beside the historical ones, each with a title and year. They choose "Worked All
Zones 2028", read its generated rules page, add the sample logs, see standings and awards, change
the dates, and download the document. Or, from the command line, they run
`contest new --from zones-2028 --id zones-2029`.

**Why this priority**: this is the outcome §12 phase 4 promises. Each preset is useful on its own.

**Independent Test**: for any one new preset:
- `contest new --from <preset>` gives a document that validates with no errors or warnings;
- the playground lists the preset, loads its sample logs, and its results equal the preset's
  hand-computed fixture.

**Acceptance Scenarios**:

1. **Given** the shipped presets, **When** an organiser opens the playground's starting points,
   **Then** every new preset is listed by title and year, and choosing one loads its document and
   rules page.
2. **Given** a new preset, **When** its sample logs are added in the playground, **Then** the
   standings and awards equal the hand-computed results of its fixture.
3. **Given** a new preset, **When** the organiser runs `contest new --from <preset> --id <id>`,
   **Then** the document is written with every date moved, and it validates with no warnings.

---

### User Story 2 - Every preset scores exactly as its sketch intends (Priority: P1)

The maintainer needs proof that each preset does what its §6 sketch says, so an organiser can
trust it. Each preset comes with a small set of synthetic logs, worked through by hand. The
expected scores, standings and awards are in a file written by hand, with the working in a README,
never generated from the engine's output. The tests compare the engine with those files in every
place it runs.

**Why this priority**: constitution VIII. A preset that isn't proven is a guess.

**Independent Test**: run the preset golden tests. Each new preset's fixture scores to its
hand-computed results, and its rules page equals its approved text, in Node, the Workers runtime
and a browser environment.

**Acceptance Scenarios**:

1. **Given** each new preset and its fixture, **When** the golden tests run, **Then** every board's
   scores, standings and awards equal the hand-computed file.
2. **Given** the same fixture, **When** it runs in the three runtimes, **Then** the results are
   identical.
3. **Given** every preset that existed before 012, **When** the tests run, **Then** its results and
   rules text are unchanged.
4. **Given** a fixture, **When** its README is read, **Then** it shows, contact by contact, why each
   one counts or doesn't.

---

### User Story 3 - Alphabet Soup: collect the last letter of every suffix (Priority: P2)

A beginner-friendly scheme in which every contact helps: collect the 26 letters A–Z, each the
last letter of a worked callsign's suffix (G4ABC gives C, M0KYB gives B). Each letter counts once
per band, and a bonus is earned for every band on which all 26 are complete. To score this, the
engine learns one new, generic fact about the worked callsign: its suffix's last letter.

**Why this priority**: the only idea needing engine work. It's small, but it changes the
vocabulary, so it carries an ADR-level decision and a version bump.

**Independent Test**: for a table of callsigns (plain, portable, with a foreign prefix, special
event, digit-only or letterless suffix), the new field gives the expected letter or nothing. The
Alphabet Soup preset scores its fixture to the hand-computed results.

**Acceptance Scenarios**:

1. **Given** G4ABC, M0KYB/P, F/G4ABC and GB2RS, **When** the suffix letter is read, **Then** it is
   C, B, C and S.
2. **Given** a callsign whose suffix has no letter, **When** it is read, **Then** there is no
   value, and the contact counts for nothing in Alphabet Soup, with the explanation saying why.
3. **Given** the new field, **When** any earlier preset is scored, **Then** its results are
   unchanged.
4. **Given** the field in a rules document, **When** the rules page is generated, **Then** it
   explains the field in words with an example ("G4ABC counts as C").

---

### User Story 4 - The organiser knows what each scheme needs from entrants' logs (Priority: P2)

Several schemes depend on data that not every logger exports:
- Parks & Peaks needs park or summit references;
- the Kilometre Club and Worked All Fields need locators;
- Satellites needs the satellite name and propagation mode.

The organiser reads a short scheme-library guide before choosing. For each preset it says what the
scheme rewards, which fields entrants' logs must carry (by their ADIF names), the scheme's caveats,
and where the preset differs from its §6 sketch.

**Why this priority**: choosing a scheme whose data entrants don't log gives empty leaderboards.

**Independent Test**: the guide has an entry for every new preset naming its required log fields,
and every §6 row in WORKED_ALL_SPEC points to its preset.

**Acceptance Scenarios**:

1. **Given** the guide, **When** an organiser reads a preset's entry, **Then** it names the ADIF
   fields entrants must log, and what happens to contacts without them.
2. **Given** a preset that uses the nearest expressible rule instead of its sketch's extra, **When**
   its guide entry, README and rules page are read, **Then** each says what the preset does
   instead.

---

### Edge Cases

- **Missing data:** a contact without the field a scheme counts (no locator for the Kilometre
  Club, no park reference, no satellite name) counts for nothing. Its explanation names the
  missing field.
- **Distance:** the distance needs both locators. A contact with only a four-character locator
  uses the square's centre, and the rules page says distances are approximate.
- **Special-event callsigns:** what makes a call "special event" follows the engine's existing
  named pattern. A short-prefix call that isn't special event doesn't count.
- **Club Net Ladder:** "worked on a club net" is expressed by the net's day and hours. A contact
  outside them doesn't count, and the rules page says when the nets are.
- **Alphabet Soup:** portable and foreign additions (/P, /M, F/) don't change the letter. A
  digit-only or letterless suffix gives no letter.
- **Synthetic fixtures** use the synthetic country file. Where a scheme needs an entity the
  synthetic file lacks, the fixture uses ones it has, and the README says so.
- **Dates:** a preset dated 2028 moved to 2029 by `contest new` keeps every segment and deadline
  consistent (008's moving rules, including 29 February).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The site MUST ship a preset for each of these §6 ideas, each a valid rules document
  dated 2028:
  - Parks & Peaks, as two presets (FR-005): Worked All Parks and Worked All Summits;
  - Around the World (Kilometre Club);
  - Worked All Fields;
  - Worked All Zones;
  - Worked All Satellites;
  - GB Special-Event Hunter;
  - Club Net Ladder;
  - Alphabet Soup.
- **FR-002**: Each preset MUST validate with no errors and no warnings, using only the §5
  vocabulary and the field FR-008 adds.
- **FR-003**: Each preset MUST have a fixture: synthetic entrants, logs and lists, an expected
  results file written by hand (scores, standings and awards for every board), a README showing the
  working, and an approved rules page. Fixtures MUST use synthetic data only.
- **FR-004**: Each preset MUST score its fixture to the hand-computed results, identically in
  every runtime the engine runs in, and its rules page MUST equal its approved text.
- **FR-005**: Where a §6 sketch asks for something the vocabulary can't express, the preset MUST
  use the nearest expressible rule. Its README, its rules text and the guide MUST say what it does
  instead. Known cases:
  - Worked All Fields: a bonus per continent's fields becomes a bonus for completing all 324
    fields;
  - Worked All Satellites: a leaderboard can't count a different thing from its contest, so the
    bonus for squares via satellite is left out. A note points organisers to a separate squares
    contest limited to satellite contacts (research R2);
  - Kilometre Club: an award can have at most ten places, so "an award for everyone reaching
    40,075 km" becomes an award for the ten highest scorers among those who reach it;
  - GB Special-Event Hunter: "UK special events" becomes special-event callsigns (the engine's
    named pattern) worked in the UK and Crown Dependencies, by country;
  - Parks & Peaks (owner's choice, 2026-12-03: "Two presets, no engine"): the sketch counts any
    POTA, WWFF or SOTA reference as one collection and gives a bonus for activating from the
    entrant's own reference. The vocabulary counts one field per contest and has no field for the
    entrant's own reference. So it becomes two presets:
    - **Worked All Parks:** POTA references;
    - **Worked All Summits:** SOTA references.

    Each counts worked stations in the UK and Crown Dependencies. Neither has an activation bonus,
    and WWFF is left out. Organisers can copy either one and point it at WWFF references.
- **FR-006**: Each preset MUST:
  - be listed by the playground's starting points, with sample logs taken from its fixture;
  - be accepted by 008's `contest new --from`, giving a document that validates once moved to
    another year.
- **FR-007**: The presets MUST cover each sketch's core:
  - **Kilometre Club:** points by distance, each station once, and an award for the ten highest
    scorers past 40,075 km (FR-005);
  - **Worked All Fields:** the 324 Maidenhead fields;
  - **Worked All Zones:** the 40 CQ zones, each once per band, with a bonus per band on which all
    40 are worked;
  - **Worked All Satellites:** satellite contacts only, collecting satellites by name;
  - **GB Special-Event Hunter:** special-event callsigns, each once;
  - **Club Net Ladder:** monthly periods counting club members worked during the club's nets, with
    a winner per month and a year table;
  - **Alphabet Soup:** the 26 letters, each once per band, with a bonus per completed alphabet.
- **FR-008**: The engine MUST gain one generic field: the last letter of the worked callsign's
  suffix.
  - It is read deterministically from the callsign with the shared callsign rules.
  - Portable, mobile and foreign additions are ignored.
  - A suffix with no letter gives no value.
  - It MUST be usable wherever fields are (entity, conditions, dimensions), with validation and
    rules-text wording.
  - The engine version changes as constitution III requires. The rules document's schema version
    MUST NOT change. Every earlier preset's results and rules text MUST stay unchanged.
- **FR-009**: The engine MUST NOT gain any other scheme-specific behaviour. Anything beyond FR-008
  (and FR-005's choice) is out of scope.
- **FR-010**: A scheme-library guide for organisers MUST list each new preset with:
  - what it rewards;
  - the ADIF fields entrants' logs must carry;
  - what happens to contacts without them;
  - its caveats;
  - where it differs from its sketch.
  WORKED_ALL_SPEC §6's rows MUST point to their presets.
- **FR-011**: Scoring any new preset MUST stay within the Free plan's budgets for an upload batch.
  This is measured for the heaviest one, distance scoring.
- **FR-012**: Nothing in this feature deploys or touches a real account. No real entrant data or
  real country file is committed.

### Key Entities

- **Preset**: a shipped rules document, with an id, a title, a year and what it collects. It is
  listed for organisers and copied for next year.
- **Fixture**: a preset's proof: synthetic entrants, logs and lists, hand-computed expected results
  with their working, and the approved rules page.
- **Suffix letter**: a new fact about a worked callsign. It is the last letter of its suffix, or
  nothing.
- **Scheme-library guide**: the organisers' overview of the presets, the log data each needs, and
  how each differs from its sketch.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All nine new presets (Parks & Peaks is two) validate with no warnings and score their
  fixtures to hand-computed results in all three runtimes.
- **SC-002**: Every preset that existed before 012 gives unchanged results and rules text.
- **SC-003**: From the playground's preset list, an organiser can load any new preset with its
  sample logs and see standings in under a minute.
- **SC-004**: `contest new --from` each new preset produces a valid document for the next year.
- **SC-005**: For a table of at least 20 callsign forms, the suffix letter matches the expected
  value every time.
- **SC-006**: An upload batch against the distance-scoring preset stays within the same Free-plan
  budget as WAE 2027's batch.
- **SC-007**: The guide names the required log fields for 100% of the new presets.

## Assumptions

- **Year:** presets are dated 2028, like 011's, so they are ready for next season.
- **Synthetic country file:** fixtures use it. Zones, fields and continents come from the entities
  it holds, and each README notes any reduced coverage.
- **UK restriction:** "UK" for the parks and summits presets means worked stations in the UK and
  Crown Dependencies, by country. The vocabulary has no named pattern for UK park or summit
  references.
- **Special event:** uses the engine's existing named pattern; no new pattern is added.
- **Club nets:** the Club Net Ladder assumes a weekly net on a fixed weekday and hours. Organisers
  change them in the document.
- **Groups:** presets are open to members with club groups, like 011's presets. Organisers adjust
  entry.
- **Help:** gains no new section, unless a preset needs entrant-facing guidance that its rules page
  doesn't give.
- **Dependencies:** the engine (002), presets and fixture harness, 008's `contest new`, and 010's
  playground. The radio-kit callsign parsing gives the suffix.
