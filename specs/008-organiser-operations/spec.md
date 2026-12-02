# Feature Specification: Organiser Operations

**Feature Branch**: `008-organiser-operations`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Organiser operations for Worked All (feature 008, WORKED_ALL_SPEC.md §2 row 008, §3, §4, §10): one front door `npm run admin` over the existing organiser commands with an at-a-glance status; creating a contest from a preset or file, validated, previewed and published; previewing draft or amended rules against ADIF files and the entrants' stored contacts locally, writing nothing; audited rules amendments for published, open and closed contests with a diff, a projected effect and re-scoring (constitution V); backup and restore moved into radio-kit's ops module and used here, with manifests, optional encryption, private storage and a guarded restore; and an operations runbook. Within the Cloudflare Free plan, no new services, nothing secret committed."

## Context

Features 002–007 each added organiser commands as they were needed: `contest` (rules files),
`refdata` (country file, lists, contest registration), `entrants` (accounts, recovery, aliases,
entries, registration, settings), `scoring` (rebuilds, jobs, explanations), `archive` (past
results) and `results` (lifecycle, adjustments, finalising). They work, but an organiser has to know
which of six commands holds what, and three things the product needs are still missing:

- **Amending the rules of an open contest.** The constitution (V) allows it only through an audited
  command that records the reason and both rules hashes, adds a public changelog entry and re-scores
  everyone. Registration currently refuses any change once a contest is open.
- **Trying rules out before using them.** Creating a contest means hand-editing a preset; there is
  no way to see what a draft or an amendment would do to this year's standings first.
- **Backups.** The club's database holds every entrant, contact and result. War Machines has a
  tested backup and restore; the constitution (VI) says such tooling lives once, in the shared kit,
  not copied.

This feature gives organisers one front door, closes those three gaps, and writes down how to run a
season.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One place to start, and a quick health check (Priority: P1)

An organiser runs `npm run admin` and sees the groups of commands with a line each. `npm run admin
-- status` tells them in one screen what needs attention: each contest's status and next step,
re-scoring still to do, how much of today's free allowance is used, how old the country file is and
whether an update is waiting for confirmation, the last members sync and any changes waiting for
confirmation, alias and recovery requests waiting, and how long ago the last backup was taken.

**Why this priority**: Organisers are volunteers who run a season a few times a year; finding the
right command and noticing what needs doing matters more than any single new command.

**Independent Test**: On a local database with two contests, a pending alias request, a staged
country file and no backup, run `admin status` and `admin help`; then run three existing commands
through `admin` and compare their results with the original commands.

**Acceptance Scenarios**:

1. **Given** any installation, **When** the organiser runs `admin` or `admin help`, **Then** they
   see every group with a one-line description; `admin help <group>` lists that group's commands
   with their arguments.
2. **Given** an existing command (for example `entrants show G4OED`), **When** it is run as `admin
   entrants show G4OED`, **Then** it does exactly the same and the original command still works.
3. **Given** a database with pending work, **When** the organiser runs `admin status`, **Then** it
   shows each contest with its status and next step, pending re-scoring, today's use of the daily
   allowances (rows written, uploads paused or not), the country file's version and age with any
   staged update, the last members sync and pending confirmations, pending alias and recovery
   requests, and the last backup's age, each needing action marked as such.
4. **Given** `--json`, **When** status runs, **Then** the same facts come back as JSON.
5. **Given** a write against the live database, **When** it runs without `--yes`, **Then** it asks
   for confirmation naming the database first.

---

### User Story 2 - Set up next year's contest (Priority: P1)

