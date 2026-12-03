# Feature Specification: Go-Live Readiness

**Feature Branch**: `013-go-live-readiness`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Feature 013: go-live readiness (owner's choice, 2026-12-03). Prepare the first real installation for Worked All Europe 2027 (D1: 1 January to 30 November 2027, uploads close 5 December): a launch checklist and a dress rehearsal against a local installation, radio-kit's first tagged release and switching Worked All to the tag (D5), and the steps for the owner's real Cloudflare setup (D8). Every push, tag, repository creation and real deploy waits for the owner's explicit approval."

## Context

Twelve features have built the product, but nothing has run anywhere real. WAE 2027 opens on
1 January 2027, four weeks from now. Between today and then:

- **Worked All has no hosted repository.** Its CI and Deploy workflows have never run.
- **radio-kit** is a private repository with local commits that were never pushed. It has no
  tagged release (version `0.1.0-dev`). Worked All depends on it through a local folder link, a
  recorded exception to the constitution's "released with a version" rule.
- **SDARC's installation** (setup against the club's Cloudflare account, the domain
  `workedall.sdarc.net`, the CI secrets) is a list of owner follow-ups in OPERATIONS.md.
- **The season's start-up:**
  - the country file imported;
  - the members and invited lists loaded;
  - the club's settings;
  - WAE 2027 registered and published before 1 January.

  These are separate commands documented in different places. Missing one would show on the
  first day.
- **No rehearsal has run a whole season end to end:** install, open, uploads, close, judging,
  results, certificates and a backup restore, on one installation with the real commands.

This feature makes launching a checked, rehearsed, step-by-step operation. It also prepares every
outward step (pushing, tagging, creating the repository, the real setup and deploy) so that the
owner only has to approve and run it. None of them happens without that approval (009 FR-020).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One command says whether the site is ready to launch (Priority: P1)

A week before 1 January, the organiser runs one read-only command against SDARC's installation.
It lists every launch condition with ✓ or ✗ and what to do about each ✗:

- the site answers, and runs the expected version;
- migrations are applied;
- a country file is imported and recent;
- the members and invited lists are loaded, with how many entries;
- the club name and registration mode are set;
- WAE 2027 is registered, published (or open), with its dates as decided;
- a backup was taken recently;
- the point-in-time recovery bookmark is recorded;
- the custom domain, if one is configured, resolves to the site;
- the CI and Deploy secrets are present, by name only.

**Why this priority**: the cheapest protection against a broken first day.

**Independent Test**: run the check against a local installation prepared to pass, then break
each condition in turn. Each ✗ names its fix, and the exit status is non-zero while any blocking
condition fails.

**Acceptance Scenarios**:

1. **Given** a local installation with every condition met, **When** the launch check runs,
   **Then** every line shows ✓ and it exits 0.
2. **Given** an installation without a country file, **When** the check runs, **Then** that line
   shows ✗ with the command to fix it, and the check exits non-zero.
3. **Given** WAE 2027 still a draft, **When** the check runs, **Then** it says so and gives the
   publish command.
4. **Given** the check runs against SDARC's real installation, **When** it reads, **Then** it writes
   nothing (proved against a local database that refuses writes), and the owner approved that run.

---

### User Story 2 - A whole season, rehearsed on a local installation (Priority: P1)

Before going live, the maintainer rehearses the whole WAE 2027 season on a fresh local
installation, using the real commands and the site in a browser, with a test clock:

1. install with `setup` (local);
2. load synthetic members and invited lists;
3. register and publish WAE 2027;
4. the contest opens on 1 January;
5. entrants register, enter and upload logs from both clubs;
6. leaderboards and entrant pages update;
7. a country-file update re-scores;
8. uploads close on 5 December;
9. judging, a judges' adjustment, and the award preview;
10. final results;
11. certificates;
12. a backup, restored into a fresh database, gives identical results.

The rehearsal writes a report of every step with its outcome and timing.

**Why this priority**: every feature was tested on its own. This proves they work together,
in order, the way the season will run.

**Independent Test**: run the rehearsal from scratch. Every step passes, the final results equal
a full rebuild, and the report lists each step.

**Acceptance Scenarios**:

1. **Given** an empty local installation, **When** the rehearsal runs, **Then** every season step
   passes in order, and the final results and certificates exist.
2. **Given** the rehearsal's final results, **When** they are compared with a full rebuild from the
   stored contacts, **Then** they are identical.
