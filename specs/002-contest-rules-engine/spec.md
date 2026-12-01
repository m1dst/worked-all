# Feature Specification: Contest Rules Engine

**Feature Branch**: `002-contest-rules-engine`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Contest rules engine: rules schema, validator, predicates, entity kinds, map/reduce scoring, leaderboards, tie-breaks, awards, rules-text generator, historical presets with golden tests. See WORKED_ALL_SPEC.md §5 and §2 (feature 002); first live contest Worked All Europe 2027 (decision D1); Scrabble out of scope (D6)."

## Context

SDARC's "Worked All" schemes differ every year in what is collected (counties, postcodes, squares,
prefixes, prefix initials, countries, members), in what makes a contact count again (per band,
per mode group, per day, per period), in who can enter, and in how winners are chosen (overall,
per club, per power category, per mode family, per period, one award per person). Constitution
principle III requires every such scheme to be described by a **rules document** alone, with no
scheme-specific code. This feature delivers the engine that reads, validates, explains and scores
those documents, together with the documents for every past scheme and for Worked All Europe 2027.

**Actors**

- **Organiser / judge**: writes or adapts a rules document, checks it, previews it against real logs, and publishes it.
- **Entrant**: reads the rules, sees their score and progress, and wants to know why a contact did or did not count.
- **Maintainer**: extends the engine with new generic primitives when a scheme cannot yet be expressed.
- **The website (features 005–007)**: calls the engine to score uploads, rank leaderboards and allocate awards. The engine itself has no user interface.

## Clarifications

### Session 2026-12-01

- Q: Which countries are "European" for WAE 2027, and do CQ/WAE-only entities count? → A: Countries and continents come from AD1C's `cty.dat` (country-files.com), as shown in the file, including its overrides. So any continent can be targeted (Worked All Europe, Africa, Asia…), and the WAE-only entities count where the file places them in Europe (73 EU entities at `VER20261130`). The file is updated regularly because its overrides change for real callsigns (decision D9; FR-032; constitution 1.1.0).
- Q: Are digital voice modes Voice or Data? → A: Voice (decision D10).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Score a contest from its rules document (Priority: P1)

Given a rules document and a set of entrants' QSOs, the engine decides which QSOs count, under
which credit (e.g. *Germany · 20m · CW*), how many points each credit earns, and each entrant's
total and breakdown on every leaderboard. The result is the same however the QSOs arrive:
all at once, in many uploads, or in any order.

**Why this priority**: Automatic, trustworthy scoring is the reason the product exists, and
Worked All Europe 2027 (decision D1) depends on it.

**Independent Test**: Score the Worked All Europe 2025 rules document against a fixture log with
hand-checked expected credits. Then score the same QSOs split into random uploads in random orders.
Totals, breakdowns and the winning QSO for every credit must be identical every time.

**Acceptance Scenarios**:

1. **Given** the WAE rules (one point per European country, per band, per mode group), **When** an entrant has worked DL on 20m CW, DL on 20m FT8, DL on 40m SSB and DL again on 20m CW, **Then** they score 3 points, and the repeat is marked "already credited" with a reference to the earlier QSO.
2. **Given** the same QSOs uploaded as one log or as ten partial uploads in any order, **When** scored, **Then** every total, breakdown, credit and winning QSO is identical.
3. **Given** two QSOs that earn the same credit, **When** scored, **Then** the earlier one (by UTC time, then a stable identity tie-break) wins the credit.
4. **Given** a QSO outside the contest period, on an excluded band or mode, by an excluded propagation mode, or not matching the contact filter, **When** scored, **Then** it earns nothing, and the reason is recorded.
5. **Given** WAE 2025 rules and the 2025 entrants' uploaded QSOs (if available, decision D4), **When** scored, **Then** each entrant's totals are compared with the published 2025 league table, and every difference is attributed either to today's country file and conventions (accepted, decision D11) or to a bug (fixed).

---

### User Story 2 - Validate a rules document before publishing (Priority: P1)

An organiser checks a draft rules document and gets either "valid" or a list of precise,
plain-English problems, each pointing to where in the document it is. Warnings flag likely
mistakes that are still allowed.

