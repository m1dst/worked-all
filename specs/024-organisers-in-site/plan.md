# Implementation Plan: Organisers in the site

**Branch**: `024-organisers-in-site` (on Worked All's `main` working copy, as for 016–022) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/024-organisers-in-site/spec.md`

## Summary

Give registered entrants an **organiser role**, then let organisers do in the site what the
command line does for approvals and contests:
- **The role:** a new `organisers` table, granted and removed from the command line
  (`admin organisers …`) or by an organiser in the site.
- **Every request is checked:** each organiser request re-reads the role, so a removal takes
  effect on the next request.
- **One implementation:** the pieces that live only in the command-line scripts today move into
  the worker's services. The site and the command line then call the same functions, with the
  same audit rows:
  - the status report;
  - issuing a recovery code;
  - registering a contest from a rules document;
  - a new "reject a held members sync".
- **Heavy work stays local** (constitution I):
  - finalising and correcting results stay on the command line;
  - the amendment's projected standings stay a command-line extra;
  - the site's rules-page preview and diff are computed in the organiser's browser by the engine,
    as the playground does;
  - the server only validates and stores.
- **Email** uses an optional `send_email` binding. Without it, the site works and says email isn't
  set up. A daily digest job runs inside the existing scheduled job, and notices about changes to
  the organiser list are sent straight away.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12

**Primary Dependencies**: no new packages.
- **Existing:** the worker (radio-kit `createApiHandler`, `createAuth`), the rules engine
  (`validateContest`, `renderRules`, `rulesViewToMarkdown`, `lineDiff`), and the web app (React 19,
  radio-kit web router).
- **Email:** the Workers `send_email` binding's structured `env.EMAIL.send({to, from, subject,
  text})`. It is a platform binding, not a package.

**Storage**: D1, with migration `0010_organisers.sql`:
- `organisers`: role, optional email, digest state;
- `organiser_notices`: notices for all organisers.

No change to `sync_runs` (a rejected held run becomes `superseded` with a `members.reject` audit
row; research R5).

**Testing**: Vitest:
- **worker:** `@cloudflare/vitest-pool-workers`, synthetic data. Covers the role guard, every
  endpoint, parity with the command line, digests through a fake `EMAIL` binding, and the
  last-organiser guard.
- **admin-node:** the `organisers` commands and `members reject`.
- **web:** the organiser pages.
- **Playwright:** an e2e organiser journey, plus the 019 accessibility checklist on `/organiser`
  and `/organiser/contests/:id`.

**Target Platform**: Cloudflare Workers (Free plan) + D1; current browsers.

**Project Type**: web service + SPA + CLI (existing monorepo).

**Performance Goals**: every organiser request ≤ 5 ms CPU and ≤ 20 D1 queries.
- The status report is one batch of 14 reads (it runs today in the season watch).
- Rules validation and storage are 1–2 ms (rules page cache measurements in
  `docs/FREE_TIER_BUDGET.md`).

**Constraints**:
- Free plan: no new required product. The email binding is optional, and free sending reaches
  verified addresses only.
- Constitution I: no finalise or correct, and no whole-contest projection, in a request.
- Constitution V: published rules change only by an audited amendment.
- Constitution VII: organiser email only, deletable, exported.
- Same-origin, JSON, a body limit of 64 KB for rules documents (16 KB elsewhere), rate limited.

**Scale/Scope**: a club has 1–10 organisers; there are a few waiting items a week and about 5
contests a year. Emails: at most one digest per organiser per day, plus organiser-list notices.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I. Free-tier first | One Worker + D1. The `send_email` binding is optional: unbound, the site works without email. Requests are bounded (≤ 20 queries; no whole-contest work). Finalise, correct and the amendment projection stay local. The digest is a light scheduled job. | ✅ |
| II. Portable | The sender address and the binding come from installation settings and wrangler config. No club domain in source; `check:portability` keeps passing. | ✅ |
| III. Contests are data | Rules documents are validated by the engine, unchanged. | ✅ |
| IV. Server-authoritative | The server validates every document again and stores it. The browser preview is display only. Scoring is unchanged. | ✅ |
| V. Frozen rules | Published rules change only through `applyAmendment` (audited, changelog). The site has no edit-in-place. | ✅ |
| VI. One copy | The command-line-only logic moves into worker services that the site and the command line both call; no second implementation. | ✅ |
| VII. Privacy | Organiser email is the owner-accepted exception (2026-12-05): organisers only, never shown publicly, in the export, deleted with the role or the account, never logged. Emails hold counts, kinds and callsigns only. | ✅ (recorded) |
| VIII. Test-first | Tests for parity, the guard, the last organiser and digests are written before each service. | ✅ |
| IX. Accessible | The 019 checklist and axe run on the new pages. Confirmations are accessible dialogs or typed confirmations. The house style and tooltips are used. | ✅ |

Post-design re-check (after Phase 1): unchanged, all ✅. The only new runtime surface is the
optional email binding, and research R7 keeps it optional.

## Project Structure

### Documentation (this feature)

```text
specs/024-organisers-in-site/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http.md        # /organiser/* endpoints
│   ├── cli.md         # admin organisers …, members reject
│   └── ui.md          # pages, header link, confirmations, email
└── tasks.md           # /speckit-tasks
```

### Source Code (repository root)

```text
migrations/0010_organisers.sql                 # organisers, organiser_notices
apps/worker/src/
├── organisers/
│   ├── role.ts            # isOrganiser, list, add, remove (last-organiser guard), notices
│   ├── guard.ts           # requireOrganiser(c): session + role, every request
│   ├── attention.ts       # the status report core (moved from scripts/admin/status.ts)
│   ├── email.ts           # settings, send via env.EMAIL, digest builder
│   └── digest-job.ts      # the scheduled 'organiser-digest' job
├── entrants/recovery.ts   # issueRecovery (moved from scripts/entrants/commands.ts)
├── contests/register.ts   # registerContestDocument (moved from scripts/refdata/commands.ts)
├── refdata/sync-job.ts    # + rejectSync, heldSyncDetail
├── refdata/jobs.ts        # + 'organiser-digest' in SCHEDULE
├── refdata/audit.ts       # + organiser.* and members.reject actions
├── entrants/export.ts     # + organiser record
├── entrants/deletion.ts   # + delete organiser row
└── http/routes/organiser.ts  # the /organiser/* API
scripts/
├── admin/status.ts        # thin: calls organisers/attention.ts, adds local backups
├── admin/organisers.ts    # admin organisers list|add|remove
├── entrants/commands.ts   # recovery issue → entrants/recovery.ts
└── refdata/commands.ts    # contest register → contests/register.ts; members reject
apps/web/src/
├── pages/Organiser.tsx            # waiting items, contests, organisers, notices, my email
├── pages/OrganiserContest.tsx     # check/preview/draft/publish/amend/advance/adjust
├── organiser/*.tsx                # panels, ConfirmDialog, RulesDiff
├── lib/app-state.tsx              # + roles (organiser, waiting count)
└── frame/Layout.tsx               # + "Organiser (n)" link
apps/worker/test/organisers/*.test.ts
scripts/admin/organisers.node.test.ts
apps/web/src/organiser/*.test.tsx
tests/e2e/organiser.spec.ts; tests/acceptance/views.ts (+ organiser views)
docs/ORGANISER_GUIDE.md (+ "Organisers in the site"), docs/FREE_TIER_BUDGET.md (+ measurements)
```

**Structure Decision**: this extends the existing monorepo (no new package). The new worker area
`organisers/` holds the role, guard, status report and email. The moved services sit beside their
neighbours (`entrants/`, `contests/`, `refdata/`), so the command line keeps importing them as it
does today.

## Complexity Tracking

No constitution violations. One owner-accepted privacy exception (organiser email, constitution
VII) is recorded in the Constitution Check above and in research R8.
