# Feature Specification: War Machines on radio-kit

**Feature Branch**: `017-war-machines-on-kit`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Feature 017: War Machines on radio-kit (picked by the owner on 2026-12-04, approving changes to the War Machines repository, which was read-only until now). Completes the War Machines half of 001 (radio-kit foundations): War Machines stops carrying its own copies of the foundations radio-kit now holds (ADIF parsing; callsign/band/mode/time/locator/QSO normalisation, station resolution and fingerprints; access-key auth, sessions, recovery and rate limits under War Machines' frozen product identity; HTTP router, errors and headers; the import batch protocol; setup/deploy/doctor/backup/restore tooling; unstyled web plumbing; seeded random) and uses the kit instead, with no behaviour change for players or organisers. War Machines' own full CI is the regression suite: its tests change only in import paths. Constraints: radio-kit is private and untagged, so War Machines depends on it by a local file link for now; all War Machines changes are local commits on a feature branch, following War Machines' own constitution and Spec Kit process (its own spec copy with a Rollback section); no push, tag, PR merge or production deploy without the owner; staged so each stage can be rolled back alone (adif and ham, then auth/http/imports, then ops and web); where the kit differs from War Machines today, War Machines' behaviour wins unless a difference is already recorded in a kit ADR, and any kit fix is a local kit commit; no personal data leaves the machine; Worked All is unchanged apart from documentation."

## Context

**War Machines** is SDARC's live monthly FT8 game. **Worked All** is the club's year-long award
platform. Both need the same foundations:
- reading ADIF logs;
- tidying callsigns, bands, modes, times and locators, and deciding whose contact a QSO is;
- access keys, sign-in sessions, account recovery and rate limits;
- the web service plumbing (routes, errors, security headers) and the upload protocol;
- the organiser's tools to set up, deploy, check, back up and restore an installation.

Feature 001 created **radio-kit** to hold one shared copy (Worked All constitution VI), by
extracting those foundations from War Machines. Worked All has used the kit since. War Machines
still carries its own copies, so a fix made in one place doesn't reach the other, and the two copies
have begun to drift.

001 planned the second half: War Machines moves onto the kit, with no change anyone can see. It was
blocked because the War Machines repository was read-only. On 2026-12-04 the owner approved changing
it for this feature.

## Clarifications

### Session 2026-12-04

- Q: Which feature next, now that every scheme idea is built? → A: War Machines on radio-kit (the
  owner, approving changes to the War Machines repository).
- Q: Must backups taken before the change still restore? → A: No. War Machines isn't in
  production yet, so the owner accepts losing support for the old backup layout. Backups use the
  kit's layout from the switch onwards.
- Q: How are other differences between the kit and War Machines settled? → A: Ask the owner. Each
  one found is put to the owner, who may accept the kit's behaviour.
- Q: Which upload API should War Machines use: its own (`replaceGames`, refusal `reason`, per-game
  results with each batch) or the kit's import protocol? → A: The kit's protocol. War Machines'
  upload page and Worker switch to it, and the page gets the new scores another way.
- Q: Which wording for the "quota exceeded" and "upload too large" hints? → A: The kit's generic
  wording.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Logs are read exactly as before (Priority: P1)

A War Machines player uploads their monthly FT8 log. War Machines now reads it with the kit's ADIF
reader and QSO rules instead of its own. The player sees exactly what they saw before: the same
contacts accepted, the same ones refused for the same reasons, the same shots fired.

**Why this priority**: Log reading decides every game result. It is the most shared foundation and
the one most likely to drift, so it moves first, alone, where it is easiest to compare.

**Independent Test**: War Machines' log-reading tests and its edge-case log, run through the kit,
give record-for-record identical results to War Machines' own code before the change.

**Acceptance Scenarios**:

1. **Given** War Machines' edge-case ADIF log, **When** it is read and tidied through the kit,
   **Then** every record, every refusal reason and every contact fingerprint is identical to
   War Machines' output before the change.
2. **Given** a QSO logged under a club callsign with the player as operator, **When** War Machines
   decides whose contact it is, **Then** it is credited to the player as before (War Machines
   ADR-0018).
3. **Given** a log the player already uploaded this month, **When** they upload it again after the
   change, **Then** nothing new is added: the contacts are recognised as the same ones.
4. **Given** a callsign or locator that the kit treats differently from War Machines today,
   **When** such a log is read, **Then** the result follows the rule in [FR-006](#requirements).

---

### User Story 2 - Players stay signed in, and uploads behave the same (Priority: P1)

A player who registered before the change signs in with the same access key, and anyone already
signed in stays signed in. Uploads, retries and error messages work as before. Nobody re-registers
or notices anything.

**Why this priority**: Breaking sign-in would lock every player out of a live game. It must be
proven before any player meets the change.

**Independent Test**: Access keys, recovery codes and session cookies created by War Machines'
current code are accepted after the switch, War Machines' sign-in, upload and API tests pass
unchanged, and a Worked All key is refused by War Machines.

**Acceptance Scenarios**:

1. **Given** a player registered before the change, **When** they sign in with their existing
   access key afterwards, **Then** sign-in succeeds, and their existing session cookie stays valid.
2. **Given** a player who saved a recovery code before the change, **When** they recover their
   account afterwards, **Then** recovery works as before.
3. **Given** an upload retried with the same batch token, **When** it arrives twice, **Then** it is
   applied once, as today.
4. **Given** a Worked All access key or session, **When** it is presented to War Machines, **Then**
   it is refused, and the reverse also holds.
5. **Given** any request War Machines answers with an error today, **When** it is repeated after the
   change, **Then** the status and error code are the same, and so is the message, except the two
   hints whose wording the owner accepted from the kit.

---

### User Story 3 - The organiser's tools work as before (Priority: P2)

The organiser runs setup, deploy, the health check, backup and restore as before, and the same
commands reach the same Cloudflare worker and database. Backups use the kit's file layout from the
switch onwards: backups taken before it aren't supported (the owner's choice; War Machines isn't in
production yet). The game's web pages look and behave the same.

**Why this priority**: The tools touch live deployments, so they move last, once the game itself has
proven the kit, and in a quiet week rather than near a month's end.

**Independent Test**: Before the switch, record what War Machines' tools produce for fixed inputs
(the deploy dry run, the generated configuration and the installation record). After it, the same
inputs give the same outputs, and a backup taken after the switch restores.

**Acceptance Scenarios**:

1. **Given** an existing War Machines installation, **When** the organiser runs deploy after the
   change, **Then** it targets the same worker and database, with no new prompts and no change to
   data.
2. **Given** a War Machines backup taken with the changed tools, **When** it is restored, **Then**
   it restores completely, under War Machines' identity.
3. **Given** a Worked All backup, **When** someone tries to restore it into War Machines, **Then**
   it is refused.
4. **Given** the fixed inputs recorded before the switch, **When** the changed tools run, **Then**
   every recorded output is identical.
5. **Given** a month's fleet drawn before the change, **When** it is drawn again from the same seed
   afterwards, **Then** it is identical.

---

### User Story 4 - Every stage can be undone, and the owner makes the outward steps (Priority: P2)

The maintainer makes the change in stages: log reading and seeded random first, then sign-in, the
web service, uploads and web plumbing, then the organiser's tools. Each stage can be undone by
reverting it, latest first (each builds on the one before), with no data to migrate back. Everything stays on this computer until the owner
decides to publish the kit, merge War Machines' branch and deploy.

**Why this priority**: War Machines is about to go live, and the kit is private and unreleased. Without a clean
way back, and without the owner in charge of each outward step, the change is too risky to take.

**Independent Test**: Revert the stages latest first; after each revert, War Machines' full checks
still pass.
A list of the owner's steps names everything left to do outside this computer.

**Acceptance Scenarios**:

1. **Given** the three stages committed, **When** they are reverted one at a time, latest first,
   **Then** War Machines' full checks pass after each revert, and no stored data needs changing.
2. **Given** the finished feature, **When** the owner reads War Machines' own spec for it, **Then**
   it has a Rollback section and lists each owner step: release the kit, point War Machines at the
   release, push and merge, deploy, and compare live results before and after.
3. **Given** the finished feature, **When** the War Machines and radio-kit repositories are
   inspected, **Then** nothing has been pushed, tagged or deployed.

### Edge Cases

- **A game is in progress.** Completed games never change (War Machines constitution IV). The change
  touches no stored game, so a month in progress continues with the same fleet and results.
- **The kit already behaves differently from War Machines.** A survey of both repositories
  (2026-12-04) found these differences:
  - **Callsigns:** the kit accepts longer special-event callsigns, such as LY100RADIO and 4UNR,
    which War Machines refuses today.
  - **Locators:** the kit treats a logged "RR73" as no locator; War Machines keeps it.
  - **Backups:** the kit's backup file layout differs from War Machines' `.wmbak` layout, so the
    kit can't read War Machines' existing backups. Accepted by the owner (Clarifications).
  - **Uploads:** the kit's upload request and response use different field names (periods replaced,
    refusal codes), and lack War Machines' per-game results.
  - **Error hints:** two hints (quota exceeded, upload too large) differ in wording.

  The first two are club decisions recorded in Worked All (002, 2026-12-01). The owner accepted the
  backup layout, the kit's upload protocol and the kit's hint wording (Clarifications). Any
  difference found later is put to the owner, as [FR-006](#requirements) says.
- **Old backups.** Backups taken before the change use War Machines' old file layout, and won't
  restore with the changed tools. The owner accepts this: War Machines isn't in production yet.
  The organiser should take a fresh backup straight after the switch.
- **War Machines code with no kit equivalent.** The game engine, fleet geometry, game-specific
  error codes and the game's own pages stay in War Machines.
- **The kit has nothing to install from.** The kit is private and untagged, so War Machines links
  to the local copy for now. War Machines' hosted checks can't install it until the owner releases
  the kit, so the checks run on this computer.
- **A kit test needs a War Machines fact.** For example, the exact database tables, or a backup
  file made by today's tools. That fact is captured from War Machines' current code into a fixture
  before anything moves, and is never typed from memory.
- **Personal data.** Captured fixtures hold synthetic callsigns and keys only. No player's key,
  log or backup is copied, and nothing leaves this computer.

## Requirements *(mandatory)*

### Functional Requirements

**Moving onto the kit**

- **FR-001**: War Machines MUST read and tidy logs with the kit: the ADIF reader, callsigns, bands,
  modes, times, locators, deciding whose contact a QSO is, and contact fingerprints. Its own copies
  MUST be removed.
- **FR-002**: War Machines MUST use the kit for access keys, sessions, account recovery and rate
  limits. It MUST do so under its own frozen product identity (key prefix, cookie name and the
  secrets' domain strings), so every existing key, recovery code and session keeps working.
- **FR-003**: War Machines MUST use the kit's web service plumbing (routes, body limits, error
  envelope, security headers and cross-site request checks) and the kit's upload batch protocol.
  Its game-specific error codes MUST stay its own, added on top of the kit's.
- **FR-003a**: War Machines' web API MUST stay as it is (paths, request and response fields,
  error codes and statuses), except for two changes the owner accepted:
  - **Uploads use the kit's import protocol.** A replace upload names the months it replaces as
    the protocol's scopes, refusals carry a code, and a batch's response no longer carries each
    game's new score. The upload page MUST still show the player their new scores after an upload,
    obtained another way, and MUST still let them replace up to three months' logs.
  - **Two error hints use the kit's generic wording** (quota exceeded; upload too large).

  The upload change MUST be recorded in War Machines' API contract and a War Machines decision
  record. Whether it needs a new API version is decided against War Machines' constitution in
  planning.
