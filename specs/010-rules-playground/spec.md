# Feature Specification: Rules Playground

**Feature Branch**: `010-rules-playground`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Rules playground for Worked All (feature 010, WORKED_ALL_SPEC.md §2 row 010, §1 goal 'next year's scheme needs only a new JSON document, a preview against real logs, and a click to open', §5.8, §5.10, §12 phase 4; constitution III, IV, VII, IX): score sample or real logs against a draft rules document locally and in the browser before publishing."

## Context

The engine (002) can express every past SDARC scheme, and 008 gave organisers a command-line
preview: score a rules file against ADIF files or the club's stored contacts, writing nothing.
Designing a new scheme is still slow. Each idea means editing JSON in a text editor, running a
command, reading a table in a terminal, and repeating. Nobody but the organiser can easily try an
idea, and nobody can see the rules page the document would produce until it's registered.

The product's promise (WORKED_ALL_SPEC §1, §12 phase 4) is "next year's scheme designed in an
afternoon". The playground is where that happens: a page that takes a rules document, shows at
once whether it is valid and what its rules page says, and scores a handful of logs against it,
with every contact's "counted" or "not counted, because…". It runs entirely in the browser. Logs
and drafts never leave the computer they're on, and nothing on the site changes. Publishing stays
the organiser's command (008): the playground is a design tool, not the web admin the product
rules out (WORKED_ALL_SPEC §1 non-goals).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Write a rules document and see what it means (Priority: P1)

An organiser opens the playground and starts from a shipped preset (for example Worked All
Europe 2027), a contest already published on the site, or a file of their own. They edit the
document. As they type, the playground says whether it is valid, lists every error and warning
with where it is in the document, and shows the rules page exactly as entrants would read it.

**Why this priority**: Writing a valid document is the first barrier to a new scheme. Seeing the
generated rules page is how an organiser checks the document says what they mean (constitution
III: the page and the scoring come from the same document).

**Independent Test**: Load each shipped preset; check it is valid and its rules page matches the
preset's golden rules text. Introduce a known mistake (an unknown field, an award on a missing
leaderboard, a gap between segments); check the matching error appears with its location, and the
rules page shows the last valid version, marked out of date.

**Acceptance Scenarios**:

1. **Given** the playground, **When** the organiser picks a preset, **Then** its document is
   loaded, reported valid, and its rules page shown.
2. **Given** a document with errors, **When** it changes, **Then** within a second every error
   and warning is listed with its location in the document and a plain message, and choosing one
   moves the cursor there.
3. **Given** an invalid document, **When** errors are shown, **Then** the rules page keeps the
   last valid version, clearly marked as not matching the current text.
4. **Given** a published contest on the site, **When** the organiser starts from it, **Then** its
   stored rules are loaded as a new draft (never draft contests: those aren't public).
5. **Given** a document file on the computer, **When** the organiser opens it, **Then** it is
   loaded; text that isn't JSON is reported with the line and column of the problem.

---

### User Story 2 - Score logs against the draft (Priority: P1)

The organiser adds a few ADIF logs: their own, members' logs from a past year, or the playground's
sample logs. Each log is given the callsign of the entrant it belongs to. The playground scores
every log against the draft and shows each leaderboard's standings, each entrant's score
breakdown, and, for any contact, whether it counted and why. Changing the document re-scores.

**Why this priority**: A scheme is right only when real logs score the way the organiser expects.
This is the step 008's command does in a terminal; here it's immediate and shows the reasons.

**Independent Test**: Score the shipped fixture logs against each preset in the playground and
check the totals equal the engine's golden results. Score a log, change one rule (a band
removed), and check the standings and explanations update.

**Acceptance Scenarios**:

1. **Given** a valid document and one or more logs, each with an entrant callsign, **When** the
   organiser scores them, **Then** every leaderboard shows standings with totals and tie-breaks,
   and the awards the document would allocate.