**Why this priority**: An organiser cannot safely publish a scheme they cannot check. Invalid
documents must never reach scoring.

**Independent Test**: Run the validator over a suite of deliberately broken documents (unknown
field, unknown list, award pointing at a missing leaderboard, overlapping periods, empty valid set,
end before start). Each must produce the expected error at the expected location. Every committed
preset must validate cleanly.

**Acceptance Scenarios**:

1. **Given** a document whose award refers to a leaderboard that does not exist, **When** validated, **Then** it is rejected with an error naming the award and the missing leaderboard.
2. **Given** a document that uses a field or comparison outside the supported vocabulary, **When** validated, **Then** it is rejected and the error lists the nearest supported alternatives.
3. **Given** a document whose "count again per" list omits the collected thing, **When** validated, **Then** it is accepted with a warning explaining the likely consequence.
4. **Given** any document, **When** validated twice, **Then** the results are identical, and validation never executes anything supplied by the document.

---

### User Story 3 - Rules page generated from the rules (Priority: P1)

Entrants read a clear, structured rules page that the engine generates from the rules document:
who can enter, when, what counts, how you score (with a worked example), categories and awards,
and the organiser's own prose for aim and notes. Because the page and the scoring come from the
same document, they cannot disagree.

**Why this priority**: The site must "show the rules" (product goal 3). Hand-written rules
drifting from the scoring caused confusion in past schemes (e.g. "prefix" vs "prefix initial"
in 2020).

**Independent Test**: Generate the rules page for every preset and compare it with an approved
reference text. Change one scoring rule in a preset and confirm that the generated text changes
accordingly.

**Acceptance Scenarios**:

1. **Given** the WAE 2027 document, **When** its rules page is generated, **Then** it states the dates, who may enter, that any band and mode counts, that a country counts once per band per mode group, the mode groups and which modes belong to each, the awards, and the organiser's aim text.
2. **Given** a condition such as "on a Friday between 17:00 and 17:59 UTC", **When** rendered, **Then** it reads as that English sentence, not as a code-like expression.
3. **Given** a rules document with three periods, **When** rendered, **Then** the page shows each period's dates, bands and deadline in a table.

---

### User Story 4 - Every past SDARC scheme, expressed and proven (Priority: P2)

The engine ships with rules documents for every past SDARC Worked All scheme: Counties 2015,
UK/EI Locators 2016, Members 2016, Postcodes 2017, UK/EI Locators 2018, Prefixes 2019, Prefixes
2020, Europe 2021, Members 2022, Squares 2023, Parishes 2023 and Europe 2025. Each captures the
scheme's intent using today's conventions (country file, mode groups); exact reproduction of past
results is not a goal (decision D11). Each one scores a fixture log to known results. Organisers can
re-run any of them by copying and re-dating it.

**Why this priority**: This proves the engine's flexibility against real history and gives
organisers ready-made templates. It is also the engine's regression suite (constitution VIII).
It ranks P2 only because it builds on P1–P3.

**Independent Test**: For each preset, a fixture log (synthetic, or exported data under D4)
with hand-computed expected standings, leaderboards and awards. All must match.

**Acceptance Scenarios**:

1. **Given** the Members 2022 preset, **When** an entrant works the same member on 2m FM and 2m SSB on the same day, and again on 2m FM the next day, **Then** they earn 3 credits (per member, per mode group, per band group, per day).
2. **Given** the Prefixes 2019 preset, **When** an entrant works PA0ABC, PY2XYZ and P29AB, **Then** they earn 1 credit (prefix initial "P"), and the rules page lists the 34 valid initials (A–Z except Q, and 1–9; 1 added by club decision on 2026-12-01).
3. **Given** the UK/EI Locators 2018 preset, **When** an entrant works IO91 on 40m in Period 1 and IO91 on 2m in Period 2, **Then** they earn one credit in each period's table. A 2m contact in Period 1 earns nothing, because Period 1 is LF-only.
4. **Given** the Counties 2015 preset with "one award per entrant", **When** the same entrant tops both the whole-year and the Period 1 table in their power category, **Then** they receive only the first award in award order, and the next eligible entrant receives the other.
5. **Given** the Europe 2021 preset, **When** an entrant makes contacts via a repeater, **Then** they count only towards the "Assisted" award family, not CW/Phone or MGM.