3. **Given** the backup taken at the end, **When** it is restored into a fresh local database,
   **Then** the restored results, certificates and contacts are identical.
4. **Given** a step fails, **When** the rehearsal stops, **Then** the report names the step, what
   was expected, and what happened.

---

### User Story 3 - radio-kit's first release, ready for the owner to tag (Priority: P2)

radio-kit becomes a versioned release: version 0.1.0, a changelog section for the release, and its
tests passing. Everything is prepared locally: the version change, the changelog, and a release
check script. Worked All is ready to switch from the local folder link to the tag
(`github:m1dst/radio-kit#v0.1.0`, D5) with one command, once the owner has pushed the kit and
created the tag.

**Why this priority**: the constitution wants shared code released with a version, and CI can't
install a local folder link.

**Independent Test**:
- the kit's release check passes locally (version, changelog, a clean tree, tests);
- Worked All's switch command, run against a stand-in for the tag (a local copy at that version),
  updates the dependency and lockfile, and the kit-link check then refuses a switch back to a
  folder link.

**Acceptance Scenarios**:

1. **Given** the kit prepared for 0.1.0, **When** its release check runs, **Then** it passes, and it
   lists the owner's remaining steps: push, tag, and the token.
2. **Given** the switch command, **When** it runs against the stand-in tag, **Then** Worked All's
   dependency names the tag, its tests pass, and the kit-link check is satisfied.
3. **Given** the kit is not yet tagged, **When** the switch command runs for real, **Then** it
   refuses clearly ("tag v0.1.0 not found") and changes nothing.

---

### User Story 4 - The owner's launch runbook (Priority: P2)

The owner follows one runbook, with dates, from now to the first day:
- create the repository;
- push both repositories;
- tag the kit;
- add the CI token and the Deploy secrets;
- run setup against SDARC's Cloudflare account (with or without the custom domain);
- import the real country file;
- load the members and invited lists;
- register and publish WAE 2027;
- run the launch check;
- announce.

Each step says:
- who does it;
- the exact command;
- what success looks like;
- how to undo it;
- which steps need the owner's approval, because they touch a real account or a public place.

**Why this priority**: the launch is a sequence of outward steps that only the owner can take. They
need to be clear and in the right order.

**Independent Test**: the runbook names every owner follow-up from OPERATIONS.md, and every
command in it exists in the tools' help (a test). Each step has a "done when" and an "undo".

**Acceptance Scenarios**:

1. **Given** the runbook, **When** a step mentions a command, **Then** that command exists, with the
   options shown.
2. **Given** each step that touches a real account or a public place, **When** it is read,
   **Then** it is marked "owner approval", with its undo.
3. **Given** OPERATIONS.md's follow-ups for the owner, **When** the runbook is complete, **Then**
   each follow-up appears in it.

---

### Edge Cases

- **No custom domain:**
  - the launch check accepts the workers.dev address and says the domain is optional (D8);
  - when a domain is configured but doesn't yet resolve, that is a warning, not a failure, before
    the contest opens.
- **Secrets:** the launch check reads secret names only, never values.
- **GitHub:** without GitHub access configured, the CI secrets line says it can't check and how to
  check by hand. It is not a failure.
- **Before 1 January:** the contest being published, not yet open, is the expected state. After,
  it must be open.
- **A real-account run:** the launch check against SDARC's account is read-only and runs only with
  the owner's approval. In development it runs against local installations and fake accounts.
- **The rehearsal's clock:** time moves by the test clock, never by waiting. The whole rehearsal
  must finish in minutes.
