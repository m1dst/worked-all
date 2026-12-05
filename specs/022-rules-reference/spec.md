# Feature Specification: Rules reference for people and AI agents

**Feature Branch**: `022-rules-reference`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Feature 022: Rules reference for people and AI agents (owner request 2026-12-05: "Add documentation to show what rules are available. We have a playground but there is nothing that explains the schema. Ideally we should make it machine readable so an AI agent can help develop the rules.") … (1) Describe every property of the contest schema in plain English, once, in the engine's spec … (2) Generate a human reference … with a short example per section taken from the presets; a test fails when the generated files are out of date. (3) Machine-readable outputs for AI agents: the JSON Schema with descriptions, plus a registry file … and an agent guide … (4) Publish them on each installation's site at stable addresses … and link the reference and schema from the playground and the help page. Constraints: generated from the engine so it cannot drift; no change to scoring or validation; no new external services; synthetic examples only; public files carry no personal data; free tier unchanged."

## Context

A Worked All contest is a file of data: its dates, who may enter, which contacts count, what is
collected, how points add up, its leaderboards and awards (constitution III: contests are data, not
code). The rules engine checks every file, and the rules playground (feature 010) lets an organiser
edit one and see it scored against a log.

What's missing is an explanation of what a file may contain:
- **A schema with no descriptions:** a machine description (a schema) exists, but only 4 of its
  properties say what they mean.
- **Undescribed vocabulary:** the names a rule may use, such as fields like `band` or `cnty`,
  operators like "is a member" and callsign patterns like "portable", are listed inside the engine
  with one-line descriptions that nobody outside the code can see.
- **Learning by copying:** organisers learn by copying one of the 20-plus scheme presets.

The owner wants documentation for people and, just as much, something an AI assistant can read so
it can help write and check contest rules.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An organiser looks up what a rule can say (Priority: P1)

An organiser designing next year's scheme wants to count each county once per mode and give a
bonus for portable stations. They open the rules reference and find:
- every part of a contest file in order, each with a plain explanation and a short example from a
  real scheme;
- the list of fields they can test, such as county or mode, with where each comes from in a log;
- the operators, and the callsign patterns such as "portable".

**Why this priority**: it's the owner's first ask, and every other story builds on the same
descriptions.

**Independent Test**: from the reference alone, someone who hasn't seen the code writes a valid
contest file for a simple scheme (count UK counties once each, 100 W category). The engine accepts
it first or second time.

**Acceptance Scenarios**:

1. **Given** the reference, **When** an organiser looks up any section of a contest file (dates,
   entry, contacts, what is collected, points, totals, bonuses, Bingo, custom fields, reference
   data, leaderboards, awards, ranking, wording), **Then** they find what it does, each setting's
   meaning and allowed values, whether it is required, and an example.
2. **Given** the reference, **When** they look up the rule language, **Then** every operator, field,
   callsign pattern, dimension and tie-break the engine accepts is listed with a description. Each
   field shows its type and the log field it comes from; each operator shows what it takes.
3. **Given** a change to the engine (a new field or operator, or a changed setting), **When** the
   project's checks run, **Then** they fail until the reference and schema are regenerated, so the
   published reference always matches what the engine accepts.
4. **Given** a contest file opened in an editor that reads schemas, **When** the organiser hovers or
   types a setting, **Then** its description and allowed values appear.

---

### User Story 2 - An AI assistant helps write and check a contest (Priority: P1)