---

### User Story 5 - Explain any contact (Priority: P2)

For any QSO, the engine can say in one plain sentence what it did on each leaderboard: counted
(and for what credit and how many points), or not counted (and exactly why: before the start,
excluded mode, not European, already credited by an earlier QSO, missing locator, entrant not
eligible for this table…).

**Why this priority**: Entrants trust automatic scoring when they can see its reasoning. Judges
need the same view to adjudicate disputes.

**Independent Test**: For a fixture covering every rejection reason, each QSO's explanation
matches the expected reason code and sentence.

**Acceptance Scenarios**:

1. **Given** a QSO whose credit was already earned, **When** explained, **Then** the explanation names the earlier QSO's date, time and call.
2. **Given** a QSO with an unknown country, **When** explained, **Then** it says the callsign could not be matched to a country and names the country-file version used.

---

### User Story 6 - Leaderboards, rankings and awards (Priority: P2)

A rules document can define several leaderboards, each a view over the contest: overall, per
club, per declared category (e.g. power), per mode family, per period, members-only or SWL-only.
Each leaderboard has its own ranking with documented tie-breaks, optional breakdown columns,
and awards drawn from its top places under an award policy.

**Why this priority**: Every past scheme had more than one winner category. Results and
certificates (feature 007) depend on it.

**Independent Test**: A fixture contest with clubs, declarations and ties. Rankings, shared
ranks, breakdowns and award allocation must match the expected output.

**Acceptance Scenarios**:

1. **Given** two entrants with equal scores, **When** ranked with tie-break "earliest to reach the final score", **Then** the one whose last score-changing QSO is earlier ranks higher. If that is also equal, they share the rank (1, 1, 3).
2. **Given** a leaderboard limited to the "Andover" club group, **When** ranked, **Then** only entrants in that group appear, each with the score earned under that leaderboard's rules.
3. **Given** an award with a minimum score of 1 and no entrant scoring above 0, **When** awards are allocated, **Then** that award is reported as "not awarded".

---

### User Story 7 - Richer scoring shapes (Priority: P3)

A rules document can also use time windows and periods, point values from built-in functions
(such as distance), conditional multipliers (e.g. double points for contacts made at a given time),
"best N per period" totals, completion bonuses (e.g. working every square in a set), entrant
declarations (e.g. power category, fixed after first upload), and organiser-defined fields that
logs do not carry (e.g. UK county), supplied by the entrant.

**Why this priority**: Needed by some past schemes (periods, declarations, custom fields) and by
several new ideas (WORKED_ALL_SPEC.md §6), but not by Worked All Europe 2027.

**Independent Test**: A fixture per primitive, each with expected scores. Each primitive also has
a generated-rules-text check.

**Acceptance Scenarios**:

1. **Given** a completion bonus of 10 points for working every square in a 53-square set, **When** an entrant works the 53rd square, **Then** the bonus is added once, and the explanation names the completing QSO.
2. **Given** a "best 1 per month" total with points equal to distance, **When** an entrant has several contacts in March, **Then** only March's longest contact counts for March.
3. **Given** a declaration locked at first upload, **When** an entrant tries to change it later, **Then** the engine reports the change as not permitted. The website enforces this, but the engine defines it.

---

### Edge Cases

