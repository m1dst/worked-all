# Feature Specification: Season Watch

**Feature Branch**: `015-season-watch`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Feature 015: season operations after launch (chosen 2026-12-03 from the candidates left after 014; the owner said "continue with 015"). During WAE 2027 (1 Jan – 30 Nov 2027, uploads close 5 Dec) the organiser should not have to remember to run `admin status` to find out that something needs them. Deliver: the site keeps its own health record (did the scheduled jobs run, did any keep failing, are uploads paused, is a country-file update waiting or refused); a daily check that tells the organiser, somewhere they are already notified at no cost, when something needs action, and says when it is resolved; and a weekly season summary of counts. Free plan only, no email service, no personal data in anything sent, no web admin UI (WORKED_ALL_SPEC §1 non-goal)."

## Context

The site runs itself for eleven months. Scheduled jobs:
- check the country file every 6 hours;
- sync the members lists daily;
- prune, and snapshot ranks, weekly;
- score uploads in the background;
- close contests at their end times.

Feature 008's `admin status` lists what needs the organiser, with lines starting "Action:". But
it has two weaknesses:

- **It only helps when someone runs it.** OPERATIONS.md asks for a weekly check, by hand. A
  country-file update waiting for confirmation, or uploads paused because the day's write
  allowance ran out, can sit unnoticed for days.
- **It can't see a silent failure.** If the scheduled jobs stop running, or a job fails on every
  run (for example the members list address changed), `admin status` shows nothing. It doesn't
  read the jobs' last outcomes, and nothing records when the scheduler last ran.

This feature gives the organiser a **season watch**:
1. the site records its own health;
2. a daily check raises a notice when something needs action, and clears it when it's resolved;
3. a weekly summary shows how the season is going.

All of it is free to run, and none of it carries personal data.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Told when something needs me (Priority: P1)

As the organiser, I am told within a day when the site needs me. I don't have to remember to run
a command. Examples: a country-file update is waiting, a members sync is held, uploads are paused,
a contest missed a scheduled step, the backup is old, a job keeps failing, or the scheduled jobs
have stopped. The notice names each problem and the command that deals with it. When the problem
is resolved, the notice says so and closes.

**Why this priority**: during an eleven-month season, the main risk is not a crash, which entrants
would report. It is a quiet problem nobody notices, like a stale country file or paused uploads.
This story removes the need to remember.

**Independent Test**: against the simulated account, make a country-file update wait and run the
daily check. A notice must open naming it and the command. Confirm the update and run the check
again. The notice must say it's resolved and close. A third run with nothing wrong must raise
nothing.

**Acceptance Scenarios**:

1. **Given** nothing needs action, **When** the daily check runs, **Then** no notice is raised and
   none stays open.
2. **Given** a country-file update is waiting, **When** the daily check runs, **Then** one notice is
   open listing it with the command that deals with it.
3. **Given** a notice is open and the same problem is still there the next day, **When** the check
   runs again, **Then** the same notice stays open. No duplicate is raised and no new alert is sent
   for an unchanged problem.
4. **Given** a notice is open, **When** a new problem appears, **Then** the notice is updated to
   list it, and the organiser is alerted to the new problem. **When** one of several problems is
   resolved, **Then** the notice is updated without an alert.
5. **Given** a notice is open, **When** every problem it lists is resolved, **Then** the check
   records that, and closes the notice.
6. **Given** the daily check itself can't reach the site, **When** it runs, **Then** it raises a
   notice saying the site couldn't be checked, rather than staying silent.

---

### User Story 2 - Silent failures become visible (Priority: P1)

As the organiser, I see when the scheduled jobs have stopped running, or when a job has failed on
several runs in a row. The site records when the scheduler last ran and each job's recent
outcomes, and `admin status` (and so the daily check) reports both as actions needing attention.

**Why this priority**: without it, story 1 can't see the failures that matter most. Stopped jobs
mean no scoring, no contest closing and a stale country file, with nothing in `admin status` to
say so.

**Independent Test**: with the test clock, let the scheduler not run for longer than the allowed
gap. Status must report "scheduled jobs have not run since …". Separately, make the members sync
fail three runs in a row. Status must name the job, how many runs failed and the scrubbed last
reason.

**Acceptance Scenarios**:

1. **Given** the scheduler ran within the allowed gap, **When** status is read, **Then** nothing is
   reported about it.
2. **Given** the scheduler hasn't run for longer than the allowed gap, **When** status is read,
   **Then** an action reports when it last ran.
3. **Given** a job has failed on three or more consecutive runs, **When** status is read, **Then**
   an action names the job, the count and the last reason (with no personal data).