- **FR-004**: War Machines' setup, deploy, health check, backup, restore and the migration and
  portability checks MUST run on the kit, with War Machines' names, files and settings supplied as
  its configuration. The same commands MUST keep working.
- **FR-005**: War Machines MUST use the kit's unstyled web plumbing and its seeded random numbers,
  where they replace War Machines' own. Fleets drawn from a given seed MUST be unchanged.

**No change anyone can see**

- **FR-006**: Every difference between the kit and War Machines today MUST be put to the owner,
  with its effect on players and organisers, before it is settled. The owner either accepts the
  kit's behaviour, or War Machines' behaviour is kept (the kit is fixed or made configurable in a
  local kit commit, or War Machines keeps its own rule). Accepted so far:
  - the two recorded club decisions (special-event callsigns; "RR73" as no locator);
  - the kit's backup layout;
  - the kit's import protocol for uploads, and its generic wording for two error hints
    (FR-003a).

  Every accepted difference MUST be listed in War Machines' spec with its effect. It applies only
  from the switch onwards and MUST never change a completed game. A difference not yet put to the
  owner keeps War Machines' behaviour.
- **FR-007**: For War Machines' edge-case log and a list of at least 200 callsigns, the kit MUST give
  output identical to War Machines' current code: records, refusals, normalised values, station
  decisions and fingerprints. This is captured from War Machines before the switch.
