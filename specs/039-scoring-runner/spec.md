# Feature Specification: The scoring runner

**Feature Branch**: `039-scoring-runner`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "the ADR-0041 scoring runner" (owner, 2026-12-23), after accepting
ADR-0041 and constitution 1.2.0 the same day.

## Background

When something changes that affects scores after contacts are in, the site re-scores the entrants it
touches. That includes an organiser's rules amendment, a disallowance or adjustment, a members-list
or alias change, a new country file, a withdrawn entrant or a restored backup. Today that work moves
only when the 5-minute scheduled run fires, and each run handles at most 500 to 1,000 contacts
(ADR-0013). So:

- even a one-entrant change takes up to 5 minutes to show, often longer while other scheduled jobs
  are due;
- a change touching a busy contest takes hours, and a large one days, unless the organiser runs
  the re-score on their own computer (`npm run scoring -- step`);
- while scoring is due, the scheduled run spends itself on scoring, so other jobs (QRZ logbook
  pulls, for one) wait.

ADR-0041 (accepted 2026-12-23) moves this work to a **scoring runner**: one background worker that
starts as soon as work is queued and keeps going until the queue is empty. Constitution 1.2.0
(Principle I) allows it on the Free plan, provided it holds no data the database does not, stays
within recorded Free-plan limits, and has the scheduled run as its fallback.

### Measured before this spec (ADR-0041 checks, 2026-12-23; `docs/FREE_TIER_BUDGET.md`)

- On the Free plan the runner gets up to 30 s of processor time per round, against the site's 10 ms
  per request, and reads and writes the site's database directly.
- A prototype (branch `spike/adr-0041-scoring-runner`) re-scored 21,620 contacts in 2 rounds,
  about 1.7 s, where the scheduled run takes about 2 to 3½ hours. A round made at most 33 database
  queries, under the documented 50.
- Re-scoring reads about 2 stored rows per contact re-checked and writes almost none. The account's
  **5 million rows read a day**, shared by every site in the account (War Machines and any other
  Worked All installation included), become the daily ceiling, not processor time or writes.
- Setup on a fresh fork and deploy onto an existing installation both handled the runner with no
  extra step and no data touched; on Cloudflare the scheduled run woke the runner, which completed a
  queued re-score.

### Owner decisions (2026-12-23)

- ADR-0041 accepted; constitution 1.2.0 in force.
- Re-scoring may read up to half the account's daily rows (2,500,000 of 5 million), matching
  ADR-0041's figure of about 1,000,000 re-checks a day. The owner accepts that, on a day when a
  large re-score coincides with the busiest public traffic, public pages, downloads or War Machines
  could be squeezed.
- Build it as a feature from the prototype, waking the runner as soon as work is queued (ADR-0041
  decision 3), not only from the scheduled run as the prototype does.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An organiser's change shows within a minute (Priority: P1)

An organiser disallows a contact, adjusts an entrant, approves an alias or amends an open contest's
rules. Within a minute the affected entrants' scores, places and the public boards reflect it,
without waiting for the next scheduled run and without the organiser doing anything else.

**Why this priority**: this is the everyday case and the delay organisers notice. It is the
smallest slice that delivers the runner's value.

**Independent Test**: on a test installation with an open contest and a few entrants, make one
organiser change and time how long until the entrant's score and the board change.

**Acceptance Scenarios**:

1. **Given** an open contest with uploaded entrants, **When** the organiser disallows one contact,
   **Then** that entrant's score and place on the public board change within 1 minute.
2. **Given** an organiser amends the rules of an open contest, **When** the amendment is saved,
   **Then** every entrant is re-scored and the boards show the new totals within the time SC-002
   allows for the contest's size, and the public changelog counts the entrants whose totals changed,
   as today.
3. **Given** the organiser's change is saved, **When** waking the runner fails, **Then** the change
   is still saved, the organiser sees no error, and the scheduled run re-scores it as today.

---

### User Story 2 - Large re-scores finish in minutes, not days (Priority: P1)

