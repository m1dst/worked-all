# Implementation Plan: Organiser Activity Dashboard

**Branch**: `030-organiser-dashboard` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/030-organiser-dashboard/spec.md`

## Summary

Organisers get an Activity section in the Organiser area. It shows:

- how the season is going (headline figures and a weekly chart);
- which schemes are busiest;
- who is active, who has gone quiet, who entered but never uploaded, and who is on the members list
  but not registered (with a CSV download);
- how much of today's Free plan allowance is used;
- who is nearly there in a scheme.

The design in brief:

- **Summaries kept as uploads finish:** during an upload, a staging row counts each scheme's
  accepted contacts. When the upload completes, one batch folds it into `activity_weeks` (one row
  per scheme per week, plus an all-schemes row) and `member_activity` (one row per member). No
  dashboard request reads `contacts` or scans `imports` (R1–R4).
- **Statuses** come from `entries`, `member_activity`, the members list and the "gone quiet"
  setting (default 30 days, audited) (R5, R6).
- **Free plan** figures come from `usage_daily`, the ledger `uploadsOpen` already uses (R9).
- **Nearly there** covers members within 2 of a complete-the-set bonus or a full bingo card. It
  uses stored scores, and the credits of those few members, with no re-scoring (R10).
- **Pages:** four organiser GETs, each one D1 batch behind the organiser guard. The CSV is an
  audited POST, and the setting change a guarded POST (R11).
- **Charts:** a lazy organiser chunk with SVG charts, each with a table version (R12).
- **History:** past weeks are rebuilt once by `npm run admin -- activity backfill` in local Node
  (R13).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: radio-kit v0.7.0, already pinned (`http`, `auth`, `imports`). There are no
new packages and no radio-kit release.

**Storage**: D1 migration `0018_activity.sql`, with three tables (`activity_weeks`,
`member_activity` and `import_scheme_counts`) and one settings key. See
[data-model.md](data-model.md).

**Testing**:

- **Vitest `worker`:**
  - the fold: merge, replace, hand entry, a re-run import, an unfinished upload, a repeated batch,
    and an upload touching three schemes;
  - `improved`;
  - each endpoint's figures against direct SQL;
  - statement and row counts;
  - 404 for non-organisers;
  - CSV quoting and the formula guard;
  - audit rows.
- **Vitest `admin-node`:** backfill (dry run, write, the guard stopping it at exit 4, idempotence)
  and `settings quiet-days`.
- **Vitest `web`:** the pages, filters, sorting, the chart table versions, Download and the quiet-days
  form.
- **Playwright e2e:** desktop and a 360 px phone, with axe and reflow, plus a rehearsal step that
  checks figures against SQL (SC-002).

**Target Platform**: a Cloudflare Worker with D1 and static assets (Free plan), and the React web
app.

**Project Type**: a web application (Worker API and React SPA) in the existing monorepo.

**Performance Goals**: each page loads in under 1 s, using less than 8 ms of CPU and reading fewer
than 5,000 rows for 300 members (SC-003, measured in tests).

**Constraints**:

- 10 ms CPU and 50 queries per request; each page is one batch;
- the main web chunk stays ≤ 150 KB (146.0 KB today), and everything new goes in the organiser
  chunk;
- uploads gain at most one small statement per scheme per batch, and one fold batch per finished
  upload, all counted in the daily write ledger;
- no new personal data, and members are shown by callsign only.

**Scale/Scope**: tens to 300 members, up to 10 open schemes and a 52-week season; `imports` grows
by one row per upload.

## Constitution Check

*GATE: must pass before Phase 0 research, and is re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | Summary rows are kept on write, so pages read hundreds of rows, not contacts. One request per page view, with a few organiser views a day. The write cost is small and ledgered. The backfill runs in local Node under the write guard (R1–R4, R13, R14). | Pass |
| II. Portable deployments | Nothing club-specific: the members list is the installation's own `members` list. No configuration change. | Pass |
| III. Contests are data | Figures are generic over schemes. Nearly there reads the compiled rules' `completeSet` and bingo cards, with no scheme-specific code. | Pass |
| IV. Server-authoritative, deterministic | No scoring in any dashboard request. Nearly there reads stored scores and credits (FR-011). | Pass |
| V. Published results frozen | Read-only for results. | Pass |
| VI. Shared foundations | Nothing generic enough for radio-kit: the summaries are about Worked All's schemes. The CSV quoting reuses an existing helper if radio-kit has one, otherwise it is a small local function. | Pass |
| VII. Security and privacy | Organisers only (404 otherwise). No new personal data, callsigns only (FR-002). The download is audited (FR-003), with the formula-injection guard on CSV cells. The setting change has a reason and is audited. POSTs are same-origin and rate-limited. | Pass |
| VIII. Test-first, proven | Failing Worker tests for the fold and each figure before code, and figures checked against SQL in the rehearsal (SC-002). | Pass |
| IX. Accessible, on-brand | Words beside every figure and change, never colour alone. Table versions of charts, sortable headers with `aria-sort`, 320 px reflow and axe, using existing tokens. | Pass |
| Engineering constraints | One forward-only migration with a rollback note, additive endpoints, and ADR-0031 recording the design. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Two points for the owner:

- the draft's "next award level" has no data behind it in today's engine (awards are places), so
  Nearly there covers complete-set bonuses and bingo full cards (R10);
- running the backfill on the live site is a live write and needs approval.

## Project Structure

### Documentation (this feature)

```text
specs/030-organiser-dashboard/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R14
├── data-model.md        # Phase 1: migration 0018, the fold, read shapes, audit actions
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # organiser activity endpoints, CSV
│   ├── cli.md           # activity backfill, settings quiet-days
│   └── ui.md            # routes, overview, members, scheme page
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
migrations/0018_activity.sql

apps/worker/src/activity/
├── fold.ts              # staging upsert; the completion fold; improved (R3, R10a)
├── overview.ts          # GET /organiser/activity
├── members.ts           # GET members; CSV
├── scheme.ts            # GET scheme; nearly there (R10)
└── settings.ts          # quietDays read/write
apps/worker/src/scoring/store.ts          # + staging statement per scheme per batch
apps/worker/src/scoring/finish.ts         # + improved in the first-finish branch
apps/worker/src/http/routes/imports.ts, contacts.ts   # + fold on completedNow
apps/worker/src/rerun/run.ts              # + fold for re-run imports
apps/worker/src/refdata/prune.ts          # + stale staging rows
apps/worker/src/http/routes/organiser-activity.ts
apps/worker/test/activity/

scripts/activity/commands.ts (+ test)     # backfill
scripts/admin/help.ts, dispatch.ts, settings quiet-days

apps/web/src/activity/                    # lazy, organiser area
├── Overview.tsx, Members.tsx, Scheme.tsx
├── charts.tsx           # bars, sparkline, usage; table versions
└── activity.css
apps/web/src/pages/Organiser.tsx (link), App routes

tests/e2e/activity.spec.ts, tests/rehearsal/season.spec.ts (Activity step)
docs/decisions/0031-organiser-activity.md, docs/FREE_TIER_BUDGET.md, docs/TRACEABILITY.md,
README.md, Help (organisers' section if there is one)
```

**Structure Decision**: the existing monorepo layout. The summaries are kept in the Worker's
upload path, because that's the only place an upload finishes. Reads go in a new
`apps/worker/src/activity/` module behind the organiser guard, the display in a lazy organiser
chunk, and the backfill as a local-Node admin command, as for fun awards and Year on the Air.

## Complexity Tracking

No constitution violations to justify.
