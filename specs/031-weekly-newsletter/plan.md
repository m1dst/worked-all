# Implementation Plan: Weekly club newsletter

**Branch**: `031-weekly-newsletter` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/031-weekly-newsletter/spec.md`

## Summary

Once a week the site sends one HTML email, with a plain-text version, to one address an organiser
sets: the club's mailing list. It holds a round-up of the week built only from what the site
already records (030's weekly activity, the Monday rank snapshots, recent activity, entries, scores,
Nearly there, results and Year on the Air).

The five-minute scheduled job gains a `newsletter` job. On Sunday at 20:00 UTC it gathers the week's
figures, one or two sections per run, and renders the issue into a new `newsletter_issues` row.
Organisers preview it on the Organiser page, add an optional note, hold it or send it straight away.
On Monday at 07:00 UTC the job gathers again (so all of Sunday counts) and sends it, unless it is
held. A guarded update makes each week's issue send at most once.

Sending uses the organiser-email binding (024), widened to carry HTML. The email's building blocks
(escaping, the 600 px table shell, stat tiles, cards, progress bars, bulletproof buttons) go into
radio-kit as `@sdarc/radio-kit/email`; the newsletter's own layout and words stay in the Worker.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: no new packages. radio-kit gains an `email` entry point (a release, v0.8.0,
tagged with the owner's OK). The Cloudflare `send_email` binding (024) is reused.

**Storage**: D1 migration `0021_newsletter.sql`:

- a new table `newsletter_issues`, one row per ISO week;
- a nullable `activity.key` column (for Catch of the week);
- `job_state` and `organiser_notices` rebuilt to widen their CHECK lists (`newsletter`,
  `newsletter.failed`).

Four setting keys in `settings` (`newsletter.to`, `.quiet`, `.origin`, `.note`). See
[data-model.md](data-model.md).

**Testing**:

- Vitest for radio-kit's email blocks (escaping, no SVG, the shell's structure).
- Vitest in the Workers pool: settings and audit; the job's timetable, steps, retries and guard; each
  section against the site's own figures; the rendered HTML's rules; quiet weeks; the read budget;
  no entrant addresses stored. The `EMAIL` binding is a recording test double.
- Web tests for the Organiser section and the newsletter page.
- Playwright: the newsletter page at 320 px and desktop with axe; the preview frame; a held issue not
  sent at the Monday time (test clock).
- By hand before release: the mail clients in quickstart.md § 3 and Groups.io in § 4.

**Target Platform**: a Cloudflare Worker with D1, static assets and the optional `send_email`
binding, on the Free plan, plus the React SPA.

**Project Type**: a web application (Worker API, scheduled job and React SPA) in the existing
monorepo, plus radio-kit.

**Performance Goals**:

- Gathering: each job run gathers one or two sections, within the 10 ms CPU limit (Nearly there,
  which loads the country table, runs alone).
- Reads per issue for a club of 300 members: under 10,000 rows (SC-003). The largest parts are On
  the move (current standings: one cached view per scheme; the snapshot: one row per entrant per
  scheme) and Catch of the week (at most 10 candidates × entrants point lookups, research R7).
- Writes per week: the issue row a few times (prepare steps, render, send), audit rows, nothing per
  member.

**Constraints**:

- 10 ms CPU per run, the D1 Free daily limits, and Cloudflare's Free-plan rule that email goes only
  to verified addresses.
- Only callsigns, counts and labels the public site already shows (FR-007); no entrant email address
  stored (FR-002).
- The email: table layout, inline styles, no SVG, PNG or JPEG pictures from the site, under 100 KB
  (FR-005, research R8).
- The Organiser pages: WCAG 2.1 AA, no inline styles (CSP); the preview is its own document with its
  own policy (research R10).
- The main bundle stays ≤ 150 KB gzipped: the newsletter page is lazy-loaded.

**Scale/Scope**: 20 members on the live site; designed for 300.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | Cloudflare Email Service's Free plan (verified addresses only, free). The five-minute job already runs; the newsletter adds a few runs a week. Under 10,000 rows read per issue (SC-003). | Pass |
| II. Portable deployments | The list address, quiet choice and note are settings each club sets; email stays optional (no binding: the page says so). Nothing names SDARC or Groups.io in code; the Groups.io steps are in the docs. | Pass |
| III. Contests are data | Sections read any scheme's rules and tables generically. No contest id in code. | Pass |
| IV. Deterministic scoring | Read-only over scores; nothing about scoring changes. | Pass |
| V. Published results frozen | Results are read from published revisions only. | Pass |
| VI. Shared foundations | Generic email-HTML blocks go into radio-kit (`email` entry point, a versioned release); the newsletter's content stays here. | Pass |
| VII. Security and privacy | One configured address; no member addresses (SC-004). The address is never in an audit row or log. Organiser routes are organisers only, same-origin and rate-limited. The preview is sandboxed. Content is only what the public pages show. | Pass |
| VIII. Test-first | Failing tests first for each section, the job, the guard and the rendering rules. | Pass |
| IX. Accessible, on-brand | The pages meet AA with axe in e2e. The email uses the club's colours and logo, text figures and alt text, and reads with pictures off. | Pass |
| Engineering constraints | One migration (0021) with a rollback note; additive `/api/v1/organiser/` routes; audited writes; ADR-0034; a radio-kit release with the owner's OK. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Steps that need the owner at the time:

- tagging radio-kit v0.8.0 (each tag needs the owner's OK; radio-kit has no CI, so test locally);
- merging (deploys, and applies migration 0021);
- verifying the club's list address with Cloudflare, and the Groups.io settings (quickstart § 4);
- setting the live list address (a live write).

## Project Structure

### Documentation (this feature)

```text
specs/031-weekly-newsletter/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R12
├── data-model.md        # Phase 1: settings, newsletter_issues, facts, migration
├── quickstart.md        # Phase 1: how to check it, mail clients, Groups.io, switch-on
├── contracts/
│   ├── http.md          # organiser newsletter routes
│   ├── email.md         # the issue's envelope, sections, rules
│   ├── ui.md            # the Organiser section and the newsletter page
│   └── cli.md           # newsletter show / preview
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
../radio-kit/src/email/                    # escape, shell, header, statTiles, card, progressBar, button (+ tests)

