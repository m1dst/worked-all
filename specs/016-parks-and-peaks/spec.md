# Feature Specification: Worked All Parks & Peaks

**Feature Branch**: `016-parks-and-peaks`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Feature 016: Worked All Parks & Peaks in full (picked when the owner said "continue with 016": the last unblocked candidate from 013–015; the others are the 2025 comparison, which has no data, and War Machines on radio-kit, which needs approval for a read-only repository). WORKED_ALL_SPEC §6 sketches "Worked All Parks & Peaks": entity any of potaRef / wwffRef / sotaRef, UK-only, with a bonus for activating (the entrant's own MY_POTA_REF). 012 shipped it as two presets (parks-2028, summits-2028) with no engine work, by the owner's choice then ("Two presets, no engine"), because the vocabulary can't (a) collect several reference fields as one collection, or (b) read the entrant's own outdoor reference. 016 adds those as generic primitives (constitution III: an ADR, tests, an engine version bump) and ships the full scheme: (1) one collection made of park, summit and WWFF references, each counted once; a contact carrying more than one reference counts once (the engine's one credit per contact per leaderboard, ADR-0003), for the first in a stated order; (2) the entrant's own references (ADIF MY_POTA_REF, MY_SOTA_REF, MY_WWFF_REF) read at upload, kept with the contact, and usable in rules, so a contest can give a bonus for activating (operating from a park or summit); radio-kit's ADIF reader gains the three fields (local kit commits only, no push or tag; WorkedAll stays on its file: link); (3) a new preset parks-peaks-2028 with hand-worked synthetic fixtures scoring identically in every runtime, a generated rules page with golden text, a scheme-library guide entry, and selectable in contest new and the playground; parks-2028 and summits-2028 stay and score exactly as before; (4) every earlier preset and stored result is unchanged; logs uploaded before 016 simply have no own references; (5) constraints: synthetic data only; no personal data beyond what logs already carry; Free-plan budgets unchanged (no extra rows per contact); nothing deploys; schema stays contest@1 unless the vocabulary change needs a minor addition, stated in the ADR."

## Context

WORKED_ALL_SPEC §6 sketches **Worked All Parks & Peaks**:
- every park (POTA), WWFF area or summit (SOTA) you work counts, all as **one collection**;
- only stations in the UK and Crown Dependencies count;
- you earn a **bonus for activating**: operating from a park or summit yourself.

Feature 012 couldn't express that. The rules vocabulary counts one field per contest, and it has
no way to read where the entrant was operating from. So, by the owner's choice then ("Two presets,
no engine"), 012 shipped half of the idea:
- **Worked All Parks** (`parks-2028`) and **Worked All Summits** (`summits-2028`), as separate
  schemes;
- no WWFF;
- no activation bonus.

Both rules pages say so, and so does the scheme-library guide.

This feature adds the two missing building blocks to the rules vocabulary, for any contest to use,
and ships the scheme in full. Organisers want it because it gets members outdoors, and lets those
at home join in by hunting them.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One collection of parks, WWFF areas and summits (Priority: P1)

As an entrant in Worked All Parks & Peaks, every park, WWFF area and summit I work in the UK and
Crown Dependencies counts towards one total, each reference once. I don't need to enter separate
contests for parks and summits.

**Why this priority**: it is the core of the idea, and it is useful on its own, without the bonus.

**Independent Test**: upload a synthetic log with contacts carrying park, summit and WWFF
references (some repeated, one carrying both a park and a WWFF reference, one from outside the UK).
The score must equal the hand-worked count, and each contact's explanation must say which reference
it counted for, or why it didn't count.

**Acceptance Scenarios**:

1. **Given** a log with a contact for park GB-0001, one for summit G/LD-001 and one for WWFF area
   GFF-0001, **When** it is scored, **Then** the entrant has 3 references.
2. **Given** a second contact for GB-0001 on another day or band, **When** it is scored, **Then** it
   adds nothing, and its explanation names the earlier contact.
3. **Given** one contact carrying both a park reference and a WWFF reference, **When** it is
   scored, **Then** it counts once, for the reference that comes first in the published order, and
   the rules page states that order.
4. **Given** a contact with no park, summit or WWFF reference, **When** it is scored, **Then** it
   doesn't count, and its explanation says it has no reference.
5. **Given** a contact with a park reference worked with a station outside the UK and Crown
   Dependencies, **When** it is scored, **Then** it doesn't count, as in `parks-2028`.

---

### User Story 2 - A bonus for activating (Priority: P2)

As an entrant who operates from parks and summits, I earn a bonus for each place I activate, each
once in the season, on top of the references I work.

**Why this priority**: it is what "gets members outdoors"; but the scheme works without it.

**Independent Test**: upload a synthetic log in which some contacts carry the entrant's own park or
summit reference. The score must add the bonus once for each distinct place activated, and the
entrant's page must say how many places earned it.

**Acceptance Scenarios**:

1. **Given** a log with contacts made from park GB-0002 on two different days, and from summit
   G/SP-004, **When** it is scored, **Then** the entrant earns the activation bonus twice (two
   places), not three times.
2. **Given** a contact made from a park to another park (both references present), **When** it is
   scored, **Then** it counts for the worked reference as usual, and also counts towards the
   activation of the entrant's own park.
3. **Given** contacts carrying an own reference that don't count under the contest's contact rules
   (for example, outside the contest's dates), **When** they are scored, **Then** they earn no
   activation bonus.
4. **Given** a log uploaded before this feature, **When** it is scored again, **Then** it has no own
   references and earns no bonus, and its worked score is unchanged.

---

### User Story 3 - The organiser can use it and build on it (Priority: P2)

As an organiser, I can start a Worked All Parks & Peaks season from the scheme library, preview it
against sample logs in the playground, and read its rules page before opening it. I can also use
the two new building blocks in my own contests, for example a WWFF-only contest with an activation
bonus.

**Why this priority**: without it, the scheme exists only in tests.

**Independent Test**: create a contest from the new preset with `contest new`, check and preview it
against its sample logs, and open it in the playground. Then copy `parks-2028`, change it to count
WWFF references with an activation bonus, and confirm that it validates and scores a sample log as
worked by hand.

**Acceptance Scenarios**:

1. **Given** the scheme library, **When** the organiser lists starting points in the playground or
   in `contest new`, **Then** Worked All Parks & Peaks is offered, with sample logs.
2. **Given** the preset, **When** its rules page is generated, **Then** it explains the collection,
   the order used when a contact carries two references, the activation bonus, and the log fields
   each needs, in plain English, matching the agreed golden text.
3. **Given** the scheme-library guide, **When** an organiser reads the Parks & Peaks entry, **Then**
   it lists the log fields needed and any remaining difference from the §6 idea.

---

### User Story 4 - Nothing that exists changes (Priority: P1)

As the owner, every existing contest, preset, score and rules page stays exactly as it was.

**Why this priority**: published rules are frozen and results must be reproducible (constitution
V). WAE 2027 opens on 1 January 2027.

**Independent Test**: every existing preset's expected results pass unchanged, every rules text
is unchanged except the two reviewed changes of FR-013, and the acceptance audit (014) reports the
same status as before.

**Acceptance Scenarios**:

1. **Given** `parks-2028` and `summits-2028`, **When** they are scored and their rules pages
   generated, **Then** the results are identical to before. The texts differ only by the
   reference-list sentence and the notes pointing to the new scheme.
2. **Given** a stored contest's results, **When** the site is updated, **Then** no score changes.

### Edge Cases

- **A reference list in one field.** Logs may record two or more references in one field, comma
  separated (a "two-fer": a park that is also in another park). The contact counts once, for the
  first reference listed. The same applies to the entrant's own reference.
- **Mixed case and spaces.** References are compared ignoring case and surrounding spaces
  (`gb-0001` and `GB-0001` are the same park).
- **A summit reference in the park field**, or another wrong-looking value: counted as logged, as
  `parks-2028` does today. The rules page asks entrants to log references in the right fields.
- **An own reference with no worked reference.** An activator's contact with a home station counts
  towards the activation only; it adds no worked reference.
- **Replacing a log.** Replacing an upload recomputes both the references and the activations, as
  for any other scoring.
- **Operator credit.** When a contact counts for the operator rather than the station (the contest's
  existing station rules), the activation counts for that same entrant.
- **An entrant only activates.** An entrant whose every contact is made from their own park, with
  no worked references, has a score made only of activation bonuses, and appears on the
  leaderboard.

## Requirements *(mandatory)*

### Functional Requirements

**The collection (building block 1)**

- **FR-001**: A contest MUST be able to collect values from **several log fields as one
  collection**, naming the fields in order. A contact counts for the first named field that has a
  value; a contact with none of them doesn't count.
- **FR-002**: A contact MUST still count at most once per leaderboard (ADR-0003); the collection
  doesn't let one contact count for two references.
- **FR-003**: The contact's explanation MUST name the reference it counted for and which kind it
  is (park, WWFF area or summit), or say that it has none of the named fields.
- **FR-004**: The rules page MUST describe the collection in plain English, including the order
  used when a contact carries more than one reference.

**The entrant's own reference (building block 2)**

- **FR-005**: Uploads MUST read the entrant's own park, summit and WWFF references from the log
  (ADIF `MY_POTA_REF`, `MY_SOTA_REF`, `MY_WWFF_REF`) and keep them with each contact. Reading ADIF
  fields is the shared foundation's job (constitution VI), so the shared ADIF reader gains them.
- **FR-019**: The entrant's browser upload MUST send every optional log field the shared reader
  gives (the worked and own references, locators, satellite and propagation fields), and each upload
  request MUST stay within the existing size limit. Analysis found that the browser upload has
  never sent these fields: the organiser preview and the engine's fixtures did, so the 012 schemes'
  tests passed. Without this fix no activation could ever count, and 012's Parks, Summits,
  Kilometre Club and Satellites schemes would score nothing from a real upload. A test MUST upload
  through the same request entrants use.
- **FR-006**: Contest rules MUST be able to use the entrant's own references wherever they can use
  other log fields: in conditions, and as what a bonus is counted per.
- **FR-007**: A contest MUST be able to give a **bonus for each distinct own reference** (each
  place activated), counted once per entrant over the contest, from contacts that meet the
  contest's contact rules. Such a contact need not count towards the collection: a contact with a
  home station, which has no worked reference, still counts towards the activation.
- **FR-008**: The entrant's page MUST show how many places they activated and the bonus earned, as
  it does for other bonuses. Public pages show scores and totals only, not which places an entrant
  operated from.

**The scheme**

- **FR-009**: The scheme library MUST gain **Worked All Parks & Peaks** (`parks-peaks-2028`):
  - park, WWFF and summit references in one collection, in that order: park, then WWFF, then
    summit;
  - stations in the UK and Crown Dependencies only, as `parks-2028`;
  - 1 point per reference;
  - an activation bonus of 5 points per distinct park, WWFF area or summit activated;
  - an overall leaderboard and a winner award, as the other library schemes.
- **FR-010**: The preset MUST:
  - validate;
  - score hand-worked synthetic logs to the expected totals, identically wherever scoring runs
    (constitution IV and VIII);
  - generate a rules page matching agreed golden text;
  - be offered by `contest new --from` and the playground, with sample logs.
- **FR-011**: The scheme-library guide MUST gain an entry for it. The guide entries and the
  `text.notes` of `parks-2028` and `summits-2028` MUST point to it, instead of saying the full idea
  can't be expressed. Those two are scheme templates, not opened contests, so their notes may change
  (constitution V applies to opened contests).
- **FR-012**: WORKED_ALL_SPEC §6's table MUST record that Parks & Peaks is built in 016.

**Compatibility**

- **FR-013**: Every existing preset's expected results MUST be unchanged. Every existing preset's
  rules text MUST be unchanged too, with two exceptions, both reviewed:
  - `parks-2028` and `summits-2028` gain the sentence saying that the first reference of a list
    counts;
  - their notes point to the new scheme (FR-011).

  The one change in scoring behaviour is that a reference list (a "two-fer") now counts its first
  reference, where before the whole list counted as one odd reference. No sample log contains a
  list, and no opened contest uses these fields. The ADR records it.
- **FR-014**: Contacts uploaded before this feature MUST read as having no own references. No stored
  score changes because of this feature.
- **FR-015**: The change MUST be recorded in an ADR, with the engine's version raised (constitution
  III). If the contest document format needs an addition, it MUST be a backwards-compatible one
  that every existing document still passes, stated in the ADR.
- **FR-016**: The shared ADIF reader's change MUST stay a local radio-kit commit: no push, tag or
  visibility change without the owner's approval. WorkedAll keeps using its local link.

**Constraints**

- **FR-017**: Free plan: no extra stored rows per contact, and scoring work per contact stays
  within the existing budget (constitution I).
- **FR-018**: Synthetic data only in the repository; no real logs or references tied to a real
  person.

### Key Entities

- **Reference collection**: an ordered list of log fields whose first present value is what a
  contact counts for, with a label for each kind (park, WWFF area, summit).
- **Own reference**: the park, WWFF area or summit an entrant operated from, as their log records
  it for each contact. Belongs to the contact.
- **Activation**: a distinct own reference with at least one contact that meets the contest's
  contact rules; earns the bonus once per entrant.
- **Worked All Parks & Peaks preset** (`parks-peaks-2028`): the scheme-library document, its
  sample logs and its golden rules text.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An organiser can go from the scheme library to a previewed Parks & Peaks contest with
  sample logs in under 10 minutes, with no code change.
- **SC-002**: Every hand-worked sample log scores exactly as worked by hand, in every place scoring
  runs: 0 differences.
- **SC-003**: 100% of existing presets' expected results are unchanged, and every rules text is
  unchanged apart from FR-013's two reviewed changes.
- **SC-007**: A log uploaded through the entrant's upload page keeps every optional field the
  shared reader gives, its own references included.
- **SC-004**: An organiser can build a WWFF-only contest with an activation bonus from the
  building blocks alone, with no code change.
- **SC-005**: Uploading and scoring a 20,000-contact log stays within the Free plan's limits, as
  measured by the existing upload budget test.
- **SC-006**: The acceptance audit (`npm run acceptance`) reports no new gap.

## Assumptions

- **The order is park, WWFF, summit.** In the UK many parks are also WWFF areas, so a contact that
  carries both counts as the park. Summits rarely overlap with either. The order is stated in the
  rules, and an organiser can change it.
- **The bonus is 5 points per place**, a round number that makes activating worth roughly five
  hunted references. The organiser can change it.
- **An activation needs one contact that meets the contest's contact rules.** The programmes themselves set higher thresholds
  for their own awards (for example 10 contacts for a POTA activation, 4 for SOTA points). The
  scheme doesn't copy them, so a short outing still counts; the guide says so.
- **The worked station's location still decides "UK and Crown Dependencies"**, by its callsign's
  country, as in `parks-2028` (012 research R3).
- **Own references are not new personal data.** They are already in the entrant's own log, and are
  shown only to that entrant and the organiser, like the rest of the log.
- **Logs uploaded before 016 aren't re-read.** Uploaded files aren't kept, so an entrant who wants
  their activations counted uploads their log again.
- **Hand-entered contacts carry no own reference in 016.** The hand-entry form has no field for
  it; a later feature can add one.
- **The shared ADIF reader is changed in place**: a local radio-kit commit, used through the
  existing local link, as for earlier kit changes before the kit is public.

## Dependencies

- Feature 002 (rules engine), 005 (log upload), 010 (playground) and 012 (scheme library).
- radio-kit's ADIF reader (local repository, private; local commits only).
