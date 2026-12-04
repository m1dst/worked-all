# Research: Season Watch

## R1. Where notices go

**Decision**: An issue in the club's own GitHub repository, kept up to date by a scheduled GitHub
Actions run (`.github/workflows/watch.yml`) with the run's own `GITHUB_TOKEN`.

**Rationale**:
- The repository already exists for CI/CD (009), and the owner watches it.
- GitHub notifies the owner of new issues and comments by its own notifications (web, mobile, and
  email if the owner has chosen it). No email service is configured or paid for.
- Scheduled runs are free for public repositories, and within the free minutes for private ones.
  A run costs about 2 minutes, so about 70 minutes a month.
- `GITHUB_TOKEN` is created per run and scoped to the repository. No new secret is needed for
  GitHub.

**Alternatives considered**:
- **Cloudflare Email Routing's `send_email` from the Worker:** needs a domain on Cloudflare and
  verified addresses, which D8 makes optional. It also adds outbound mail to the Worker.
- **A Worker endpoint showing the health:** a web admin UI, which is a §1 non-goal. It also needs
  authentication.
- **Chat webhooks (Slack, Discord):** not every club has one, and the URL would be a new secret.
- **Cloudflare notifications:** they cover the platform, not the application's actions.

## R2. The scheduler heartbeat within the Free plan

**Decision**: A one-row table `scheduler_heartbeat (id = 1, at)`, upserted at the start of each
scheduled run, only when the stored time is at least 15 minutes old:

```sql
INSERT INTO scheduler_heartbeat (id, at) VALUES (1, ?1)
ON CONFLICT (id) DO UPDATE SET at = excluded.at WHERE scheduler_heartbeat.at <= excluded.at - 900
```

A no-op upsert writes no row. That makes at most 96 rows a day, against 100,000 (0.1 %).
"Stopped" means no heartbeat for over 1 hour: 4 missed beats, or 12 missed 5-minute runs.

**Rationale**: `job_state.last_run_at` changes only when a heavy job runs. Idle runs write nothing,
and the most frequent regular job runs every 6 hours, so a 1-hour stop can't be seen from it.
Writing on every run would be 288 rows a day: still small, but throttling costs nothing.

**Alternatives considered**:
- a `settings` row: settings are club configuration, shown by `admin settings` and copied by setup;
- the Workers Observability logs: not readable from D1 or by status.

## R3. Stable action codes

**Decision**: `statusReport` returns `actions: { code, text, command }[]`. `needsAction` stays as
the texts, for compatibility with `launch-check`, the rehearsal and the JSON users. Codes are stable
for an unchanged condition, and carry no counts:

- `contest-overdue:<id>:<to>`
- `bingo-seed:<id>`
- `uploads-paused`
- `country-staged:<marker>`
- `country-none`
- `members-held`
- `aliases-waiting`
- `backup-none`
- `backup-stale`
- `jobs-stopped`
- `job-failing:<job>`

See [contracts/status-actions.md](contracts/status-actions.md).

**Rationale**: the texts carry counts ("3 alias requests", "95,000 rows written") that change from
day to day. Comparing texts would alert daily for one unchanged problem (against SC-002).

## R4. The notice's state and the alert rule

**Decision**:
- **Finding the notice.** It is the single open issue whose body starts with
  `<!-- worked-all-watch:notice -->`, created by `github-actions[bot]`. Its last-sent codes are in
  a second marker, `<!-- codes: a,b,c -->`. The site stores nothing.
- **The plan** (pure, `scripts/watch/notice.ts`). Given the open notice's codes (or none) and the
  current actions:

  | Open notice | Current actions | Plan |
  |---|---|---|
  | none | none | `none` |
  | none | some | `open`: a new issue, so an alert |
  | some | none | `close`: a "resolved" comment, then close |
  | some | a code not in the notice | `comment`: list the new actions (an alert), then edit the body |
  | some | the same codes, or a subset | `edit`: the body only, which sends no alert; or `none` if the text is unchanged |

- **Closed by hand while the problem remains:** there is no open notice, so the next check opens a
  new one.

**Rationale**: GitHub notifies subscribers about new issues and comments, but not about body
edits. So "alert only when the list changes" (FR-004) is refined to "alert when something new
appears". An action going away is good news. The notice shows it at once, and the close comment
reports the full resolution. SC-002 follows: a 7-day problem gives one issue and one alert.

**Alternatives considered**:
- one issue per action: noisy, and harder to read on a phone;
- labels to find the notice: they need a label to exist, and add an API call. The marker is enough.

## R5. The last backup, seen from a scheduled run

**Decision**: `admin backup --env remote` adds an audit entry `backup.taken` (target: the database
name; detail: `{ encrypted }`; no file path) once the backup is written. Status takes the newer of
the local manifests (as now) and the newest `backup.taken` entry.

**Rationale**: the scheduled run has no `data/private/backups/` folder, so status would always say
"no backup yet". The audit log is append-only, and one row a month is negligible.

**As built**: every backup records it, local ones too (in the local database), so the command's own
tests and the season rehearsal can see it. A local entry never reaches the live database.

## R6. The workflow and its rules

**Decision**: `watch.yml`:
- **triggers:** `schedule` (`0 6 * * *` and `0 7 * * 1`) and `workflow_dispatch`, with a `mode`
  input (`check`, `summary` or `print`). Never `pull_request`.