2. **Given** a scored entrant, **When** the organiser opens them, **Then** their per-board score,
   their credits (what they worked, by the document's dimensions) and every contact's explanation
   are shown ("counted: new country DL on 20m CW", "not counted: duplicate of…", "not counted:
   outside the contest's dates").
3. **Given** scored logs, **When** the document changes and is still valid, **Then** the logs are
   re-scored without being added again.
4. **Given** a log of 20,000 contacts, **When** it is scored, **Then** the page stays responsive,
   shows progress, and finishes within the time in SC-002.
5. **Given** a contest that needs fields ADIF doesn't carry (a county, a parish), **When** logs
   are scored, **Then** the contacts missing them are listed as "needs a value", as entrants
   would see in the upload preview, and the organiser can fill them in for the playground only.
6. **Given** any scoring, **When** it runs, **Then** no log, contact or result leaves the
   browser, and nothing on the site changes.

---

### User Story 3 - Compare the draft with another version (Priority: P2)

The organiser wants to know what a change does: "if we count each country once per band rather
than once overall, who wins?". They pick a baseline (the document as it was when loaded, a
preset, or a published contest) and the playground shows, for the same logs, each entrant's score
and rank under both, with the differences highlighted, and the difference between the two rules
pages.

**Why this priority**: Most design work is adjusting an existing scheme. A side-by-side answers
the question directly, and it is what an organiser shows the committee.

**Independent Test**: Load WAE 2027, score the fixture logs, change the counting rule, compare
with the loaded version, and check each entrant's two scores equal scoring each document alone.

**Acceptance Scenarios**:

1. **Given** scored logs and a baseline, **When** the organiser compares, **Then** each board
   lists every entrant with both scores, both ranks and the change, sorted by the draft's
   standings.
2. **Given** a comparison, **When** the organiser looks at the rules, **Then** the changed parts
   of the generated rules page are shown, added and removed text marked by more than colour.
3. **Given** a baseline whose boards differ from the draft's, **When** compared, **Then** boards
   only in one version are listed as added or removed, not compared.

---

### User Story 4 - Keep, share and hand over a draft (Priority: P2)

The organiser closes the browser and comes back later to the same draft. They send a draft to a
committee member, who opens it in their own playground. When the design is settled, they
download the document and register it with 008's `contest draft`, exactly as written.

**Why this priority**: Designs take more than one sitting and more than one person; the hand-over
to the organiser's command must be exact.

**Independent Test**: Edit a draft, reload the page, and check it is restored. Make a share link,
open it in a fresh browser, and check the same document loads. Download the document and check
008's `contest check` accepts it unchanged.

**Acceptance Scenarios**:

1. **Given** a draft, **When** the page is reloaded or reopened on the same browser, **Then** the
   draft (not the logs) is restored; the organiser can discard it.
2. **Given** a draft, **When** the organiser makes a share link, **Then** the link carries the
   document itself (no server stores it), and opening it loads the document as a new draft; a link
   too long for browsers is refused with advice to download the file instead.
3. **Given** a valid draft, **When** downloaded, **Then** the file is the document, formatted,
   and 008's commands accept it without change.
4. **Given** an invalid draft, **When** the organiser downloads it, **Then** the playground warns
   that it isn't valid yet, and still allows it.

---

### User Story 5 - Use the playground on the organiser's computer (Priority: P2)

Before a club has a site, or with logs and drafts that must stay off any site, the organiser runs
`npm run playground`. The same playground opens in their browser, served from their computer,
using the country file and lists available locally, and their private drafts folder.

**Why this priority**: Organisers design schemes before installing, and work with members' logs
they hold privately (`data/private/`). It also lets a club try Worked All before setting it up.

**Independent Test**: With no site and no Cloudflare account, run `npm run playground`; check it
opens, uses the local country file (or the synthetic one with a clear warning), lists the drafts
in `data/private/contests/`, and scores a fixture log.

**Acceptance Scenarios**:

1. **Given** a fresh checkout with dependencies installed, **When** the organiser runs
   `npm run playground`, **Then** the playground opens in their browser from their computer, with
   no sign-in and no network access needed.
2. **Given** the downloaded country file in the project's cache, **When** the playground runs
   locally, **Then** it is used; without it, the synthetic test file is used and every result is
   marked "synthetic country data: not for real scoring".
3. **Given** drafts in `data/private/contests/`, **When** the organiser starts a draft, **Then**
   they can open one of them; saving back writes only there, never into a committed folder.
4. **Given** the local playground, **When** it runs, **Then** it listens on this computer only.

---

### User Story 6 - Try the playground as a member (Priority: P3)

A member curious about next year's scheme, or with an idea for one, opens the playground on the
club's site, starts from a preset, and scores their own log, without signing in.

**Why this priority**: It invites ideas from the club. But the organiser's use (US1–US5) is the
reason for the feature.

**Independent Test**: Signed out, open the playground, load a preset, score a fixture log; check
nothing needs a sign-in, and member-list rules explain what they can't check.

**Acceptance Scenarios**:

1. **Given** a visitor who isn't signed in, **When** they open the playground, **Then**
   everything works except rules that need the club's member or invited-club lists.
2. **Given** such a rule while signed out, **When** logs are scored, **Then** the playground says
   the lists need a sign-in, and offers a list of callsigns typed into the page, for the
   playground only.
3. **Given** a signed-in entrant, **When** they use the playground, **Then** the lists they can
   already see on the site are used.

---

### Edge Cases

- **A huge or hostile document** (deeply nested, megabytes, an absurd valid set): validation
  rejects it with the engine's limits; the page stays responsive (scoring runs off the main
  thread and can be cancelled).
