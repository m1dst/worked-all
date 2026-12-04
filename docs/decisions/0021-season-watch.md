# ADR-0021: the season watch: GitHub issues, alerts on new problems, read only

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 015 FR-003–FR-011 · **Research:** 015 R1, R4, R7, R8, R12, R13

## Context
WAE 2027 runs for eleven months. `admin status` (008) lists what needs the organiser, but only
when someone runs it, and it couldn't see the scheduled jobs stopping or failing on every run. The
organiser needs to be told, at no cost (constitution I), without an email service, without a web
admin UI (WORKED_ALL_SPEC §1), and without any personal data leaving the site (constitution VII).

## Decision
- **The site records its health** (migration 0008): a one-row scheduler heartbeat, written at
  most every 15 minutes (≤ 96 rows a day), and each job's run of consecutive failures, set in the
  same statement as its outcome. `admin status` reports `jobs-stopped` (no heartbeat for over an
  hour) and `job-failing:<job>` (3 or more in a row).
- **Every status action has a stable code** with no counts in it, so an unchanged problem can be
  told from a new one.
- **Notices are GitHub issues** in the club's own repository, kept by a free scheduled workflow
  (`watch.yml`) with the run's own `GITHUB_TOKEN`. One notice at a time:
  - a new code opens the notice, or adds a comment: GitHub notifies;
  - a code that goes away only edits the body: GitHub doesn't notify for edits;
  - no codes left: a "Resolved" comment, and the notice closes.

  Its state is a hidden marker in the issue; the site stores nothing about notices. A weekly
  summary of counts goes to one issue per year.
- **Read only.** The watch opens the database through 013's read-only Wrangler runner and the
  read-only database guard: any write is refused before it is sent. Its job is the only one in any
  workflow allowed to write, and only `issues: write` and `actions: write`.
- **The deploy token is reused.** Reading D1 the way the existing tools do (remote bindings) needs
  the deploy token's permissions, so a narrower read-only Cloudflare token would not work with them.
- **A scan hit never silences the watch.** Every text is scanned for callsigns and emails. If one
  fails, a fixed "withheld" notice is sent instead, and the run exits 3.
- **Keepalive.** GitHub disables scheduled workflows in a public repository after 60 days
  without activity. Each run re-enables its own workflow (`actions: write`). That this resets the
  timer can only be confirmed on the real repository; LAUNCH.md step 12 asks the owner to check.
- **It stays in Worked All.** The watch reads Worked All's own status, so it is product tooling.
  The thin `IssueTracker` is product-neutral and moves to radio-kit, through a kit release, when
  War Machines wants a watch too (constitution VI).

## Alternatives rejected
- **Email from the Worker** (Cloudflare Email Routing): needs the domain on Cloudflare, which D8
  makes optional, and adds outbound mail to the Worker.
- **A health page on the site:** a web admin UI (a §1 non-goal), needing its own authentication.
- **Chat webhooks:** not every club has one, and the URL would be another secret.
- **One issue per problem:** noisy, and harder to read on a phone.
- **D1's REST query endpoint with a read-only token:** a second way into the database, with its
  own result handling. It could narrow the token later; for now the guard makes the watch read-only
  in effect.

## Consequences
- The organiser reads notices instead of running a weekly check. `admin status` stays for doing it
  by hand.
- A new status condition needs a code (contracts/status-actions.md), and the watch's tests check
  every code renders, passes the scan, and names its command.
- `WA_WATCH=off` switches it off with no source edits; `npm run launch-check` reports it.