4. **Given** a failing job then succeeds, **When** status is read, **Then** the action is gone.
5. **Given** a job failed once and then succeeded, **When** status is read, **Then** nothing is
   reported. A single transient failure is not an action.

---

### User Story 3 - A weekly season summary (Priority: P2)

As the organiser (and the committee), each week I see a short summary of the season: for each open
or recently closed contest, the entrants with an entry, the uploads and contacts that week and in
total, and the weeks to close. It also gives the site's health in one line: the country-file
version and age, the days since the last backup, and the busiest day's share of the write
allowance. Counts only, no callsigns.

**Why this priority**: useful for the committee and for spotting trends, such as the write
allowance getting close. Nothing breaks without it, so it comes after the alerts.

**Independent Test**: seed a contest with entries and uploads across two weeks with the test clock,
then run the weekly summary. The counts must match the seeded data. The text must contain no
callsign or email (checked by the same scan as 014's records).

**Acceptance Scenarios**:

1. **Given** an open contest with uploads this week, **When** the weekly summary runs, **Then** it
   shows that contest's entrants, uploads and contacts this week and in total, and the weeks to
   close.
2. **Given** no contest is open or closed in the last four weeks, **When** the weekly summary runs,
   **Then** it says there is no active contest and gives only the health line.
3. **Given** the busiest day used 80 % or more of the write allowance, **When** the summary runs,
   **Then** it flags that.
4. **Given** any summary, **When** it's checked for personal data, **Then** none is found.

---

### User Story 4 - The organiser can see it all on demand (Priority: P3)

As the organiser, I can run the same daily check and weekly summary by hand at any time. I can see
the result without sending a notice, and I can switch the watch off for an installation that
doesn't want it, without code changes.

**Why this priority**: it covers testing, troubleshooting and other clubs' installations. The
automatic watch works without it.

**Independent Test**: run the check by hand in "print only" mode against the simulated account.
It must print the same actions the scheduled run would send, and send nothing. Switch the watch
off in the configuration. The scheduled run must then do nothing.

**Acceptance Scenarios**:

1. **Given** print-only mode, **When** the check runs, **Then** it prints its result and raises,
   updates and closes nothing.
2. **Given** the watch is switched off, **When** the schedule fires, **Then** nothing is checked or
   sent, and the run says it's switched off.

### Edge Cases

- **The first day after setup:** no backup and no country file yet. The notice lists both, as
  `admin status` already does. It is not a failure of the watch.
- **Out of season:** with no contest open, the check still runs. Backups, the country file and the
  jobs still matter.
- **The check's own credentials stop working:** the run fails visibly in the place it runs, and
  raises a "couldn't check the site" notice if it can. It doesn't pass silently.
- **Text from outside in a job's failure reason:** it is already scrubbed of addresses and
  callsigns (003's `scrub`), and is scrubbed again before it is sent.
- **A notice closed by hand while the problem remains:** the next check opens a new notice.
- **A burst of identical failures across days:** one open notice. No new alert while its list of
  problems is unchanged.
- **The test clock:** `WA_TEST_NOW` drives the allowed-gap and consecutive-failure checks in tests,
  and is refused against a real installation (as in 013).
- **The write allowance:** the health record adds at most a few rows a day to the database, well
  inside the Free plan's daily writes. It is a single row plus a counter per job, so nothing grows
  and nothing needs pruning.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each scheduled run MUST record when it ran, and each job's outcome. Enough history
  MUST be kept to count consecutive failures per job (at least the last 5 outcomes, or a running
  count).
- **FR-002**: `admin status` MUST report as actions:
  - **stopped jobs:** the scheduler hasn't run for more than 1 hour (the schedule is every
    5 minutes);
  - **failing jobs:** a job has failed on 3 or more consecutive runs, naming the job, the count and
    the scrubbed last reason.

  Both MUST clear once the condition ends.
- **FR-003**: A daily check MUST run automatically, at no cost, outside the Worker. It reads the
  installation's status (`admin status`, including FR-002), and raises one notice for the
  organiser when there is any action. The notice goes somewhere the organiser is already notified
  without any email service.
- **FR-004**: The notice MUST list every current action with its command. It MUST be updated, not
  duplicated, while open. It MUST alert the organiser only when a new action appears. A resolved
  action updates the notice without an alert. It MUST record that the actions were resolved, and
  close, once status has no actions.
- **FR-004a**: If the personal-data check (FR-007) refuses a notice's text, the watch MUST still
  tell the organiser. It sends a minimal notice saying text was withheld and how to see it locally,
  so a check that would leak doesn't silence the watch.
- **FR-005**: If the daily check can't read the status, it MUST raise or update a notice saying so,
  and the run MUST fail visibly.
- **FR-006**: A weekly summary MUST run automatically and report:
  - per contest that is open, or whose uploads closed within the last 4 weeks: entrants with an entry, uploads and contacts
    in the past 7 days and in total, and the time to close;
  - one health line: the country-file version and age, the days since the last backup, and the
    busiest day's write-allowance share in the past 7 days, flagged at ≥ 80 %.
- **FR-007**: Nothing the watch sends MUST contain personal data: no callsigns, names, emails,
  access keys or log contents. Counts, contest ids and titles, versions and scrubbed job reasons
  only. A test MUST scan generated notices and summaries for callsigns and emails.
- **FR-008**: The check and the summary MUST be runnable by hand in a print-only mode that sends
  nothing.
- **FR-009**: The watch MUST be switchable off per installation through configuration (no source
  edits). Setup (009) MUST state whether it is on, and the launch check (013) MUST report it.
- **FR-010**: The watch MUST stay within the Free plan and within existing budgets:
  - no new paid service;
  - no change to the scheduler's frequency;
  - at most a handful of extra database rows a day, in storage that doesn't grow.
- **FR-011**: The watch's secrets (the credentials the daily check uses to read status) MUST come
  from the existing secret store, never be committed or logged, and MUST be read-only in effect.
  The daily check changes nothing on the site.
- **FR-012**: Nothing outward in this feature: no real account, push, repository change or deploy
  without the owner's approval (013 FR-010 still applies). The scheduled automation MUST be
  verifiable against the simulated account and with a stand-in for the notice destination.
- **FR-013**: OPERATIONS.md, LAUNCH.md and the setup guide MUST describe the watch: what raises a
  notice, how to act on and close one, how to switch the watch off, and the weekly summary. The
  hand-run weekly status check in OPERATIONS.md becomes "read the notice". The command stays
  available.

### Key Entities

- **Scheduler heartbeat**: when the scheduled run last started and finished. One per installation.
- **Job outcome history**: per job, its recent outcomes (ok or failed, with the scrubbed reason) and
  the current run of consecutive failures.
- **Watch notice**: the single open notice for the installation. It holds the list of actions it
  was last updated with (to tell a change from a repeat), when it opened, and when it was resolved.
- **Weekly summary**: counts per active contest and the health line, for one week. It is produced
  and sent, not stored on the site.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every condition `admin status` treats as an action, plus stopped and failing jobs,
  reaches the organiser as a notice within 24 hours. Verified per condition against the simulated
  account.
- **SC-002**: A problem that lasts 7 days produces one notice and one alert, not seven.
- **SC-003**: Scheduled jobs that stop are reported within 1 hour by status, and within 24 hours
  by notice.
- **SC-004**: A notice is closed by the first daily check after its last action is resolved.
- **SC-005**: Weekly summaries match the seeded counts exactly, and a scan finds no personal data
  in any notice or summary.
- **SC-006**: The watch adds no cost. The Free-plan write budget used by the health record is
  under 1 % of the daily allowance. No new paid service.
- **SC-007**: The weekly hand check in OPERATIONS.md is no longer needed. An organiser who reads
  only the notices misses no action during a simulated season (013's rehearsal, extended).

## Assumptions

- **Where notices go:** the club's repository on its code host (GitHub, already used for CI/CD in
  009). There, a scheduled automation is free, and an issue notifies the owner through the
  host's own notifications. No email service is configured or paid for. The owner creates the
  repository in 013's launch steps, and nothing in this feature creates it.
- **"Daily" and "weekly":** about 06:00 UTC daily, and Monday 07:00 UTC weekly, after the Monday
  rank snapshot. Timing on a free scheduler may drift by minutes, which is acceptable.
- **The allowed gap:** 1 hour, for a schedule of every 5 minutes, and consecutive failures: 3.
  Both are constants, documented and tested.
- **Credentials:** the daily check reads status with the same scoped Cloudflare token deploys
  already use (009), held in the repository's secrets. A narrower token can't open the database
  the way the existing tools do (plan research R8). So the check is read-only in effect through a
  guard that refuses any write before it is sent. ADR-0021 records the rejected narrower token.
- **Other clubs:** the watch works the same for any installation set up with `npm run setup`. The
  club's repository and secrets are its own.
- **Out of scope:**
  - a web dashboard (a §1 non-goal);
  - email or chat delivery;
  - paging or escalation;
  - entrant-facing status pages;
  - monitoring Cloudflare's own platform status.
