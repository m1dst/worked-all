# Feature Specification: DXCC reference corpus

**Feature Branch**: `020-dxcc-reference-corpus`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Feature 020: DXCC reference corpus (picked by the owner on 2026-12-04; finishes 001 T045–T047, FR-025, FR-026, SC-003, SC-004). Prove radio-kit's DXCC country lookup against the country file itself (decision D11: not against the old SdarcFunctions lookup) and measure its speed. (1) A corpus generator in the kit builds, from a given AD1C cty.dat, at least 2,000 test callsigns: every alias prefix with a synthetic suffix chosen so no longer alias also matches (expected: that alias's entity, continent and CQ/ITU zones after its overrides), every exact call (expected: its entry), plus hand-verified special cases from 001's edge cases kept in a committed file (portable prefixes like EA8/DL1ABC/P, /MM and /AM, /QRP, call-area digit designators like M1ABC/3, the =VER marker not being a callsign, WPX calls with no digit). Synthetic callsigns only; the owner's own callsign is not used. Optional extra input: a private list of calls from data/private (never committed). (2) A kit test runs the corpus and requires 100% agreement; with no local cty.dat it uses the committed synthetic fixture and says so. (3) Run it against the real file already on this machine (radio-kit/.cache/cty.dat, version 20261130, git-ignored, downloaded 2026-12-01; no new download), fix every kit bug it reveals in local kit commits with a test each, and commit only a summary (file version, call counts by kind, agreement, any fixes) under radio-kit/docs/corpus/, never the file. A lookup change that would change scores of a published Worked All contest is put to the owner first. (4) A benchmark in the Workers runtime: load a compiled table built from the local file once per process, and classify 500 QSOs; record the times against 001's targets (load under 2 ms, 500 lookups under 1 ms) and Worked All's free-tier budget per request; 001's Node probe measured about 4.1 ms load, so if a target isn't met, either make it faster without changing results or put the target to the owner. Constraints: kit changes are local commits; Worked All changes only in records (001 tasks, traceability, FREE_TIER_BUDGET numbers if they change); nothing pushed; the real cty.dat is never committed (kit ADR-0005); the optional .NET parity tool is out of scope; AD1C's terms remain an owner gate (001 T056)."

## Context

Worked All scores most of its contests by country: Worked All Europe counts the DXCC entities an
entrant works, and every contact's country comes from radio-kit's lookup over AD1C's country file
(`cty.dat`). A wrong lookup is a wrong score.

Feature 001 tested the lookup with small synthetic files and hand-picked calls. It planned two
things it didn't do:
- **A reference corpus** (001 FR-025, SC-003): thousands of calls built from the real file, each
  expected to resolve to the file's own entry. Decision D11 made the file itself the reference,
  not the club's old lookup.
- **A benchmark** (001 FR-026, SC-004): how long it takes to load the table and to classify an
  upload batch, in the Workers runtime the site runs in.

The real file (version 20261130) is already on this computer, git-ignored, from 1 December. This
feature uses it and commits only a summary of the results (kit ADR-0005: the file is never
committed).

Worked All has measured the table load at 3.3–4.75 ms in the Workers runtime, within its own budget
of 4 ms per cold start, but above 001's aim of 2 ms. This feature records the kit's own numbers and
settles that target.

## Clarifications

### Session 2026-12-04