- **FR-008**: Access keys, recovery codes and session tokens made by War Machines' current code MUST
  verify after the switch. Keys and sessions of another product (Worked All) MUST NOT verify.
- **FR-009**: For fixed inputs, the organiser's tools MUST give the outputs recorded before the
  switch: the deploy dry run, the generated configuration and the installation record. A backup
  made by the changed tools MUST restore under War Machines' identity, and another product's
  backup MUST be refused. Backups made before the switch need not restore (owner decision).
- **FR-010**: War Machines' full checks (unit, integration and end-to-end tests, type checking,
  lint, and its migration, portability and rollback-note checks) MUST pass after each stage. Its
  tests MUST change only in where they import from, unless the change follows from an accepted
  difference under FR-006 (for example, the upload tests' request and response shapes).

**Stages, rollback and the owner**

- **FR-011**: The change MUST come in three stages, each its own commit or commits on a War Machines
  feature branch:
  1. log reading and seeded random;
  2. sign-in, the web service, uploads and the web plumbing;
  3. the organiser's tools.

  Each stage builds on the one before. The stages MUST be revertible latest first, each in one
  step, with War Machines' checks passing after each revert and no data to migrate.
- **FR-012**: War Machines MUST get its own spec for the change, through its own Spec Kit process
  and constitution. It MUST have a Rollback section (revert the dependency change; no data
  migration) and the list of owner steps.
- **FR-013**: War Machines MUST depend on the kit through a link to the local kit until the owner
  releases it. Pointing War Machines at the release, and turning on War Machines' kit-pin check in
  its hosted checks, are owner steps.
- **FR-014**: Nothing may be pushed, tagged, merged or deployed, for War Machines or the kit,
  without the owner. Production adoption (001 T090: deploying War Machines on the kit, and comparing
  players, scores and leaderboards before and after) stays an owner step.
- **FR-015**: Any kit change this feature needs MUST be a local kit commit, with the kit's own
  tests passing. Worked All MUST keep passing its full checks on the changed kit.

**Records**

- **FR-016**: Worked All's 001 task list and traceability MUST be updated to show what this feature
  completed and what remains for the owner. Worked All's code MUST NOT change, except where a kit
  change requires it.
- **FR-017**: Facts captured from War Machines for the kit's tests (characterisation snapshots,
  golden verifiers, backup and database fixtures) MUST use synthetic data only. No real player's
  key, log or backup is copied, and nothing leaves this computer.