- **Time boundaries:** QSOs exactly at the start instant count; QSOs exactly at the end instant do not (end is exclusive). Period boundaries follow the same rule. All times are UTC.
- **Identical timestamps:** two QSOs earning the same credit at the same second are ordered by a stable identity (callsign, band, mode, fingerprint), so that results never depend on upload order.
- **Unknown or ambiguous data:** an unknown country, missing or invalid locator, unsupported band, or unrecognised mode is a "not counted" reason, never a crash. Rules that do not need a value (e.g. countries need no locator) ignore its absence.
- **Membership changes:** for "worked a member" rules, membership is evaluated at the QSO's time by default (joining in June does not retro-credit February). A document may opt for membership as of now.
- **Reference data versions:** scoring records which country-file and list versions were used. A country-file update during an open contest (the default "follow updates" policy) can move a callsign to another country or continent, so a QSO may gain or lose its credit. That is applied by a recorded rebuild with a public changelog entry, never silently. After uploads close, versions are frozen.
- **Empty contest:** a contest with no entrants or no counting QSOs produces empty leaderboards and "not awarded" awards, not errors.
- **Large logs:** an entrant with tens of thousands of QSOs in a year-long contest must be scorable without re-reading every QSO on each upload (see FR-040).
- **Rules amendments:** an amended document produces a new rules identity. Scores under the old identity are never mixed with the new.
- **SWL entrants:** "worked" means "heard" for SWL entrants; station-resolution rules that require a transmitting station are relaxed only for entrants flagged SWL.
- **Unsupported scheme:** a document needing a capability the engine lacks fails validation, naming the missing capability. It is never approximated.

## Requirements *(mandatory)*

### Functional Requirements

**Rules documents and validation**

- **FR-001**: Each contest MUST be fully described by one structured rules document with a declared schema version. The engine MUST reject documents with an unknown or unsupported schema version.
- **FR-002**: The validator MUST check structure (allowed fields, types, required parts) and meaning (references to lists, leaderboards, dimensions and periods exist; dates are ordered; periods neither overlap nor fall outside the contest; valid sets are non-empty; awards reference existing leaderboards). It MUST report every problem with its location and a plain-English message.
- **FR-003**: The validator MUST emit warnings for likely mistakes that are still permitted (e.g. "count again per" omits the collected thing; two leaderboards are identical; an award can never be won).
- **FR-004**: Rules documents MUST NOT be able to execute code. Every condition, field, comparison, function and pattern MUST come from a closed, documented vocabulary. Pattern matching MUST use named, pre-defined patterns only (constitution III).
- **FR-005**: The engine MUST compute a stable identity (hash) of each validated document. Identical documents yield identical identities.

**Contact selection and classification**

- **FR-010**: A document MUST be able to restrict counting contacts by contest period, bands, modes, propagation mode (e.g. exclude repeater, satellite and internet-linked contacts), own-station rules (operator credit allowed or not; specific station calls excluded), and an arbitrary condition over the supported fields.
- **FR-011**: Supported fields MUST include, at minimum: the worked callsign and its base call; CQ WPX prefix and prefix initial; country (the country-file entity, including CQ/WAE-only entities, identified by its primary prefix), its DXCC number where one exists, continent, CQ and ITU zones; Maidenhead field, square and subsquare; distance; band and band group; mode and mode group; propagation mode and satellite name; POTA, SOTA, WWFF, IOTA and special-interest references; state and county; transmit power; UTC date, month, day of month, weekday, hour, minute, and the contest period; own station call, operator and own locator; membership of named lists; and organiser-defined custom fields.
- **FR-012**: Conditions MUST support equality, set membership, named-list membership, numeric and time ranges, modulo, presence/absence, and the combinators all/any/not.
- **FR-013**: A document MUST be able to define or override named classifications (e.g. mode groups Voice/CW/Data; band groups HF/VHF/UHF/SHF) as complete mappings with a fallback value.

**Collecting and scoring**

- **FR-020**: A document MUST declare what is collected (any supported field or classification), optionally limited to a named valid set. The valid set's size MUST be available for progress display ("34 of 53").
- **FR-021**: A document MUST declare which dimensions let the same thing count again (any combination of the collected thing, band, band group, mode, mode group, day, month, period, or other classifications). The earliest QSO per credit wins, per FR-031.
- **FR-022**: Credit points MUST be either a fixed number or a built-in function from a documented set (at minimum: distance in km, and distance in steps). Optional conditional multipliers apply the highest matching multiplier, or all of them when the document says they stack.
- **FR-023**: Totals MUST support: sum of credit points; best N credits per bucket (e.g. per month), summed; count of distinct collected things; an optional multiplier by the number of distinct values of a dimension; and an optional group multiplier, where a group of credits (for example one parish in one month) with at least a given number of credits has its points multiplied (ADR-0006).
- **FR-024**: Bonuses MUST support: completing the valid set (optionally per band or other dimension), being first in the contest to complete the set, and working all of a named list.
- **FR-025**: Contests MUST support named periods with their own dates, upload deadlines and narrowed contact filters. The period MUST be usable as a dimension and as a leaderboard scope.
- **FR-026**: Contests MUST support entrant declarations (choice from fixed options, optionally locked after first upload) and organiser-defined custom QSO fields with a valid set, supplied by the entrant when the log lacks them.
- **FR-027**: The engine MUST NOT include any Scrabble-specific function (decision D6).