migrations/0021_newsletter.sql

packages/refdata/src/types.ts              # JobName gains 'newsletter'

apps/worker/src/env.ts                     # OrganiserMailer.send gains html
apps/worker/src/organisers/email.ts        # send with html; reuse status classification
apps/worker/src/newsletter/settings.ts     # keys, parse, set/remove statements with audit
apps/worker/src/newsletter/week.ts         # issue week, Sunday 20:00 / Monday 07:00 times
apps/worker/src/newsletter/gather.ts       # one function per section → IssueFacts parts
apps/worker/src/newsletter/render.ts       # IssueFacts + note → subject, HTML, text
apps/worker/src/newsletter/job.ts          # the scheduled job: prepare steps, re-gather, send, retry
apps/worker/src/newsletter/send.ts         # the guarded send, notices, audit
apps/worker/src/http/routes/organiser-newsletter.ts
apps/worker/src/refdata/jobs.ts, registry.ts   # schedule entry and handler
apps/worker/src/refdata/audit.ts           # new audit actions
apps/worker/src/public/activity.ts         # write activity.key
apps/worker/src/organisers/attention.ts    # a digest item while an issue has failed
apps/worker/src/refdata/prune.ts           # issues older than 12 weeks
apps/worker/test/newsletter/*.test.ts

scripts/admin/newsletter.ts (+ help.ts, dispatch)   # show, preview
scripts/admin/newsletter.test.ts

apps/web/src/organiser/NewsletterSection.tsx  # on the Organiser page
apps/web/src/organiser/Newsletter.tsx         # /organiser/newsletter (lazy)
apps/web/src/App.tsx, apps/web/src/pages/Organiser.tsx
apps/web/src/organiser/newsletter.test.tsx

tests/e2e/newsletter.spec.ts
docs/decisions/0034-weekly-newsletter.md
docs/OPERATIONS.md (setup guide, Groups.io), docs/TRACEABILITY.md, docs/FREE_TIER_BUDGET.md
```

**Structure Decision**: the existing layout. The newsletter is Worker code in its own folder
(`apps/worker/src/newsletter/`), split so gathering (reads), rendering (pure) and sending (binding
and guard) are tested on their own. Rendering is a pure function of the facts and the note, so the
preview, the CLI and the job produce the same email.

**Numbering**: 034 (bonus detail) takes migration 0020 and ADR-0033, so this feature uses 0021 and
ADR-0034. Renumber when rebasing if the order changes.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| A stored issue row with a state machine | Preview before sending, hold, Send now, and at most one send a week (FR-009, FR-010) | Rendering at send time leaves nothing to preview or hold, and no guard against two sends |
| Gathering twice (Sunday and Monday) | Sunday's preview, and Monday's issue covering all of Sunday | Once on Sunday loses Sunday evening's uploads from every issue; once on Monday gives no preview |
| `activity.key` | Catch of the week needs the credit's key to count holders cheaply | Scanning `credits` is 80,000 rows; a new index doubles a large table's storage and slows every upload |
| radio-kit `email` entry point | Constitution VI: generic platform code lives in radio-kit | Keeping it here makes a copy War Machines would have to duplicate |