The organiser starts next year's contest from a past one: `admin contest new --from wae-2027 --id
wae-2028`, which writes a rules file with the year moved on, the dates shifted and a new title,
validates it, and shows any problems with where they are. They read the generated rules page, edit
the file if needed, register it as a draft, and publish it when ready.

**Why this priority**: Every season starts here; today it means copying JSON by hand.

**Independent Test**: Create WAE 2028 from WAE 2027, check the dates and title, preview the rules
text, register it as a draft, publish it, and check it appears as published.

**Acceptance Scenarios**:

1. **Given** a preset or an existing contest, **When** the organiser runs `contest new --from <id>
   --id <new-id> [--year <year>] [--title "…"]`, **Then** a rules file is written to the club's
   private contests folder (ignored by version control: a club's own contests are installation
   data) with the new id and title and every date (start, end, uploads close, periods) moved by the
   same number of years, and it validates.
2. **Given** a rules file, **When** the organiser runs `contest check <file>`, **Then** they see
   every error and warning with its location and a plain explanation, or "valid".
3. **Given** a rules file, **When** the organiser runs `contest rules <file>`, **Then** they see the
   generated rules page as text, exactly as the site will show it.
4. **Given** a valid file, **When** the organiser registers it as a draft and later publishes it
   with confirmation, **Then** the contest is published with its rules frozen (constitution V), and
   both steps are audited.
5. **Given** a file whose id already exists (other than its own draft), **When** the organiser tries
   to create or register it, **Then** it is refused with the reason.

---

### User Story 3 - See what rules would do before using them (Priority: P2)

Before publishing or amending, the organiser previews the rules against real logs: a folder of ADIF
files, the entrants' stored contacts in the club's database, or both. They see the standings each
board would have, who would win each award, and a summary of why contacts wouldn't count (outside
the dates, wrong band, not in the set…). Nothing is written anywhere.

**Why this priority**: It turns rules changes from guesswork into a reviewed decision; but setting
up and amending work without it.

**Independent Test**: Preview a draft against two ADIF files and against the stored contacts of a
local database; compare the database preview of the contest's current rules with its live
standings; check nothing in the database changed.

**Acceptance Scenarios**:

1. **Given** a rules file and ADIF files, **When** the organiser runs `contest preview <file> --logs
   <files or folder>`, **Then** they see, per board, the ranked entrants with totals, the award
   winners, and counts of contacts not counted grouped by reason.
2. **Given** a rules file and the club's database, **When** they run `contest preview <file>
   --stored`, **Then** each entrant's stored contacts are scored under the file's rules, with
   entrants' current entries, groups and declarations.
3. **Given** the contest's own current rules, **When** previewed with `--stored`, **Then** the
   standings equal the live standings.
4. **Given** any preview, **When** it finishes, **Then** the database is unchanged (it is read
   only) and no Worker request does the scoring.
5. **Given** `--json`, **When** a preview runs, **Then** the standings, awards and reasons come back
   as JSON.

---

### User Story 4 - Amend the rules of a running contest (Priority: P1)

Mid-season the club decides to add 4m to the bands. The organiser edits the rules file and runs
`admin contest amend wae-2027 rules.json --reason "4m added at the AGM"`. They see what changes
(dates, bands, boards, awards, scoring, the rules text) and how the standings would move, confirm,
and the amendment is recorded and published on the contest's changelog and rules page, and every
entrant is re-scored.

**Why this priority**: The constitution allows amendments only through such a command; without it
a mistake in the rules can't be fixed during the season.

**Independent Test**: Amend an open contest's bands; check the diff and projection shown, the
recorded amendment (old and new hashes, reason), the changelog and rules page, and that
re-scoring brings every entrant to what a rebuild under the new rules gives.

**Acceptance Scenarios**:

1. **Given** a published, open or closed contest and a valid rules file with the same id, **When**
   the organiser runs `contest amend`, **Then** they see a readable diff (dates, contacts filter,
   entity and scoring, boards, awards, entry rules) and the rules-text changes, and the projected
   standings (as a preview with `--stored`) beside the current ones.
2. **Given** they confirm, **When** the amendment is applied, **Then** the contest's rules and hash
   change, an amendment record keeps the old and new hashes, the reason, who and when, a public
   changelog entry is added and shown on the rules page, and every entrant is queued for re-scoring
   (an open contest's standings follow within the usual re-scoring time).
3. **Given** a contest in judging or final, or a file with a different id, **When** amend is run,
   **Then** it is refused with the reason (judging uses adjustments; final uses corrections).
4. **Given** an amendment that would contradict the contest's current status (for example moving an
   open contest's start into the future, or a closed contest's end after now), **When** amend is
   run, **Then** it is refused, naming the date and the status.
5. **Given** an amended contest, **When** the organiser runs a full rebuild, **Then** it agrees with
   the re-scored results.

---

### User Story 5 - Back up the club's data and restore it (Priority: P1)

The organiser takes a backup before the season and before risky changes: `admin backup --env
remote` saves the whole database to a private folder with a manifest, optionally encrypted with a
passphrase. If something goes badly wrong, `admin restore --file …` puts a backup into an empty
database (or, deliberately, over the live one after typing its name), having first taken a backup
of what was there, and checks that every table's row count matches.

**Why this priority**: Losing a season's logs or results would be the worst thing that could
happen to the club's competition.

**Independent Test**: Back up a local database with data, restore it into a fresh one, and compare
every table; try restoring over a non-empty database without and with the typed name; try an
encrypted backup with the right and a wrong passphrase.

**Acceptance Scenarios**:

1. **Given** a database, **When** the organiser runs `backup`, **Then** a backup file and a manifest
   (checksum, size, row count per table, migrations applied, product and kit versions, when, from
   which database) are written under the private backups folder, which is never committed.
2. **Given** `--encrypt`, **When** a backup is taken, **Then** only an encrypted file (and its
   manifest, which holds no personal data) remains; the passphrase is asked for, never stored.
3. **Given** a backup and an empty database, **When** the organiser restores it, **Then** every
   table's row count and the migrations match the manifest, and the site works with the restored
   data.
4. **Given** a database with data, **When** restore runs without `--force-overwrite` and the typed
   database name, **Then** it is refused and nothing changes; with both, a pre-restore backup is
   taken first, then the restore.
5. **Given** a tampered file or a wrong passphrase, **When** restore runs, **Then** it stops before
   changing anything, saying why.
6. **Given** the runbook, **When** a backup isn't available, **Then** the organiser can follow the
   documented second path (the platform's point-in-time recovery).

---

### User Story 6 - Know what to do and when (Priority: P3)

A new organiser reads the operations runbook: the season's calendar (before opening, during the
season, at the close, results night, after the season) with the commands for each step, and what to
do when an upload fails, the country file changes, a member asks for account recovery or deletion,
a member asks to be removed from past results, or results need correcting.

**Why this priority**: It's documentation; valuable, but the commands work without it.

**Independent Test**: Follow the runbook's season calendar on a local database from creating a
contest to publishing results, using only the commands it names.

**Acceptance Scenarios**:

1. **Given** the runbook, **When** a new organiser follows the season calendar, **Then** every
   command it names exists and does what it says.
2. **Given** each "what to do when…" situation, **When** the organiser looks it up, **Then** it
   names the commands, what to check first, and who to tell.

---

### Edge Cases

- **`admin` with an unknown group or command:** usage with the closest match ("did you mean …").
- **Status with no contests, no backups, no country file:** each line says so; nothing fails.
- **Status against the live database:** read only; no confirmation needed.
- **`contest new` from a contest with periods:** every period's dates and deadlines move too; the
  result must still validate (periods inside the contest, deadlines in order).
- **`contest new` landing on 29 February:** moved to 28 February, and the organiser is told.
- **Preview of a very large log folder:** runs locally with no time limit; shows progress.
- **Preview with `--stored` against the live database:** reads the entrants' contacts in pages; no
  writes; works with a Free-plan database (bounded queries).
- **Preview of a contest with custom fields:** stored contacts use the values entrants gave; ADIF
  files can't hold them, so those contacts are reported as missing a value.
- **Amending a contest's uploads-close time after its reference data froze:** refused; the freeze
  is final (constitution V).
- **Amending a board that judges' adjustments refer to:** only possible before judging, so there are
  none; nothing to carry over.
- **Two amendments in quick succession:** the second waits until the first's re-scoring is queued;
  re-scoring always runs under the latest rules.
- **Amending a contest with withdrawn entrants:** they keep their credits (005), so they are
  re-scored too; otherwise a rebuild would disagree.
- **A large amendment:** the public summary is cut to fit, ending "and N more changes"; the full
  diff is kept in the audit record.
- **An amendment that changes nothing:** refused ("the rules are identical").
- **Backup while uploads are happening:** the export is consistent at a moment; uploads after it
  aren't in it, and the manifest records the time.
- **Restoring a backup from an older version of the site:** its migrations are applied after the
  restore, then counts are checked.
- **Restoring a backup from a newer version:** refused, naming the migrations the backup has and
  this site doesn't (the package version isn't bumped per release, so migrations are what tell).
- **A restore that fails part-way** (network, platform limits): the database may be left
  incomplete; the command says so and prints the pre-restore backup's path and the exact command to
  put it back, and the point-in-time route.
- **An unencrypted backup of the live database:** taken, with a warning that the file holds
  personal data unencrypted.
- **Lost passphrase:** the backup can't be read; the runbook says to keep passphrases in the club's
  password manager.
- **Backup folder inside the repository:** it's ignored by version control; the command checks this
  before writing.

## Requirements *(mandatory)*

### Functional Requirements

**The front door**

- **FR-001**: An `admin` command MUST group every organiser command (contest, results, entrants,
  recovery, aliases, entries, registration, settings, lists and members, country, scoring, archive,
  backup, restore, status) and run each exactly as its existing command does; the existing commands
  MUST keep working unchanged.
- **FR-002**: `admin`, `admin help` and `admin help <group>` MUST list groups and commands with a
  line each and their arguments; an unknown name MUST suggest the closest.
- **FR-003**: Every command MUST accept the same options with the same meaning: the database (local
  or live), the organiser's name for the audit trail, a reason for writes, skipping confirmations,
  and machine-readable output.
- **FR-004**: Writes to the live database MUST ask for confirmation naming the database unless told
  not to.
- **FR-005**: `admin status` MUST show, read only: each contest's status, next step and when;
  pending re-scoring work; today's use of the daily allowances and whether uploads are paused; the
  country file's version and age and any staged update awaiting confirmation; the last members sync
  and pending confirmations; pending alias and recovery requests; the age of the latest backup in
  the backups folder. Items needing action MUST be marked.

**Creating and publishing contests**

- **FR-006**: `contest new` MUST create a rules file from a preset or an existing contest with a new
  id, title and year, moving every date by whole years, and validate it. The file MUST be written
  by default to a private folder version control ignores (a club's own contests are installation
  data, constitution II), and an output path version control doesn't ignore MUST be refused.
- **FR-007**: `contest check` MUST report every validation error and warning with its location and
  an explanation; `contest rules` MUST show the generated rules text exactly as the site does.
- **FR-008**: Registering as a draft and publishing MUST be separate, audited steps; publishing MUST
  ask for confirmation and MUST refuse a file with errors.

**Preview**

- **FR-009**: `contest preview` MUST score a rules file locally against ADIF files, the entrants'
  stored contacts (read only), or both, and show per board the ranked entrants and totals, the
  award winners, and the counts of contacts not counted by reason.
- **FR-010**: A preview MUST NOT write to any database and MUST NOT ask the site's Worker to score.
- **FR-011**: A `--stored` preview of a contest's current rules MUST equal its live standings.

**Amendments**

- **FR-012**: `contest amend` MUST accept a valid rules file with the contest's id for a published,
  open or closed contest, and refuse judging and final contests, a different id, identical rules,
  and changes that contradict the contest's status (its start already passed must stay passed; its
  end already passed must stay passed; a frozen contest's uploads-close time can't change).
- **FR-013**: Before confirming, amend MUST show a readable diff of the rules (dates, contacts
  filter, entity and scoring, boards, awards, entry rules), the rules-text changes, and the
  projected standings beside the current ones.
- **FR-014**: Applying an amendment MUST, in one step: replace the contest's rules and hash; record
  the amendment (contest, old hash, new hash, reason, organiser, time); add a public changelog
  entry (its summary at most 500 characters); and queue every entry of the contest for re-scoring,
  withdrawn entries included (they keep their credits). The rules page MUST show the amendment
  history.
- **FR-015**: After an amendment's re-scoring, a full rebuild MUST agree with the stored results.

**Backup and restore**

- **FR-016**: Backup and restore MUST live in the shared kit (one copy, constitution VI),
  parameterised by product (format name, tables to count, migrations), and Worked All MUST use them.
  The other product keeps its own copy until its owner adopts the kit's.
- **FR-017**: A backup MUST export the whole database and write a manifest (format, checksum, size,
  row count per table, migrations, product and kit versions, time, source database), into a backups
  folder that version control ignores.
- **FR-018**: With encryption chosen, the backup MUST be encrypted with a key derived from a
  passphrase asked for at the time, never stored, and only the encrypted file and its manifest kept.
  Without encryption, a backup of the live database MUST warn that the file holds personal data
  unencrypted.
- **FR-019**: Restore MUST verify the checksum (after decrypting) before changing anything; refuse a
  database holding entrants, contests or contacts unless forced with the database's name typed;
  take a pre-restore backup of a non-empty target; restore; apply any later migrations; and verify
  row counts and migrations against the manifest. If a step after the first change fails, it MUST
  say the database may be incomplete and print the pre-restore backup's path, the command to
  restore it, and the point-in-time route.
- **FR-020**: Restore MUST refuse a backup made by a newer version of the site than the one
  restoring it: one whose migrations include any this site doesn't have.

**Runbook**

- **FR-021**: An operations runbook MUST give the season's calendar with the commands for each step
  and "what to do when…" for failed uploads, country-file changes, recovery, deletion, removal from
  past results, and results corrections.

**All of the above**

- **FR-022**: Commands MUST work with the Free plan's limits (bounded queries; heavy work in the
  organiser's command, never a Worker request) and add no new services or secrets.
- **FR-023**: Nothing personal (backups, archive files, logs) and nothing secret MUST be written
  inside version control; commands that write files check this.

### Key Entities

- **Amendment**: contest, old rules hash, new rules hash, reason, organiser, time; with the public
  changelog entry it produced.
- **Backup**: a database export file (optionally encrypted) and its manifest (format, checksum,
  size, row counts per table, migrations, versions, time, source).
- **Preview**: a computed, unsaved set of standings, awards and not-counted reasons for a rules
  document against a set of contacts.
- **Status report**: the facts `admin status` gathers, each with whether it needs action.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new organiser can find and run the command for any task in the runbook from `admin
  help` alone, without reading source code (checked by following the runbook end to end).
- **SC-002**: Next year's contest can be created from this year's, checked, previewed and published
  in under 10 minutes.
- **SC-003**: A `--stored` preview of a contest's current rules equals its live standings exactly.
- **SC-004**: After any amendment and its re-scoring, a full rebuild agrees with the stored results.
- **SC-005**: A backup restored into an empty database gives identical row counts in every table,
  and the restored site serves the same leaderboards and results.
- **SC-006**: A restore never changes a non-empty database without the typed confirmation, and
  never changes anything when the file is tampered with or the passphrase is wrong.
- **SC-007**: A backup of a season-sized database (200 entrants, 100,000 contacts) takes under 2
  minutes and stays within the day's Free-plan read allowance.
- **SC-008**: No command writes personal data or secrets into version-controlled files (checked by
  test).

## Assumptions

- **The front door delegates**: `admin` runs the existing commands; their behaviour, tests and
  documentation stay. New commands (status, contest new/check/preview/amend/publish, backup,
  restore) live under `admin` and, where natural, in their existing command too.
- **Backups are taken by the organiser**, on their computer, not on a schedule: the Free plan has no
  storage to keep them in. The runbook recommends before the season, before amendments and imports,
  at the close and after results. The platform's point-in-time recovery is the second path.
- **Encryption is optional but recommended** for backups that leave the organiser's computer, and
  an unencrypted backup of the live database warns; the manifest holds no personal data so it can
  be read without the passphrase.
- **Previews use the stored fields only**: comments, names and other ADIF fields were never stored
  (005), so `--stored` previews see exactly what scoring sees.
- **Amendments re-score through 005's scoring jobs** for every entry, as country-file re-scans do;
  a large amendment takes as long as a country-file update (005's capacity).
- **Club contests are installation data**: `contest new` writes to `data/private/contests/` by
  default; only the historical presets are committed (constitution VIII).
- **Kit work**: backup and restore are added to radio-kit locally (committed, not pushed or
  released); Worked All keeps using the local kit until its first tagged release. This is a
  recorded exception to constitution VI's "released with a version", by the owner's decision, until
  that first tag. War Machines is not changed; adopting the kit's copy there is a follow-up for its
  owner.
- **No web admin interface**: organisers use the command line, as the product spec decided.
- **Scale**: as earlier features (≤ 200 entrants, ≤ 20 contests, ≈ 100,000 contacts a season).
- **Dependencies**: 002 (engine, validation, rules text), 003 (contest store, reference data,
  re-score requests), 004 (entrants commands), 005 (scoring, rebuild, re-score capacity), 006
  (cache versions for the rules page), 007 (results commands), radio-kit `ops`.