**Determinism and incremental scoring**

- **FR-030**: Scoring MUST be a pure function of the QSOs, the validated document, the reference data versions and entrant attributes. It MUST NOT use the clock, randomness, network or storage.
- **FR-031**: Ordering ties MUST be broken by a documented stable key, so that results are independent of input order and batching.
- **FR-040**: Scoring MUST be split into a per-QSO step (deciding a QSO's credits and points, using only that QSO, the rules and reference data) and a per-entrant step (combining credits into scores). Combining the per-QSO results of any partition of the QSOs MUST give exactly the same result as scoring all QSOs at once. This lets the website score each upload without re-reading the whole log.
- **FR-041**: The engine MUST run identically in the browser (upload preview), in the server (authoritative scoring) and in organiser tooling (rebuilds and previews).

- **FR-032**: A document MUST declare, for each reference data set it uses, an update policy: **follow updates** (the default for the country file) or **pinned** to a version. Scoring results MUST state the exact reference data versions they were computed with. The engine MUST be able to report, for a new reference data version, which of an entrant's QSOs change classification (e.g. a callsign whose country or continent changed), so that the website can rebuild only what changed and publish the change (constitution V). Versions freeze when a contest's uploads close.

**Leaderboards, ranking and awards**

- **FR-050**: A document MUST be able to define multiple leaderboards. Each MAY narrow the entrants (named list or group, declaration value, SWL or not) and the counting contacts, and MAY override the "count again per" dimensions, total method and period. Each MAY define breakdown columns (e.g. points by mode group).
- **FR-051**: Ranking MUST use tie-break keys chosen from a documented set (score, distinct things collected, time the final score was reached, first upload time). Entrants equal on every key share a rank (competition ranking: 1, 1, 3).
- **FR-052**: Awards MUST name a leaderboard, a number of places and a title, with an optional minimum score. The award policy MUST support "no entrant receives more than one award", allocating in the document's award order and passing a skipped award to the next eligible entrant.

**Explanations and rules text**

- **FR-060**: For any QSO and leaderboard, the engine MUST produce an explanation: a stable reason code plus a plain-English sentence. Reasons for not counting MUST cover every condition in FR-010 to FR-026, plus "already credited" (naming the earlier QSO) and "entrant not eligible for this leaderboard".
- **FR-061**: The engine MUST generate a complete, structured rules page from a document (who can enter; when, including periods; what counts; how you score, with a worked example built from the document; categories and awards; organiser prose for aim and notes). The output MUST be British English, deterministic, and render every condition as natural language.

**Presets**

- **FR-070**: The engine MUST ship with validated rules documents for: Worked All Counties 2015, Worked All UK/EI Locators 2016, Worked All Members 2016, Worked All Postcodes 2017, Worked All UK/EI Locators 2018, Worked All Prefixes 2019, Worked All Prefixes 2020, Worked All Europe 2021, Worked All Members 2022, Worked All Squares 2023, Worked All Parishes 2023 and Worked All Europe 2025. Each MUST capture the scheme's intent as published on sdarc.net, expressed with today's conventions: countries and continents from the current country file, and current mode groups (decision D11). Differences from the original scoring are recorded in the preset's interpretations, not engineered away.
- **FR-071**: The engine MUST ship with the **Worked All Europe 2027** document (decision D1): 1 Jan 2027 00:00 UTC to 1 Dec 2027 00:00 UTC (exclusive), uploads close 5 Dec 2027; members and invited clubs, SWL allowed (D2); no power categories (D3); any band, any mode; one point per European country per band per mode group (Voice, CW, Data); repeaters, satellites, DMR and EchoLink allowed with RF at the entrant's end; overall and per-club leaderboards with breakdown by mode group; "European country" means any entity in AD1C's `cty.dat` whose continent, after the file's per-prefix and per-call overrides, is Europe. That gives 73 entities as of version 2026-11-30, including the CQ/WAE-only entities, as in 2025 (decision D9); the file follows regular updates (FR-032). Digital voice modes (ADIF `DIGITALVOICE` and its submodes DMR, D-STAR, C4FM, FreeDV and M17, however a logger records them) belong to the **Voice** group (decision D10).
- **FR-072**: Each preset MUST have a fixture log with expected standings, awards and generated rules text, checked automatically (constitution VIII).

### Key Entities

- **Rules document**: the complete, versioned description of one contest: period(s), entry rules, contact filter, classifications, what is collected, credit dimensions, points, totals, bonuses, leaderboards, awards, ranking and organiser prose.
- **Enriched QSO**: a normalised QSO plus derived facts (country, continent, zones, prefixes, grid parts, distance, period, list memberships, custom fields).
- **Credit**: one scoring unit earned by a QSO on a leaderboard: credit key, points, and the winning QSO's identity and time.
- **Score**: an entrant's result on one leaderboard: total, breakdown, distinct things collected, bonuses, time the final score was reached.
- **Standing**: an entrant's rank on a leaderboard, with shared ranks for ties.
- **Award result**: an award, the entrant(s) it went to, or "not awarded".
- **Explanation**: a reason code and sentence for what a QSO did on a leaderboard.
- **Reference data**: the versioned country file (from feature 001) and named lists (members, invited clubs, valid sets: feature 003).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All twelve historical schemes and Worked All Europe 2027 are expressed as rules documents with no scheme-specific code, and each scores its fixture log to 100% of the expected results.
- **SC-002**: For 1,000 randomised partitions and orderings of fixture logs, incremental scoring equals scoring all at once in 100% of cases.
- **SC-003**: Scoring a 500-QSO upload batch for one entrant against three open contests completes within the server per-request budget recorded in `docs/FREE_TIER_BUDGET.md`.
- **SC-004**: Scoring a 20,000-QSO log in the browser for preview takes under 5 seconds on a mid-range phone.
- **SC-005**: Every QSO in the explanation fixture receives the expected reason, and 100% of "not counted" outcomes carry a reason.
- **SC-006**: An organiser can create a new scheme by adapting a preset and get a "valid" verdict, a generated rules page and a fixture score without any code change, in under one hour.
- **SC-007**: In a review by two club members, the generated WAE 2027 rules page is judged at least as clear as the hand-written 2025 page, with no disagreement found between the page and the scoring.
- **SC-008**: Where 2025 data is available (D4), scoring it with the WAE 2025 preset produces a per-entrant comparison with the published table, with 100% of differences attributed to a cause: today's data or conventions (accepted, D11) or a bug (fixed).

## Assumptions

- QSO parsing, normalisation and country lookup come from radio-kit (feature 001). Named lists and valid sets (members, invited clubs, EU entities, UK/EI squares, UK postcode areas, UK counties 2015) are provided by feature 003. Until then, fixtures supply them.
- Storage, uploads, the website, the contest lifecycle and judges' manual adjustments are out of scope (features 005–007). Adjustments are applied on top of engine results, not inside the engine.
- The rules-document syntax (a JSON document validated by a published schema, as sketched in WORKED_ALL_SPEC.md §5.2) is settled in the plan. The vocabulary in FR-010 to FR-026 is the contract.
- Distance uses both locators when present, otherwise country centroids from the country file. Such approximations are flagged in explanations.
- For SWL entrants, the station-resolution rule "this QSO is from your station" is relaxed. The logged call is the station heard.
- Past schemes' published rules define each preset's intent; today's conventions apply where they differ (decision D11). Where a page was ambiguous (e.g. 2020 "prefix" vs "prefix initial", resolved here as the full WPX prefix), the preset documents the interpretation chosen.
- Worked All Europe 2025's published scoring used the country file's continent (with per-prefix overrides) to decide "European". The 2025 preset does the same.
- Scrabble (D6) and other games are out of scope. "Callsign Bingo" and "per-period rule overrides" (§6 ★ ideas) are future engine extensions, not part of this feature.