A new country file, a members-list change or a rules amendment touches every entrant in a busy
contest. The site works through it continuously and finishes in minutes. Changes up to the daily
capacity (SC-003) never need the organiser's local re-score.

**Why this priority**: the case that today takes days or needs the command line; together with
US1 it is the reason for ADR-0041.

**Independent Test**: on a test installation with tens of thousands of contacts, queue a re-score
touching all of them and time it to completion; compare the results with a local rebuild.

**Acceptance Scenarios**:

1. **Given** a contest with 20,000 contacts, **When** a country-file update touching all of them is
   applied, **Then** every entrant's results are updated within 1 minute.
2. **Given** a re-score larger than a day's capacity, **When** it is queued, **Then** it continues on
   following days without being restarted, and the organiser's estimate (`npm run scoring --
   requests`) says how long it will take at the runner's pace.
3. **Given** any re-score completed by the runner, **When** its results are compared with a full local
   rebuild from the same contacts, rules and reference data, **Then** they are identical.

---

### User Story 3 - Never worse than today (Priority: P2)

If the runner is missing, broken, stuck or has used its daily allowance, scoring carries on through
the scheduled run exactly as it does now. No queued work and no result is ever lost, and no one has
to step in.

**Why this priority**: a club's site must keep scoring whatever happens to the runner (constitution
1.2.0 requires the fallback). It protects US1 and US2 rather than adding value of its own.

**Independent Test**: on a test installation, make the runner fail, then stall, then use up its
daily allowance; in each case confirm queued re-scores still complete through the scheduled run.

**Acceptance Scenarios**:

1. **Given** the runner cannot be reached, **When** re-scoring is due, **Then** the scheduled run
   does it, at today's pace.
2. **Given** the runner was woken over 15 minutes ago and has done no work since, **When** the
   scheduled run fires, **Then** it re-scores itself and the runner's state is reported as stuck.
3. **Given** the runner has used its daily allowance, **When** re-scoring is due, **Then** the
   scheduled run carries on until 00:00 UTC, when the runner takes over again.
4. **Given** an installation whose configuration has no runner (one not yet redeployed, local
   development, the admin tools), **When** re-scoring is due, **Then** it works as today.

---

### User Story 4 - Other scheduled jobs are not held up (Priority: P3)

While a re-score runs, the site's other scheduled jobs (QRZ pulls, membership syncs, the country-file
check, newsletters, the organiser digest) still run on their schedules.

**Why this priority**: a welcome side effect, and a fix for a delay members see (QRZ pulls waiting
behind re-scores), but neither organisers nor entrants depend on it as they do on US1 to US3.

**Independent Test**: queue a long re-score and a due QRZ pull together; the pull runs at the next
scheduled run.

**Acceptance Scenarios**:

1. **Given** a re-score is running and a member's QRZ pull is due, **When** the next scheduled run
   fires, **Then** the pull runs then, not after the re-score.

---

### User Story 5 - Installing and updating need nothing new (Priority: P2)

A club that forks the project and runs `npm run setup`, or an existing club that runs
`npm run deploy` after updating, gets the runner with no new question, step, account or setting.
`npm run doctor` says how the runner is doing.

**Why this priority**: constitution Principle II; a club that cannot install or update without help
will not adopt it.

**Independent Test**: set up a fresh installation and upgrade an existing one; both have a working
runner, every entrant record survives, and `doctor` reports the runner.

**Acceptance Scenarios**:

1. **Given** a fresh fork, **When** the club runs `npm run setup`, **Then** the runner is in place and
   working with no extra question or step.
2. **Given** an installation deployed before this feature, **When** the club runs `npm run deploy`,
   **Then** the runner is added and every entrant, contest, setting and result is unchanged.
3. **Given** a working installation, **When** the club runs `npm run doctor`, **Then** it reports when
   the runner last worked, what is waiting, and its use of the day's allowance, and flags a stuck or
   unreachable runner with what to do.
4. **Given** a deploy is undone with the documented rollback, **When** the previous version runs,
   **Then** scoring continues through the scheduled run with nothing lost.

### Edge Cases

- **The uploader's page and the runner on one job.** A replace upload's page advances its own
  rebuild so it can show progress. The runner must not advance the same job at the same time; if the
  page is closed part-way, the runner finishes the job.
- **A wake-up while the runner is mid-round.** It is not lost: the runner carries on, or starts again
  straight after the round.
- **Many changes at once.** An organiser makes ten changes in a minute; the runner handles them in
  order, without one wake-up per change costing a round each.
- **A job that keeps failing.** It is marked failed after 3 attempts, as today, and does not stop the
  rest of the queue.
- **The daily write guard.** Once scoring has written 90,000 rows in a day it pauses until 00:00 UTC,
  whoever is doing the scoring, as today.
- **The daily read limit.** Once re-scoring has read 2,500,000 rows in a day it pauses until 00:00
  UTC; `doctor` and `npm run scoring -- requests` say it is paused and when it resumes.
- **A final contest.** Its published results are never re-scored by the runner, as today
  (constitution V).
- **A test clock.** In tests with a fixed clock, the runner scores at that clock's time, not the
  machine's.
- **A new installation's first scheduled run.** Cloudflare can take several minutes to start a new
  schedule; waking the runner from organiser changes (US1) does not depend on it.

## Requirements *(mandatory)*

### Functional Requirements

**Starting and running**

- **FR-001**: Every action that queues re-scoring (organiser amendments, adjustments and
  disallowances; alias, members-list and invited-list changes; country-file updates; entrant
  withdrawal and deletion; custom-value rebuilds; restores) MUST wake the runner as part of the
  action.
- **FR-002**: Waking the runner MUST NOT delay the action's response by more than a few
  milliseconds, and a failed wake-up MUST NOT fail the action; it is logged and the scheduled run
  covers it.
- **FR-003**: Once woken, the runner MUST keep re-scoring, in rounds about 1 s apart, until nothing
  is queued, then stop and use nothing until woken again.
- **FR-004**: Each round MUST stay within the documented Free-plan limits per invocation: at most 40
  database queries (of the 50 allowed) and about 1 s of processor time (of the 30 s allowed).
- **FR-005**: The runner MUST use at most 20,000 rounds in a UTC day (20% of the Free plan's 100,000
  requests for this kind of worker) and stop for the day when they are used.
- **FR-006**: Re-scoring by the runner MUST read at most 2,500,000 rows in a UTC day (half the
  account's 5 million; owner, 2026-12-23), and then pause until 00:00 UTC, as the write guard does.
  While paused, queued work waits for the next day; the scheduled run does not take it over, since
  its reads come from the same allowance.

**Doing the same work, safely**

- **FR-007**: The runner MUST produce exactly the results the scheduled run and a full local rebuild
  produce (constitution IV), applying every existing rule: the daily write guard, no re-scoring of
  final contests, failing a job after 3 attempts, completing re-score requests and their changelog
  counts.
- **FR-008**: A job MUST be advanced by one worker at a time, whether that is the runner, the
  scheduled run, or an uploader's page driving its own rebuild. A job a page has advanced within the
  last minute is left to that page; one the page has left is finished by the runner.
- **FR-009**: The runner MUST hold no data the database does not hold, only its own scheduling
  state (constitution 1.2.0). Losing or resetting the runner MUST lose no queued work and no result.

**Fallback**

- **FR-010**: While re-scoring is due, the scheduled run MUST wake the runner and leave re-scoring
  to it, and MUST re-score itself, as today, only when the runner cannot be reached, has been woken
  over 15 minutes ago with no round since, or has used its daily rounds. A runner paused by the
  daily read limit (FR-006) is not stuck.
- **FR-011**: An installation, environment or tool without the runner (an older configuration,
  local development, the admin tools) MUST keep re-scoring through the scheduled run and
  `npm run scoring -- step` as today.

**Other scheduled jobs**

- **FR-012**: When the runner has taken re-scoring, the scheduled run MUST run its next due job
  instead, so re-scoring no longer holds other jobs back.

**Installing, updating and checking**

- **FR-013**: `npm run setup` and `npm run deploy` MUST add the runner with no new question, step or
  setting, and with no account-specific value in committed files (constitution II). Deploy MUST keep
  every entrant record.
- **FR-014**: Undoing a deploy with the documented rollback MUST leave the site scoring through the
  scheduled run, with nothing lost.
- **FR-015**: `npm run doctor` MUST report the runner's state: when it last did a round, whether
  work is waiting, its rounds and rows read today against their limits, and a fix when it is stuck
  or unreachable.
- **FR-016**: The organiser's estimate for a large re-score (`npm run scoring -- requests`) MUST use
  the runner's pace and the day's remaining allowance when the installation has a runner.

**Records**

- **FR-017**: The runner's log lines MUST carry counts only (rounds, contacts re-checked, queries,
  outcome), never callsigns, keys or contents (constitution VII).
- **FR-018**: `docs/FREE_TIER_BUDGET.md`, the install and operations guides, and 005's SC-005 MUST be
  updated to describe the runner, its allowances and the new capacity.

### Key Entities

- **Scoring runner**: the background worker that re-scores. It keeps only its own scheduling state:
  when it was woken, when it last did a round, the clock offset tests set, and its rounds and rows
  read today.
- **Scoring job** (existing, 005): one entrant's re-score in one contest, advanced in steps. Gains a
  note of who advanced it last and when, so only one worker advances it at a time (FR-008).
- **Re-score request** (existing, 005): a change that needs entrants re-scored; the runner scans it
  into jobs and completes it, as the scheduled run does today.
- **Daily usage** (existing): rows written by scoring and uploads today; gains rows read by
  re-scoring (FR-006).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After an organiser's change that affects one entrant, that entrant's score and the
  public board show it within 1 minute, in 95% of changes (today: up to 5 minutes or more).
- **SC-002**: A change re-checking 20,000 contacts is fully applied within 1 minute; 200,000 within
  15 minutes (today: about 2 to 3½ hours, and about a day).
- **SC-003**: At least 1,000,000 contact re-checks can be applied within 24 hours, within FR-006's
  read limit; this replaces 005's SC-005 (140,000).
- **SC-004**: With the runner unreachable, stalled or out of rounds, every queued re-score still
  completes at no less than today's pace (140,000 re-checks a day), and none is lost.
- **SC-005**: Every historical scheme's fixture logs re-scored by the runner give results identical
  to a full rebuild.
- **SC-006**: A due QRZ pull or other scheduled job runs no later than the next scheduled run (5
  minutes) while a re-score is in progress.
- **SC-007**: Setting up a fresh fork and updating an existing installation each need no step beyond
  today's commands, and keep 100% of entrant, contest and result records.
- **SC-008**: On the busiest day, re-scoring uses at most 20% of the account's daily requests for
  this kind of worker and at most the FR-006 share of the account's rows read.

## Assumptions

- **Uploads are unchanged.** A merge upload is scored as it arrives, as today; only re-scoring moves
  to the runner. A replace upload's page keeps driving its own rebuild so it can show progress
  (FR-008 covers the overlap).
- **One runner per installation**, as ADR-0041 decides; each Worked All installation in an account
  has its own, and they share the account's allowances. FR-006's limit is counted per installation,
  so two installations in one account re-scoring heavily on the same day could use the whole
  account's reads; `docs/FREE_TIER_BUDGET.md` says so for clubs sharing an account.
- **The documented limits hold.** The account enforced less than documented in the checks (1,000
  queries a request, not 50); the design keeps to the documented values.
- **The prototype's sizes stand** (15,000 contacts a step, 30 queries a step, 40 a round, rounds 1 s
  apart, 20,000 a day) unless planning measures otherwise; the processor time per round on
  Cloudflare (about 0.8 s, estimated from this machine) is measured in planning.
- **Out of scope**: moving other scheduled jobs to the runner (ADR-0041 decision 9), live progress
  on organiser pages beyond what they show today, and War Machines.
