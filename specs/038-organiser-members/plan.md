# Implementation Plan: Organisers manage registered members

**Branch**: `038-organiser-members` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/038-organiser-members/spec.md`

## Summary

Organisers get an **Accounts** area in the site. It lists every registered account and gives each
one a page, from which an organiser can suspend, restore or delete it. Until now only the command
line could do these.

- **Name**: "Accounts" at `/organiser/accounts`, because `/organiser/members/*` (the club membership
  sync) and Activity's "Members" page already use "members" (research R1).
- **Services**: `apps/worker/src/entrants/moderation.ts` holds `suspendAccount`, `restoreAccount`
  and `deleteAccountAsOrganiser`. The site and `entrants suspend|restore|delete` share them; the site
  passes `guard: true` (R2).
  - `deletion.ts` exposes `deleteAccountStmts`, so the organiser delete is today's deletion plus a
    guard and a notice, in one batch. What deletion removes doesn't change.
- **Guard**: a statement at the start of the batch aborts it if the target is an organiser when the
  write runs. That covers the "remove the role first" rule, and no race can leave the site without
  an organiser (R3). The first task checks that this works on D1, with a guard-table fallback ready.
- **Worker routes** (`organiser-accounts.ts`):
  - `GET /organiser/accounts`: paged in SQL, searchable by callsign or alias, counts by status (R5);
  - `GET /organiser/accounts/:callsign`: sign-in summary, aliases, entries, uploads, history, a
    deletion preview and the actions allowed (R6, R7);
  - `POST …/suspend|restore|delete`: through `organiserWrite`, `reasonOf` and, for delete,
    `confirmOf` (R8).
- **Notices**: three new notice kinds, written in the action's batch and emailed to organisers
  from the site (R4). The command line writes the notice without email, as 024 does.
- **Migration 0024**: widens `organiser_notices.kind` and adds an `audit_log (target, at)` index.
- **Web**: lazy `Accounts.tsx` and `Account.tsx` pages, an Accounts card on the organiser overview,
  and `ConfirmDialog` for every action (R10).
- **Docs**: ADR 0042 (organisers moderate accounts in the site; the guard inside the batch),
  OPERATIONS.md and TRACEABILITY.md.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: `@sdarc/radio-kit` as installed (`jsonResponse`, `assertSameOrigin`,
`readJson`, `consumeLimit`, `Link`). No new packages and no kit change: the accounts are Worked
All's product data, not shared auth (constitution VI).

**Storage**: D1. The feature reads existing tables only. Migration 0024 rebuilds
`organiser_notices` to widen its kinds and adds an index (data-model.md).

**Testing**:

- Workers pool (`apps/worker/test/organisers/accounts.test.ts`):
  - the R3 guard: it aborts the batch with every row unchanged, and the error text is mapped to a
    refusal;
  - suspend, restore and delete: each state, each refusal, the audit row and the notice;
  - parity (SC-003): one account deleted through the site and an identical one through
    `entrants delete`; every table compared row for row;
  - the list: paging, `q` validation, alias matches, counts and last seen;
  - the view: each section, the deletion preview against what deletion then does, `actions`, and
    no secret values anywhere in the raw response;
  - access: a non-organiser gets 404; writes check same-origin and the rate limit;
  - sign-in and uploads after a suspend or delete (R9).
- Migration (`apps/worker/test/migration-0024.test.ts`, like `migration-0021.test.ts`): notice rows
  and ids kept, the new kinds admitted, an unknown kind refused, the index present.
- CLI (the existing entrants command tests): output and exit codes unchanged; the notice is
  written; the guard is off.
- Web (`apps/web/src/organiser/accounts.test.tsx`, `account.test.tsx`):
  - search and filter written into the address, paging, the empty and error states;
  - each Actions-table row, including that refused actions show text, not buttons;
  - dialog wording from `deletion`, the typed confirmation, the live-region announcement.
- Playwright (`tests/e2e/accounts.spec.ts`): the quickstart's flow with real sign-ins, plus axe,
  target size and overflow at 320 px in light and dark themes.

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the React SPA.

**Project Type**: a web application (Worker API, React SPA and organiser CLI) in the existing monorepo.

**Performance Goals**: the list's first page appears in under 2 seconds with 5,000 accounts
(SC-007). The list makes 2 queries, the account page about 9 run in parallel, and each write 1–2
queries plus one batch. The main chunk grows by at most 1 KB; the new pages are lazy chunks.

Measured 2026-12-23 (T041):

- **Bundle.** The main chunk is 112,133 bytes gzipped on main (de9cdd8) and 112,269 with 038, so
  it grows by 136 bytes. The new lazy chunks are `Account` 2.6 KB, `Accounts` 1.7 KB and
  `accounts-api` 0.5 KB gzipped. The largest chunk is still `score` at 130.1 KB, under 200 KB.
- **SC-007**, with `npm run dev` and 5,001 accounts (5,000 seeded with sessions, 200 aliases, 50
  suspended, 50 deleted). `GET /organiser/accounts`, five runs each, page 1:

  | Request | Median end to end | Worker time per request |
  |---|---|---|
  | no filter | 16 ms | 6–8 ms |
  | `q=G4` (1,000 matches) | 16 ms | 7–10 ms |
  | `q=HCA/P` (an alias match) | 18 ms | 7–9 ms |
  | `status=deleted` | 18 ms | 7–8 ms |

  The Worker's time comes from the dev log's `ms`, which is wall time, local D1 included. Local
  dev doesn't report CPU separately, so this is an upper bound for CPU, and it stays within
  10 ms. One account's page (`GET /organiser/accounts/:callsign`, about nine queries in parallel)
  took 10–12 ms of wall time. Its CPU is lower, but it wasn't measured separately.
- The Accounts page shows its first rows 248 ms after navigation (median of five, each in a new
  browser context), against the 2-second target. No index was needed.

**Constraints**:

- 10 ms CPU and 50 queries per request.
- Rows read: a list request scans `players` once, at most 5,000 rows, with an indexed lookup for
  each row shown. That is far inside 5 M a day.
- Rescoring after a delete runs in the scoring queue, never in the request (constitution I).
- CSP: no inline style; existing classes and tokens only.
- Every write is audited and needs a reason. No personal data is added (constitution VII).

**Scale/Scope**: tens to a few thousand accounts per installation; 2 new pages, 5 endpoints and 1
migration.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | No new product or Durable Object. Requests are bounded: paged list, capped sections, one batch per write. Rescoring stays in the existing scoring queue. | Pass |
| II. Portable, club-owned | No club-specific values; test fixtures use made-up callsigns. | Pass |
| III. Contests are data | No contest or rules change. | Pass |
| IV. Server-authoritative scoring | Deletion queues the same rescores as today; no scoring code changes. | Pass |
| V. Frozen rules, reproducible results | Final results stay as published; deletion's handling of final contests is unchanged (FR-007). | Pass |
| VI. Shared foundations | One service for the site and the CLI (R2). The auth and HTTP plumbing comes from radio-kit unchanged. | Pass |
| VII. Security and privacy | Organiser-only (404 otherwise). Writes are same-origin, rate-limited, given a reason and audited; delete is typed-confirmed. Input is bounded, `q` is charset-checked and SQL parameterised. No secrets in responses (tested). The callsign stays reserved after deletion; recovery still needs an organiser's one-time code. No names or emails added. | Pass |
| VIII. Test-first | Services, guard, parity, list, view and UI tests are written before the code (tasks will order them first); e2e and axe cover acceptance. | Pass |
| IX. Accessible, on-brand | Tables with captions; state in words; refusals explained in text; dialogs labelled with focus returned; checked at 320 px in both themes; tokens only. | Pass |
| Engineering: migrations | 0024 is numbered and forward-only, with 0021's rollback note; it has its own migration test. | Pass |
| Workflow: ADR | ADR 0042 records the decision to moderate accounts in the site and the guard inside the batch. | Pass |

No violations. Re-checked after Phase 1 design: still no violations.

## Project Structure

### Documentation (this feature)

```text
specs/038-organiser-members/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── http.md          # /organiser/accounts endpoints
│   ├── ui.md            # the Accounts pages, actions and dialogs
│   └── cli.md           # entrants suspend|restore|delete (notice only)
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
migrations/0024_account_actions.sql            # notice kinds; audit_log (target, at) index

apps/worker/src/
├── entrants/deletion.ts                       # + deleteAccountStmts (deleteAccount unchanged)
├── entrants/moderation.ts                     # suspendAccount, restoreAccount, deleteAccountAsOrganiser; guard
├── entrants/accounts.ts                       # listAccounts, accountDetail (list, view, deletion preview, actions)
├── entrants/recovery.ts                       # + entrant.restore notice when restoring a deleted account
├── organisers/role.ts                         # OrganiserRefusal + 6 reasons; addNoticeStmt kinds
└── http/routes/
    ├── organiser-accounts.ts                  # the 5 endpoints
    └── organiser.ts                           # registers them
apps/worker/test/
├── organisers/accounts.test.ts
└── migration-0024.test.ts

scripts/entrants/commands.ts                   # suspend|restore|delete call moderation.ts (guard: false)

apps/web/src/
├── App.tsx                                    # 2 lazy routes and titles
├── pages/Organiser.tsx                        # Accounts card
└── organiser/
    ├── Accounts.tsx
    ├── Account.tsx
    ├── accounts-api.ts
    ├── accounts.test.tsx
    └── account.test.tsx

tests/e2e/accounts.spec.ts

docs/decisions/0042-organisers-moderate-accounts.md
docs/OPERATIONS.md                             # the Accounts page beside the entrants commands
docs/TRACEABILITY.md                           # 038 FR → tests
```

**Structure Decision**: the existing monorepo layout. Account logic sits with the other entrant
services in `apps/worker/src/entrants/`, which the CLI already imports. The routes get their own
file, as the activity, contest, email and newsletter routes have, and are registered from
`organiser.ts`. The pages live in `apps/web/src/organiser/` beside Newsletter.

## Delivery

- Work in the `../WorkedAll-038` worktree (other sessions use the main checkout).
- Local commits on `038-organiser-members`. Before pushing, run `npm run build`, `npm test`,
  `typecheck` and `lint`.
- The push, the pull request and the merge each need the owner's go-ahead. Merging to `main`
  deploys, and the deploy applies migration 0024; take a backup first.

## Complexity Tracking

No constitution violations to justify.