### Key Entities

- **Product identity**: what makes an installation War Machines rather than Worked All. It covers
  the key prefix, session cookie name, the secrets' domain strings and the backup file type. War
  Machines' identity is frozen: it must match what its current code uses.
- **Characterisation snapshot**: the output of War Machines' current code for fixed inputs (logs,
  callsigns, keys, tool runs), captured before anything moves. After the switch the kit must
  reproduce it exactly.
- **Stage**: one revertible step of the move (log reading and random; sign-in, web service,
  uploads and web plumbing; organiser tools), with its own checks. Stages revert latest first.
- **Listed difference**: a place where the kit already behaves differently from War Machines, with
  the kit decision record that explains it and its effect on War Machines.
- **Owner step**: an action outside this computer that only the owner takes: release the kit, point
  War Machines at the release, push and merge, deploy, and compare live results.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: War Machines carries no second copy of any foundation the kit holds. A search of its
  code finds none of the moved files.
- **SC-002**: 100% of War Machines' remaining tests pass after each stage. Test changes are
  limited to import locations and the accepted differences. Tests of code that moved to the kit
  are removed only once a kit test or a characterisation snapshot covers the same input.
- **SC-003**: Every characterisation snapshot matches exactly: every record, refusal, fingerprint,
  verifier and recorded tool output, with no differences outside the listed ones.
- **SC-004**: A player registered before the change signs in after it with no action of their own:
  0 players need to re-register or sign in again.
- **SC-005**: The three stages can be reverted latest first, each in one step, and War Machines'
  checks pass after each revert.
- **SC-006**: Worked All's full checks and the kit's tests pass on the final kit, and Worked All's
  acceptance audit reports no new gap.
- **SC-007**: Nothing has left this computer: no push, tag, merge or deploy, for either repository.

## Assumptions

- **The kit already holds the foundations.** Its log reading, sign-in, web service, upload, tools,
  web plumbing and random parts exist locally, as built by 001 and Worked All 003–011. This feature
  moves War Machines onto them, and fixes the kit where War Machines' behaviour must win.
- **Order and timing follow 001's plan.** Log reading comes first and the tools last. The owner
  chooses when to deploy: in a quiet week, not near a month's end and its grace period.
- **War Machines' process.** War Machines has its own constitution and Spec Kit. Its spec for this
  change lives in its own `specs/` (numbered after its existing ten, as 001 planned:
  `011-adopt-radio-kit`). This Worked All spec is the plan of record across the three repositories.
- **Checks run on this computer.** War Machines' hosted checks can't install a private, unreleased
  kit, so its full checks run locally (its `ci:local`) until the owner releases the kit.
- **Accepted differences.** The owner has accepted every difference the survey found:
  - the two recorded club decisions (special-event callsigns accepted; an "RR73" locator treated
    as none);
  - the kit's backup layout;
  - the kit's import protocol;
  - the kit's generic hint wording.

  Any difference found later goes to the owner.
- **Worked All doesn't change.** It already uses the kit through its local link. Only its
  documentation records the outcome.