- **permissions:** `contents: read` at the top. The `watch` job adds exactly `issues: write` and
  `actions: write`.
- **preflight:** like deploy. It runs only on the repository's default branch, and needs
  `CLOUDFLARE_API_TOKEN` and `WA_INSTALLATION_ID`. `vars.WA_WATCH != 'off'` must hold, or it ends
  with a notice that the watch is off.
- **steps:** the kit token guard, checkout and install before `npm ci` (the existing
  `kitStepProblems`), then `npm run watch -- --ci [--summary]`. The secrets reach it through
  `env`.

`workflow-rules.ts` gains `watch` in `Workflows`. The rule that forbids write permissions now
allows these two, at job level, in `watch.yml` only. `check-workflows` reads all three files.

## R7. Keeping the schedule alive

GitHub disables scheduled workflows in a **public** repository after 60 days without repository
activity, and a quiet season can easily last that long.

**Decision**: each watch run calls `PUT /repos/{owner}/{repo}/actions/workflows/watch.yml/enable`
with `actions: write`. Re-enabling an enabled workflow is harmless, and it resets the inactivity
timer. If the call fails, the run warns and carries on.

**Rationale**: this is the established keepalive used by maintained actions, and it needs no
commits.

**Unverified here**: there is no real repository (013 FR-010), so the timer reset can only be
confirmed on the club's repository. LAUNCH.md asks the owner to check, after the first run, that
the workflow shows as active. If GitHub changes the behaviour, the fallback is the organiser's
monthly backup reminder, already in OPERATIONS.md.

## R8. Reading the live database read-only, and the token

**Decision**: `watch --ci`:
- derives the installation's configuration exactly as `deploy --ci` does (from
  `WA_INSTALLATION_ID` and `CLOUDFLARE_ACCOUNT_ID`);
- opens D1 through the existing `OpsContext.openDb` (radio-kit's `openD1`, with remote bindings);
- wraps the database in `readOnlyDb` (008/013), so any write throws before it is sent.

It uses the existing `CLOUDFLARE_API_TOKEN`.

**Rationale**: it is the path `launch-check` already uses and tests. Remote bindings need the
permissions deploy already has, so a narrower token wouldn't work with them.

**Alternative**: D1's REST query endpoint with a read-only token. It would be a second way into
the database, with its own result parsing. Rejected for now, and noted in the ADR. The spec's
"read-only in effect" (FR-011) is met by the guard.

## R9. What counts as a failure

**Decision**: a job's run fails when it throws (`error`), or ends `failed` (a members or invited
sync), or `refused` (a country-file check or stage). Every other outcome resets the count,
including `not-configured`, `held` (status reports it separately), `paused`, `idle` and
`not-modified`.

The count is set in the same `job_state` statement as the outcome:
`failures = CASE WHEN ?failed THEN failures + 1 ELSE 0 END`. The action appears at 3 or more.

## R10. The weekly summary's counts

**Decision**: `scripts/admin/summary.ts` reads, in one batch, for contests that are open, or whose
uploads closed within the last 28 days:

- **entrants:** `entries` with status `active`;
- **uploads this week:** the contest's `import_finishes` rows in the past 7 days (005 records one
  per upload and contest it fed; as built, instead of parsing `imports.affected_games_json`);
- **contacts:** accepted contacts, from those imports' `records_accepted`;
- **total contacts:** the `contacts` of entrants with an active entry, between the contest's start
  and end;
- **time to close:** the days to `uploads_close_at`.

The health line takes the country file (version and age) and the last backup from status. It takes
the busiest day from `MAX(rows_written)` in `usage_daily` over the past 7 days, against 100,000,
flagged at 80 % or more.

It is read only, runtime-neutral, and run as `admin summary [--json]` too.

## R11. The test clock and print-only

`watch` uses `cliNow` (013), so `WA_TEST_NOW` works locally and is refused with `--ci` or
`--env remote`. `--print` builds the same plan and Markdown, prints them, and constructs no
tracker. `--local` reads the local development database, as for the rehearsal.

## R12. Why the watch lives in Worked All, not radio-kit

**Decision**: The watch's code (`scripts/watch/`) stays in Worked All.

**Rationale**: constitution VI puts shared behaviour in radio-kit. The watch's substance is Worked
All's own status: its action codes, jobs, contests and summary counts. Only the `IssueTracker`
(a thin GitHub issues client) is product-neutral. Moving it to the kit now would mean a kit release
for one consumer. It moves to radio-kit, through a kit release, when War Machines wants a watch
too. ADR-0021 records this.

## R13. A scan hit must not silence the watch

**Decision**: When `assertNoPersonalData` refuses a notice's text, the watch replaces it with a
minimal notice. Its single code is `watch-withheld`, and its text reads: "The watch withheld text
that looked like personal data. Run `npm run watch -- --print` on your computer to see it." This
text is fixed and passes the scan. The notice is planned and sent as usual (open, or comment if
the code is new), and the run then exits 3. The same applies to the summary: a fixed "withheld"
comment.

**Rationale**: a callsign-like contest title, or an unscrubbed reason, would otherwise stop every
notice for the rest of the season. That is the silent failure this feature exists to prevent.