- **A document for a newer schema version** than the site's engine: refused with "this document
  needs a newer Worked All".
- **A log with no contacts in the contest's dates**: scored as zero, with the explanation
  "outside the contest's dates" summarised, not listed contact by contact.
- **The same callsign given to two logs**: their contacts are combined as one entrant, as the
  site does with two uploads, and the playground says so.
- **A log with a different station callsign inside** (a club call, a portable call): the station
  is resolved as the upload preview does. Contacts made as one of the log's "also operated as"
  callsigns count; others are listed as "not this station" (004's alias rules).
- **A contest whose segments or dates are in the future**: logs are scored as if the contest
  covered them only when the organiser asks the playground to "move the dates over the logs"
  (contacts keep their own dates; only the draft's dates move, for the playground only).
- **The site's country file changes while the playground is open**: the version used is shown,
  and new scoring keeps the version it started with until the page is reloaded.
- **Browser storage unavailable** (private window, blocked storage): drafts aren't kept between
  visits; the playground says so and everything else works.
- **A shared link that has been edited by hand** into invalid text: it opens as an invalid draft
  with the parse error shown, never executed.
- **Many logs** (a whole season's 200 entrants): the playground works but warns that the
  organiser's command (008 `contest preview --stored`) is the tool for the full season.

## Requirements *(mandatory)*

### Functional Requirements

**Documents**

- **FR-001**: The playground MUST let the user start a draft from a shipped preset, a published (or
  later) contest's stored rules on the site, a file, a share link, or the local drafts folder
  (local playground only). Draft contests on the site MUST NOT be offered.
- **FR-002**: The playground MUST validate the draft with the engine's own validator as it
  changes, listing every error and warning with its location and the validator's message, and
  MUST report text that isn't JSON with its line and column.
- **FR-003**: The playground MUST show the rules page generated from the draft by the engine's own
  rules-text generator, identical to what the site would show for that document; while the
  draft is invalid, it MUST keep the last valid page, marked as out of date.
- **FR-004**: The playground MUST refuse documents beyond the engine's size and complexity limits
  and documents for a newer schema version, with a plain message.

**Scoring**

- **FR-005**: The user MUST be able to add ADIF logs (several), each assigned an entrant callsign,
  plus the playground's synthetic sample logs. Each log MAY also take:
  - the other callsigns the entrant operated as (aliases, 004);
  - a group, where the draft uses groups;
  - the entry declarations the draft asks for (for example a power category).

  Logs MUST be parsed, resolved (with those aliases) and fingerprinted exactly as the upload
  preview does (005).
- **FR-006**: Scoring MUST use the engine's own map, reduce, rank and award functions over the
  draft, with the country file and lists named in FR-009, and MUST produce the same standings,
  totals and awards as the engine produces for the same logs, document and reference data.
- **FR-007**: The playground MUST show each leaderboard's standings, the awards the document would
  allocate, each entrant's per-board score and credits, and every contact's explanation from the
  engine's explainer.
- **FR-008**: The playground MUST list contacts that need a value ADIF lacks, and let the user
  supply values for the playground only.
- **FR-009**: The playground MUST use, on the site, the site's current country file and the lists a
  signed-in entrant can already see; signed out, or locally without them, the user MAY type list
  members for the playground only. The versions used MUST be shown.
- **FR-010**: Scoring MUST run off the page's main thread, show progress, be cancellable, and
  re-run automatically when the valid draft changes.
- **FR-011**: The playground MUST offer to move the draft's dates over the logs' dates, for the
  playground only, without changing the contacts.

**Comparison**

- **FR-012**: The playground MUST compare the draft with a baseline (the loaded version, a preset,
  or a published contest) over the same logs: per board, every entrant's two scores, two ranks and
  the change; boards only in one version listed as added or removed; and the generated rules
  pages' differences, marked by more than colour.

**Keeping and handing over**

- **FR-013**: The playground MUST keep the current draft (not logs, values or list entries) in the
  browser between visits when storage allows, and let the user discard it.
- **FR-014**: The playground MUST make a share link that carries the document in the link itself,
  stored on no server, refusing documents too long for a link; opening a link MUST load it as a
  new draft, validated, never run.
- **FR-015**: The playground MUST download the draft as a formatted document file that 008's
  commands accept unchanged; downloading an invalid draft MUST warn first.

**Locally**

- **FR-016**: `npm run playground` MUST serve the same playground from the organiser's computer,
  listening on that computer only, needing no sign-in, Cloudflare account or network; it MUST use
  the cached real country file when present, else the synthetic one with every result marked
  synthetic; and it MUST read and write drafts only under `data/private/contests/` (FR-023 of 008).

**Privacy, safety and the site**

- **FR-017**: Logs, contacts, supplied values, typed list members and results MUST NOT leave the
  browser (or the local computer); the playground MUST make no request that carries them.
- **FR-018**: The playground MUST NOT change anything on the site: no writes, no registration of
  contests, no uploads. It reads only public data and what a signed-in entrant can already read.
- **FR-019**: Documents MUST only ever be validated and interpreted by the engine, never executed
  (constitution III).

**Free plan, access and the site's speed**

- **FR-020**: The playground MUST add no Worker CPU per contact: scoring is the visitor's browser's
  work. Its server reads MUST be the existing cached public endpoints (the country file, published
  contests' rules) plus, signed in, the existing list endpoint.
- **FR-021**: The playground MUST load as its own part of the site, so pages that don't use it
  don't grow (the bundle budget of 004).
- **FR-022**: The playground MUST meet the site's accessibility standard (constitution IX): fully
  keyboard operable editor and results, labelled controls, visible focus, errors announced to
  assistive technology, status never by colour alone, usable on a phone (results), tablet and
  desktop (editing).

### Key Entities

- **Draft**: a rules document being designed, its source (preset, contest, file, link, local
  file), its validation result and its last valid version. Lives only in the browser.
- **Playground log**: an ADIF file's contacts, the entrant callsign it belongs to, and any
  supplied values. Lives only in the page's memory.
- **Playground result**: standings, awards, per-entrant credits and explanations for one draft over
  the loaded logs and reference data.
- **Baseline**: the second document of a comparison.
- **Share link**: a link whose fragment carries the document, compressed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For every shipped preset and its fixture logs, the playground's standings, totals and
  awards equal the engine's golden results, and its rules page equals the golden rules text.
- **SC-002**: Five logs totalling 20,000 contacts score against a three-board draft in under 10
  seconds on a mid-range phone, and in under 5 seconds on a laptop; the page responds to input
  throughout. The laptop figure is measured; the phone figure is estimated from it with 005's
  measured phone-to-laptop factor, and checked on a real phone when one is at hand.
- **SC-003**: After an edit to a valid draft, validation and the rules page update within one
  second; re-scoring already-loaded logs starts without adding them again.
- **SC-004**: An organiser can go from a preset to a changed, scored and downloaded draft that
  008's `contest check` accepts, in under 15 minutes, without reading engine documentation (timed
  in the quickstart).
- **SC-005**: No request made by the playground carries log contents, contacts, supplied values or
  typed list members (checked by test), and the site's data is unchanged after any use.
- **SC-006**: Pages other than the playground grow by no more than 1 KB gzipped; the playground's
  own code loads only when it is opened.
- **SC-007**: Automated accessibility checks pass on the playground in both themes at phone and
  desktop widths, and every task in US1–US4 can be done with the keyboard alone.

## Assumptions

- **One editor, the document's own text**: the draft is edited as JSON text with validation
  beside it. A form-based editor is not in this feature; the validator's messages and the rules
  page are the guidance.
- **Presets ship with the site** (they're public, committed documents), loaded only when the
  playground opens.
- **Sample logs** are the engine's synthetic fixture logs (no real person's data), offered as
  "sample logs".
- **Published contests' rules are public already** (their rules pages are); drafts are not offered.
- **The engine and its limits are 002's**, used unchanged: the playground adds no scoring
  behaviour. A scheme the engine can't express (§6's ★ ideas) stays a future engine feature.
- **Local playground data**: `.cache/cty.dat` (downloaded, never committed) or the synthetic file;
  lists from the shipped list files; member lists typed in, as signed out.
- **Not a web admin**: nothing the playground does changes the site; registering, publishing and
  amending stay 008's commands.
- **Browser storage** is a per-visitor convenience only; no server stores drafts.
- **Dependencies**: 002 (engine, presets, fixtures, rules text), 003 (country file and lists
  endpoints), 004 (frame, theme, sign-in), 005 (upload preview's parsing, resolution and Web
  Worker), 006 (public contest rules), 008 (`contest check`, `contest draft`, the private drafts
  folder), 009 (`npm run` tooling conventions).