- Q: Which feature next? → A: the DXCC reference corpus (the owner; told that AC5 is already met,
  so large-log preview speed isn't needed).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every entry in the country file resolves to itself (Priority: P1)

A maintainer builds the corpus from the current country file and runs it. Every alias prefix (with
a made-up suffix) and every exact call resolves to the entry the file gives it: the same entity,
continent and zones, after the alias's own overrides. Any disagreement is a kit bug, fixed with a
test.

**Why this priority**: country lookups decide most Worked All scores; this is the proof that the
lookup reads the file correctly, entry by entry.

**Independent Test**: build the corpus from the local file, run it, and see 100% agreement over at
least 2,000 calls; break one alias in a copy of the file in memory and see the run name it.

**Acceptance Scenarios**:

1. **Given** the current country file, **When** the corpus is built, **Then** it holds one call
   per alias prefix and one per exact call, at least 2,000 in all, each with its expected entity,
   continent, CQ zone and ITU zone.
2. **Given** an alias prefix, **When** its corpus call is made, **Then** the suffix is chosen so
   that no longer alias in the file also matches the call.
3. **Given** the corpus, **When** it is run, **Then** every call resolves as expected; a
   disagreement names the call, the expected and the actual entry.
4. **Given** a disagreement caused by the kit, **When** it is fixed, **Then** a test covers it and
   the corpus agrees again; a fix that would change any published Worked All contest's scores is
   put to the owner first.

---

### User Story 2 - The awkward calls behave as documented (Priority: P1)

The calls that trip lookups up resolve as 001's edge cases say: portable prefixes
(`EA8/DL1ABC/P`), maritime and aeronautical mobile (`/MM`, `/AM`), `/QRP` and other suffixes that
aren't locations, call-area digits (`M1ABC/3`), special-event calls, and the file's version marker
(`=VER…`), which is never a callsign.

**Why this priority**: these are the calls that differ between programs; each one's expected
result is written down once and checked every time.

**Independent Test**: run the special cases against the local file and the synthetic fixture.

**Acceptance Scenarios**:

1. **Given** the committed list of special cases, **When** they are run, **Then** each resolves to
   its hand-verified result, with the reason for it recorded beside it.
2. **Given** the version marker, **When** it is looked up as a call, **Then** it isn't treated as
   an exact call.

---

### User Story 3 - Lookups are fast enough for an upload (Priority: P2)

A club's site loads the country table once and classifies a 500-contact upload batch. A benchmark
in the site's own runtime measures both and compares them with 001's targets and Worked All's
budget.

**Why this priority**: the Free plan limits each request's processing time (constitution I); the
benchmark shows the lookup fits.

**Independent Test**: run the benchmark with the local file; without it, the benchmark says it is
skipping and why.

**Acceptance Scenarios**:

1. **Given** the local file, **When** the benchmark runs, **Then** it reports the table's load time
   and the time to classify 500 contacts, over several runs, with the median.
2. **Given** 001's targets (load under 2 ms; 500 lookups under 1 ms), **When** a target isn't met,
   **Then** the load or lookup is made faster without changing any result, or the target is put to
   the owner with the measurements.
3. **Given** Worked All's free-tier budget, **When** the numbers change, **Then** the budget
   document is updated.

---

### User Story 4 - Anyone can rerun it on a new file (Priority: P3)

When AD1C publishes a new file, a maintainer runs one command against it and gets the same report.
The kit's test runs on every change, against the local file when present and the synthetic fixture
otherwise.

**Why this priority**: the corpus is only useful if it runs before each country-file or lookup
change.

**Independent Test**: run the command against the synthetic fixture and the local file; run the
kit's tests with and without the local file.

**Acceptance Scenarios**:

1. **Given** a country file, **When** the corpus command runs, **Then** it prints the file's
   version, the call counts by kind and the agreement, and writes no copy of the file.
2. **Given** no local file, **When** the kit's tests run, **Then** the corpus test uses the
   committed synthetic fixture and says so.
3. **Given** a private list of calls (from `data/private/`), **When** it is passed as extra input,
   **Then** those calls are reported (not required to agree, since they have no expected answer),
   and the list is never committed.

---

### Edge Cases

- **An alias with no free suffix**: if every reasonable suffix makes a longer alias match, the
  alias is listed as "covered by a longer alias" and counted separately, not silently skipped.
- **Duplicate aliases** in the file: the first wins (001's rule); the corpus expects the first.
- **Aliases with overrides** (zones, continent, position): the expected result includes them.
- **Exact calls that are also prefixes** of other calls: the exact call is expected for itself; a
  longer call isn't affected.
- **Entities marked for CQ/WAE lists only** (`*`): expected as the file marks them.
- **The private extra list** may contain malformed calls; they are reported as invalid, not
  failures.
- **No local file**: the real-file run is skipped with a notice; the synthetic run still gates.
- **Timing noise**: benchmark numbers vary with machine load; the median of several runs is
  recorded, with the machine, the date and the file version.

## Requirements *(mandatory)*

### Functional Requirements

**The corpus (001 FR-025, SC-003)**

- **FR-001**: The kit MUST build a corpus from a given country file: one call per alias prefix
  with a synthetic suffix, one per exact call, plus the committed special cases, at least 2,000
  calls for the current file.
- **FR-002**: Each corpus call MUST carry the file's own expected result: entity, continent, CQ
  zone and ITU zone, after the alias's overrides.
- **FR-003**: Synthetic suffixes MUST be chosen so no longer alias also matches the call. An alias
  for which none can be found MUST be reported separately.
- **FR-004**: The special cases (portable prefixes, `/MM`, `/AM`, `/QRP` and other non-location
  suffixes, call-area digits, special-event calls, the version marker, WPX calls with no digit)
  MUST be kept in a committed file with each expected result and its reason. They MUST use
  synthetic callsigns, never the owner's own.
- **FR-005**: A kit test MUST run the corpus and require 100% agreement, against the local file
  when present and the committed synthetic fixture always.
- **FR-006**: A command MUST run the corpus against a given file and print its version, counts by
  kind and agreement. It MUST NOT write the file anywhere. An optional private call list MAY be
  added, reported but not required to agree.

**The real file and fixes**

- **FR-007**: The corpus MUST be run against the local file (version 20261130). Every
  disagreement caused by the kit MUST be fixed in a local kit commit with a test. A fix that would
  change any published Worked All contest's scores MUST be put to the owner first.
- **FR-008**: A summary of the run (file version and date, counts by kind, agreement, fixes) MUST
  be committed under the kit's `docs/corpus/`; the file itself MUST NOT be.

**The benchmark (001 FR-026, SC-004)**

- **FR-009**: A benchmark in the Workers runtime MUST measure loading the compiled table once and
  classifying 500 contacts (country lookup including callsign normalisation), with the local file,
  reporting the median of several runs. Without the
  local file it MUST skip with a notice.
- **FR-010**: The results MUST be compared with 001's targets (load under 2 ms; 500 lookups under
  1 ms). A target that isn't met MUST be met by a faster method that gives identical results
  (proven by the corpus), or put to the owner with the measurements.
- **FR-011**: Worked All's free-tier budget document MUST be updated if its recorded numbers
  change.

**Boundaries**

- **FR-012**: Kit changes MUST be local commits. Worked All changes MUST be records only (001's
  tasks, traceability, the budget document). Nothing is pushed or downloaded.
- **FR-013**: The kit's tests and Worked All's full checks MUST pass. No published contest's
  results may change without the owner.

### Key Entities

- **Country file**: AD1C's `cty.dat`, with a version, entities, alias prefixes (with overrides) and
  exact calls.
- **Corpus call**: a callsign, how it was made (alias, exact call, special case, private), and its
  expected entity, continent and zones.
- **Special case**: a hand-verified call with its expected result and the reason.
- **Corpus summary**: the committed record of a run: file version and date, counts, agreement,
  fixes.
- **Benchmark result**: load time and 500-lookup time, median of several runs, with the machine,
  date and file version.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The corpus built from the current file has at least 2,000 calls that are run (alias,
  exact and applicable special calls), and 100% of them resolve as expected. Aliases covered by
  longer aliases, exact calls that aren't valid callsigns and special cases that don't apply to the
  file are counted and reported, never hidden.
- **SC-002**: Every special case resolves to its recorded result.
- **SC-003**: Every disagreement found is fixed with a test, or decided by the owner; 0 remain open.
- **SC-004**: The benchmark reports load and 500-lookup times; each of 001's targets is either met
  or settled by the owner.
- **SC-005**: No copy of the country file is committed in any repository.
- **SC-006**: The kit's tests and Worked All's full checks pass; no published contest's results
  change without the owner.

## Assumptions

- The local file (version 20261130, 107,562 bytes) is the "current" file; no new download is made.
  AD1C's terms remain an owner gate before release (001 T056); using a copy already on this
  computer for local tests and committing only counts is within research R6.
- "Classify 500 contacts" means looking up 500 callsigns drawn from the corpus, in the Workers
  runtime, after one table load.
- Expected results come from the file's own entries, not from another program (D11); the optional
  comparison with the club's old program is out of scope.
- Worked All already loads the table once per isolate (FREE_TIER_BUDGET); this feature doesn't
  change how Worked All uses the lookup unless a kit fix requires it.