- **The kit switch:**
  - it needs read access to the private kit (the owner's token);
  - without it, the switch explains how to provide it and changes nothing;
  - the token is never written to a file or a log.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The organiser tools MUST gain a read-only launch check that reports, for an
  installation:
  - the site's health and version;
  - migrations applied;
  - the country file (present, with its age);
  - the members and invited lists (with entry counts);
  - the club's settings;
  - the first contest's state against the date (published before its start, open after);
  - the latest backup's age;
  - the recovery bookmark;
  - the custom domain, when configured;
  - the CI and Deploy secrets, by name, when they can be read.
- **FR-002**: Each launch check line MUST say ✓, ✗, "warning" or "can't check" (never blocking: for example
  the GitHub secrets without GitHub access), and for ✗ and warnings the command
  or step that fixes it. The check MUST exit non-zero when any blocking line fails, and MUST write
  nothing anywhere.
- **FR-003**: The contest the check expects MUST be named by the organiser (default: WAE 2027), so
  the check works for later seasons too.
- **FR-004**: A season rehearsal MUST run the steps of User Story 2 on a fresh local installation,
  with the real commands and site and a test clock. It MUST stop at the first failing step and
  write a report: each step, its outcome, its duration, and on failure the expected and actual
  results.
- **FR-005**: The rehearsal MUST prove that:
  - final results equal a full rebuild;
  - certificates exist for the winners;
  - a backup restored into a fresh database reproduces results, certificates and contacts
    exactly.
- **FR-006**: The rehearsal MUST use synthetic data only (callsigns, logs and lists) and MUST NOT
  touch a real account.
- **FR-007**: radio-kit MUST be prepared for its first release:
  - version 0.1.0;
  - a changelog section for 0.1.0;
  - a release check (version format, changelog entry, clean working tree, tests passing) that
    lists the owner's remaining steps.

  Preparing is local commits only. Pushing and tagging are owner steps.
- **FR-008**: Worked All MUST gain a switch command that moves its kit dependency from the folder
  link to a named tag:
  - it refuses when the tag can't be resolved, changing nothing;
  - it never writes the access token anywhere;
  - after a switch, the existing kit-link check refuses a return to a folder link.
- **FR-009**: A launch runbook MUST give, in order and with target dates before 1 January 2027,
  every step from now to the first day, including every follow-up for the owner in OPERATIONS.md.
  Each step has:
  - the person who does it;
  - the exact command;
  - "done when";
  - "undo";
  - whether it needs owner approval.

  Every command in it MUST exist in the tools (checked by a test).
- **FR-010**: Nothing in this feature MUST:
  - push, tag or create a repository;
  - change a repository's visibility;
  - set a real secret;
  - run setup, deploy or the launch check against a real account

  without the owner's explicit approval at the time. Development uses local installations, fake
  accounts and dry runs only.
- **FR-011**: Existing tools (setup, deploy, doctor, admin status, backup and restore) MUST keep
  their behaviour. The launch check reuses their checks rather than duplicating them.

### Key Entities

- **Launch condition**: one thing that must be true on the first day. It has a name, a state (✓, ✗
  or warning), whether it blocks, and its fix.
- **Rehearsal report**: the ordered steps of a rehearsed season, each with its outcome, timing and,
  on failure, the expected and actual results.
- **Release**: radio-kit's version, changelog section and the owner's remaining steps.
- **Runbook step**: who does it, the command, done-when, undo, owner approval, and the target date.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The launch check detects each of at least 10 deliberately broken conditions, one at a
  time, each with its fix, and passes a fully prepared local installation.
- **SC-002**: A full season rehearsal (twelve steps) passes from an empty local installation in
  under 10 minutes on the development computer.
- **SC-003**: The rehearsal's final results equal a full rebuild, and its restored backup is
  identical.
- **SC-004**: Every owner follow-up in OPERATIONS.md, and every command the runbook names, is
  covered (checked by a test).
- **SC-005**: radio-kit's release check passes for 0.1.0, and Worked All's tests pass with the kit
  switched to a stand-in for the tag.
- **SC-006**: No real account, repository or secret is touched during development. Each launch
  action in the runbook waits for the owner.

## Assumptions

- **The contest:** WAE 2027 (D1). Registration is members plus invited clubs (D2). There are no
  power categories (D3).
- **The domain:** SDARC's installation uses `workedall.sdarc.net` if its DNS is on Cloudflare,
  otherwise the workers.dev address (D8). Either way is a valid launch.
- **Repositories:** the Worked All repository will be created by the owner under the same account
  as radio-kit, privately at first.
- **"Recent":**
  - a backup is recent within 7 days of the check. That is stricter than 008's 30-day status
    warning, because the launch is the moment to have a fresh one;
  - a country file is recent within 30 days. 008's status has no threshold for it, and AD1C
    updates the file roughly monthly.
- **The rehearsal** reuses the e2e server, the local database and the existing test helpers. It is
  run on demand (`npm run rehearse`) and in CI's e2e job, with its own local installation (not
  inside the shared e2e suite), not on every unit-test run.
- **Order of release work:** the kit's release preparation is a local commit. The switch is
  exercised against a stand-in. The real switch is the owner's runbook step after tagging.
- **Dependencies:** 008 (admin status, backup and restore), 009 (setup, deploy, doctor, CI), 007
  (lifecycle, results, certificates), and 004–006 (entrants, uploads, the site).