The organiser asks an AI assistant to draft a new scheme ("work as many Swindon parishes as you
can, 3 points direct, 1 through a repeater"). The assistant reads the machine-readable schema, the
vocabulary file and the agent guide. It drafts a file using only names the engine accepts, then
tells the organiser how to validate it and try it in the playground.

**Why this priority**: the owner asked for it specifically ("so an AI agent can help develop the
rules").

**Independent Test**: give an AI assistant only the published agent guide's address. Ask it for a
contest file for three described schemes; each passes the engine's checks with at most one round
of fixes driven by the engine's own messages.

**Acceptance Scenarios**:

1. **Given** the site's address, **When** an assistant fetches the agent index, **Then** it finds
   links to the schema, the vocabulary, the reference, the guide and the example schemes, each with
   a one-line purpose.
2. **Given** the vocabulary file, **When** an assistant reads it, **Then** it can list every field
   (type, log source, description), every operator (its arguments and their types), every callsign
   pattern, dimension, total kind and tie-break, in a structured, machine-readable form.
3. **Given** the agent guide, **When** an assistant follows it, **Then** it knows:
   - the authoring steps: write the file, validate it with the existing command, preview it against
     a log, open it in the playground;
   - the rules that matter: id format, only listed names allowed, published rules are frozen
     (changes need an amendment), times are in UTC;
   - which preset to start from for each kind of scheme.
4. **Given** a file the engine refuses, **When** the assistant reads the engine's message, **Then**
   the guide explains how to read it (the path to the setting and the reason) and the assistant can
   fix the file.

---

### User Story 3 - Find it from the site (Priority: P2)

An organiser in the playground, or a visitor on the help page, sees links to the rules reference and
the schema. The files are on the club's own site at addresses that stay the same, so they can be
bookmarked, shared or given to an assistant.

**Why this priority**: the documents are only useful if people can find them.

**Independent Test**: from the playground and the help page, follow the links to the reference,
schema, vocabulary and agent index on a local installation; each opens, matches the generated files
and carries no personal data.

**Acceptance Scenarios**:

1. **Given** the playground, **When** an organiser looks for help, **Then** links to the rules
   reference and the schema are on the page.
2. **Given** the help page, **When** a visitor reads about contests, **Then** it links to the rules
   reference and the agent index.
3. **Given** any installation, **When** someone opens the agent index, the schema or the vocabulary
   at its published address, **Then** it is served by that installation, publicly, with no sign-in,
   and the same content as the repository's generated files.

---

### Edge Cases

- **A setting with several possible shapes** (for example "all bands" or a list of bands): the
  reference and schema describe each shape, with an example of each.
- **Options only some total kinds accept** (for example one kind needs a "per" setting, another
  doesn't): the reference lists each kind's own settings separately.
- **Something not yet described:** the checks fail and name the property, so nothing ships
  undocumented.
- **Examples taken from presets that later change:** the examples are taken from the presets when
  the reference is generated, so they stay accurate; if a preset's section is removed, generation
  fails with the preset's name.
- **Personal data:** presets and examples hold no real entrants' callsigns or logs, only schemes. Any
  callsign in an example is synthetic or a pattern.
- **A different installation's own contests:** the reference documents the engine, not a club's
  contests, so it is the same everywhere and reveals nothing about a club.

## Requirements *(mandatory)*

### Functional Requirements

**Descriptions, once**

- **FR-001**: Every setting a contest file can contain MUST have a plain-English description,
  written once beside the engine's own definition of that setting.
- **FR-002**: Settings with a limited set of values, a range, a format or several possible shapes
  MUST say so. Where an example makes the meaning clearer, one example MUST be given.
- **FR-003**: Every entry in the rule vocabulary MUST have a description: each field (with its type
  and the log field it comes from), each operator (with each argument's name and type), each
  callsign pattern, each dimension, each total kind and each tie-break.

**The reference (for people)**

- **FR-004**: A rules reference MUST be produced from those descriptions. It MUST cover every part
  of a contest file in a fixed, logical order, and the whole rule vocabulary, with a short example
  per part taken from the presets (naming the preset).
- **FR-005**: The reference MUST explain how a contest file fits together, from the top-level parts
  down, and link each part to the vocabulary it uses.

**Machine-readable (for AI agents and editors)**

- **FR-006**: The published schema MUST carry the descriptions, allowed values and examples, so
  editors and assistants show them.
- **FR-007**: A vocabulary file MUST list the whole rule vocabulary in structured form: name, kind,
  description, types and arguments.
- **FR-008**: An agent guide MUST explain:
  - the authoring steps (write, validate with the existing command, preview against a log, try in
    the playground);
  - the rules that matter (id format, only listed names, published rules frozen and changed by
    amendment, UTC times);
  - how to read the engine's refusal messages;
  - which preset to start from for each kind of scheme.
- **FR-009**: An agent index MUST list the schema, vocabulary, reference, guide and example schemes,
  each with its address and a one-line purpose, in a form assistants commonly look for.

**Staying accurate**

- **FR-010**: The schema, vocabulary and reference MUST be generated by one command from the
  engine's definitions and the presets, never edited by hand.
- **FR-011**: The project's checks MUST fail when any generated file differs from what the command
  would produce now, or when a setting or vocabulary entry has no description, naming it.

**Publishing**

- **FR-012**: Each installation's site MUST serve the agent index, the schema, the vocabulary and
  the reference at fixed public addresses, with no sign-in, as static files.
- **FR-013**: The playground MUST link to the reference and the schema; the help page MUST link to
  the reference and the agent index.
- **FR-014**: The published files MUST hold no personal data and nothing specific to a club's
  installation.

**Limits**

- **FR-015**: The feature MUST NOT change what the engine accepts, how it scores, or any stored data.
- **FR-016**: No outside service is used; the files cost no more than static assets.

### Key Entities

- **Setting description**: what one part of a contest file means, its allowed values, whether it is
  required, and an optional example. Kept with the engine's definition of that setting.
- **Vocabulary entry**: a name the rule language accepts (field, operator, pattern, dimension, total
  kind or tie-break), with its kind, description, types or arguments.
- **Generated documents**: the schema, vocabulary file, reference, agent guide and agent index,
  produced together from the above and the presets.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of contest-file settings and vocabulary entries have a description; the checks
  prove it.
- **SC-002**: Someone new to the project writes a valid file for a simple scheme from the reference
  alone, accepted by the engine within two attempts.
- **SC-003**: An AI assistant given only the agent index produces engine-valid files for three
  described schemes, with at most one fix round each.
- **SC-004**: The published reference, schema and vocabulary never differ from the engine's current
  definitions: any difference fails the checks.
- **SC-005**: The reference and agent index are reachable from the playground and help page in one
  click, and from any installation at the same addresses.
- **SC-006**: No change to scoring or validation: every existing test passes, and every preset still
  validates.

## Assumptions

- **Contest format version:** the format stays at version 1 (`worked-all/contest@1`). The feature
  adds descriptions, not settings.
- **The validate command:** the "existing validate command" is the organiser's contest check and
  preview commands (feature 008/012), and the playground's own check. The guide names them as they
  are.
- **The agent index:** it follows the widely used "llms.txt" convention (a short text file at the
  site root listing the important documents), so assistants that look for it find it.
- **Examples:** these come from the repository's presets, which describe schemes, not entrants.
- **The reference on the site:** it is served as a readable page generated from the same source,
  not a separately maintained copy.
- **Lists:** the list file format (`list@1`, used for counties, parishes and so on) is documented in
  the same reference.
- **Deployment:** this follows the usual path: merged to `main`, it deploys automatically.
