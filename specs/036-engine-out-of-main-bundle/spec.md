# Feature Specification: Rules engine out of the main bundle

**Feature Branch**: `036-engine-out-of-main-bundle`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "036 rules engine out of the main bundle. Measured 2026-12-16 from a
source-map build: the site's main JavaScript chunk (≈150 KB gzipped) carries about 44 KB of the rules
engine … Goal: the first page (home, contest, leaderboard, results) loads without the engine's
compiler, validator, scorer and rules-text renderer; pages that need them load them on demand;
behaviour and scores unchanged. Target the main chunk at or below ~110 KB gzipped (measured), with
the check in the build guarding regressions. … Constraints: radio-kit unchanged unless needed; no
change to scoring results; Worker unaffected."

## Context

Every visitor downloads the site's main script before the first page appears. On 2026-12-16 it was
about 150 KB compressed. A source-map build split it roughly as follows (each part compressed on its
own, so the parts add to more than the whole):

| Part | Compressed |
| --- | --- |
| The page framework | ≈66 KB |
| The rules engine: rules text, checking, building and scoring contests, explanations | ≈44 KB |
| The site's own pages and components | ≈37 KB |
| radio-kit | ≈13 KB |

Most visitors only read contests, leaderboards and results. Those pages show scores the server has
already worked out, so most of the engine's work is never used on them. The pages that score in the
browser (playground, upload preview, cards and secrets, year stories, organiser previews) already
load separately. The engine reaches the main script through a few shared pieces. One known path is
the callsign letter tiles on the leaderboard and My Contacts, which need one small letter-value
helper. Marking the engine as safe to trim saved only about 2 KB, so other pieces on the
first-page path use engine code for real. Finding them is part of this work.

ADR-0038 (2026-12-16) raised the build's limit on the largest script from 150 KB to 200 KB as
headroom. This spec makes the real saving.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A first visit is lighter (Priority: P1)

Someone follows a link to a contest, its leaderboard or its results, often on a phone. The page
appears without downloading the code that builds, checks and scores contests.

**Why this priority**: it is the point of the work. Every visitor, member or not, pays for the main
script on every first visit.

**Independent Test**: build the site and measure the main script; open the home, contest,
leaderboard, results and My Contacts pages with network logging and confirm none of them fetches the
engine's building, checking or scoring code.

**Acceptance Scenarios**:

1. **Given** a fresh build, **When** the main script is measured compressed, **Then** it is at most
   110 KB.
2. **Given** a visitor with an empty cache, **When** they open a contest's leaderboard, **Then** the
   page shows the same standings, callsign tiles and letter values as before, and no script holding
   the engine's contest building, checking or scoring code is fetched.
3. **Given** a contest page that shows its rules in words, **When** it opens, **Then** the rules
   read exactly as before, whether the wording code comes with the page or loads separately.

---

### User Story 2 - Pages that need the engine still work (Priority: P1)

Entrants preview an upload, play with the rules playground, view their cards, secrets and year
stories; organisers preview contest changes. These pages load the engine when opened and behave
exactly as before.

**Why this priority**: the saving must not change any score, preview or message. It is equal first
with Story 1 because a lighter site that scores differently is a failure.

**Independent Test**: run the full existing test suite, the scoring parity tests and the browser
journeys for upload preview, playground, cards, secrets, year stories and organiser preview; all pass
unchanged.

**Acceptance Scenarios**:

1. **Given** a log, **When** it is previewed before upload, **Then** the preview matches what it
   shows today, contact for contact.
2. **Given** the playground with a draft contest, **When** it is run, **Then** results, issues and
   explanations are the same as today.
3. **Given** a slow connection, **When** a page that needs the engine is opened, **Then** it shows
   the site's usual loading state until the engine arrives, and a failed load shows the usual error
   with a way to retry.

---

### User Story 3 - It stays light (Priority: P2)

A later change that pulls the engine back into the main script is caught before it ships.

**Why this priority**: without a guard, the saving erodes one import at a time, as the old budget
did.

**Independent Test**: add a deliberate import of an engine scoring function to a first-page
component; the build or tests fail with a message that names the problem.

**Acceptance Scenarios**:

1. **Given** a change that makes the main script carry the engine's building, checking or scoring
   code, **When** the checks run, **Then** they fail and say which code got in.
2. **Given** this work is done, **When** the owner reviews the measured sizes, **Then** they can
   decide whether to lower the build's limit from 200 KB (ADR-0038). That decision is theirs and is
   not made by this spec.

### Edge Cases

- A page that needs the engine is opened directly by link, with nothing cached: it loads the engine
  itself and works.
- A visitor moves from the leaderboard to the playground: the engine loads once and is reused.
- A new site version is deployed while a visitor has the old one open and the old engine file is
  gone: the page shows the usual "reload for the new version" behaviour, not a blank screen.
- Callsign letter values on tiles must match the scorer's letter values exactly; if the small helper
  is copied or moved, the two must not be able to drift.
- Shared pages printed or shared as pictures (certificates, cards) still render complete.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The main script MUST NOT contain the engine's contest building (compile), checking
  (validate), scoring (map and reduce) or explanation code.
- **FR-002**: The main script SHOULD NOT contain the rules-in-words code. If a first-page view
  needs it, it MUST load with that view, not with every page.
- **FR-003**: The home, contest, leaderboard, results and My Contacts pages MUST look and behave as
  they do today.
- **FR-004**: Every page that uses the engine MUST load it when opened and MUST produce the same
  results, previews, issues, explanations and wording as today.
- **FR-005**: Callsign tiles MUST show the same letter values as the scorer uses, from one source of
  truth.
- **FR-006**: Loading the engine MUST use the site's existing loading and error states, including a
  retry.
- **FR-007**: The build MUST measure the main script and fail if it carries the engine code named in
  FR-001; the failure message MUST name what got in.
- **FR-008**: The Worker, the database and scoring on the server MUST be unchanged.
- **FR-009**: radio-kit SHOULD stay unchanged. If a kit change turns out to be needed, it MUST go
  through an owner-approved kit release.
- **FR-010**: The measured sizes before and after (main script and each engine piece) MUST be
  recorded, so the owner can decide on lowering the build's limit.

### Key Entities

- **Main script**: the code every visitor downloads before the first page appears.
- **Engine pieces**: the rules-in-words code, the small letter-value helper, and the building,
  checking, scoring and explanation code. Each may be loaded on its own.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The main script is at most 110 KB compressed, measured from a production build (down
  from about 150 KB).
- **SC-002**: Opening a leaderboard with an empty cache downloads at least 35 KB less compressed
  script than before.
- **SC-003**: All existing tests, scoring parity tests and browser journeys pass with no change to
  expected results.
- **SC-004**: A deliberate engine import into a first-page component is caught by the checks every
  time.
- **SC-005**: No page that uses the engine is more than one extra network round trip slower to
  become usable than today.

## Assumptions

- The leaderboard, results and My Contacts pages show scores computed on the server, so they need at
  most the letter-value helper, not the scorer. If research finds a first-page view that really
  scores in the browser, the plan records it and either moves that work or loads the engine for that
  view only.
- 110 KB is a target from the measured split (≈150 KB less most of the engine's ≈44 KB). The plan
  may adjust it with the measured result, and the owner agrees any change.
- The page framework (≈66 KB) is out of scope.
- The 200 KB build limit (ADR-0038) stays until the owner decides otherwise.
- The site's existing loading, error and new-version behaviour for separately loaded pages is reused.
