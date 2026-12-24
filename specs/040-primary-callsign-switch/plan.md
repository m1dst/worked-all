# Implementation Plan: Switching the primary callsign to an alias

**Branch**: `040-primary-callsign-switch` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/040-primary-callsign-switch/spec.md`

## Summary

An entrant, or an organiser for them, makes one of the account's approved aliases its primary
callsign. The old primary becomes an approved alias. Following the owner's decisions, an account's
approved callsigns act as one identity: any of them signs in, and a list entry under any of them
counts.

- **The switch** is one guarded D1 batch. It swaps the two callsigns, records history and audit,
  queues the entrant's re-score and refreshes public pages. If the account changed at the same
  moment, or the entrant switched within 24 hours, it does nothing (research R3, R12).
- **Sign-in under an alias** is a radio-kit change, v0.12.0, behind an opt-in policy flag, so War
  Machines is unaffected (R1). The device's remembered sign-in is relabelled to the primary (R2).
- **Lists** resolve over all approved callsigns in the Worker; the rules engine is unchanged (R5).
  The deploy re-scores contests that can still change, with a public changelog count (R6).
- **Nothing breaks after a switch:**
  - re-uploads keep their fingerprints (R4);
  - old links redirect to the current primary (R7);
  - an organiser's switch leaves the entrant a notice (R8);
  - history and the data export follow the account (R9);
  - QRZ keys on the device follow the player (R10);
  - published results keep one callsign per entrant (R11).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, Wrangler ^4.170.0.

**Primary Dependencies**:

- `@sdarc/radio-kit` moves from v0.11.1 to **v0.12.0** ([contracts/kit-auth.md](contracts/kit-auth.md)).
- No new packages.

**Storage**: D1 migration `0026_primary_callsign.sql` ([data-model.md](data-model.md)). It:

- adds `player_identity` (the fingerprint callsign and the last switch time) and backfills it;
- adds `account_notices`.

It adds no rows to existing tables, so restoring an older backup still verifies. The deploy re-score
(one `list` request and changelog entry per contest that can still change) is queued once by the
scheduled run, guarded by the setting `scoring.alias-lists-040` (R6). The kit's tables are not
altered.

**Testing**:

- Vitest in the Workers pool for the switch, its guards and concurrency, sign-in, lists, fingerprints,
  redirects, notices, history and export.
- Rules-engine equivalence: a full rebuild equals incremental scoring with aliases on lists.
- Node tests for the CLI.
- Web unit tests for the remembered key and QRZ device keys.
- Playwright: `tests/e2e/primary-callsign.spec.ts` at both widths, with axe.
- Kit tests in `radio-kit`.

**Target Platform**: Cloudflare Workers Free plan, as today.

**Project Type**: a web application (a Worker API and a React SPA), plus the shared kit.

**Performance Goals**:

- **SC-002**: the new primary shows within 60 s. Live pages read `players.callsign`, and the contest
  versions are bumped in the switch's batch.
- The switch's re-score uses the runner (039), which `/me` and `/organiser` writes already wake.

**Constraints**:

- The switch is one batch of at most 12 statements.
- List resolution adds one subquery to an existing query, with no extra round trip.
- The deploy re-score is one `list` request per live contest. Today that is under 5 contests and
  about 20 entrants, within the runner's daily limits.

**Scale/Scope**: about 20 entrants, a handful with aliases. Switches will be rare (licence
upgrades).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | No new Cloudflare product. One small batch per switch; the deploy re-score is a few list requests drained by the runner within its limits. | Pass |
| II. Portable deployments | No account-specific values. Setup and deploy ask nothing new. | Pass |
| III. Contests are data | No contest-specific code. List matching changes for every contest alike. | Pass |
| IV. Deterministic scoring | Every scoring path builds membership through the same `context.ts` functions, so a full rebuild equals incremental scoring. The group order is fully specified (primary, then aliases alphabetically). Fingerprints are stable across switches (R4). The engine is unchanged; equivalence tests are tasks. | Pass |
| V. Published results frozen | Final results, awards, certificates and the hall of fame are never touched. The deploy re-score is limited to contests that can still change, with a public changelog entry. Adjustments beside published results show the published callsign (R11). | Pass |
| VI. Shared foundations | Sign-in changes in radio-kit with a version and changelog, adopted by tag (R1). No local patch. The flag leaves War Machines unchanged. | Pass |
| VII. Security and privacy | Revoked and unknown callsigns fail exactly like a wrong key. The old primary is never freed. Switches are audited, organiser switches with a reason. The new routes pass the origin, session or organiser and rate-limit checks. Log lines carry no keys, tokens or cookies. No new personal data: the notice holds callsigns and the organiser's reason. | Pass |
| VIII. Test-first | Tests for the switch's guards, alias sign-in, list resolution and fingerprint stability are written failing before the code. | Pass |
| IX. Accessible, on-brand | The account page and organiser account page controls reuse existing patterns (confirm, confirm-with-reason); axe checks at both widths. | Pass |
| Engineering constraints | One additive, forward-only migration with a rollback note. Stable error codes under `/api/v1`. ADR-0043 records the identity decision. The kit tag and the production deploy need the owner. | Pass |

**Post-design re-check (after Phase 1)**: all pass. These steps need the owner at the time:

- pushing the radio-kit tag `v0.12.0`;
- merging the Worked All PR, which deploys and runs migration 0026.

## Project Structure

### Documentation (this feature)

```text
specs/040-primary-callsign-switch/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R14
├── data-model.md        # Phase 1: migration 0026, switch batch, validation
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── api.md           # /me/primary, organiser route, notices, principal, redirects, pages
│   ├── kit-auth.md      # radio-kit v0.12.0 signInWithAliases
│   └── cli.md           # admin aliases primary
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code

```text
radio-kit (separate repo, v0.12.0):
  src/auth/auth.ts (+ tests)                  # signInWithAliases; session/principal by player id
  CHANGELOG.md, package.json

migrations/0026_primary_callsign.sql         # player_identity (backfilled), account_notices
apps/worker/src/scoring/alias-lists-040.ts   # queueAliasListRescore: the one-off deploy re-score  [new]
apps/worker/src/refdata/jobs.ts              # calls it before scoring is checked

apps/worker/src/entrants/primary.ts          # switchPrimary(): guarded batch shared by site and CLI  [new]
apps/worker/src/entrants/moderation.ts       # findAccount by primary or alias; precondition helper reused
apps/worker/src/entrants/accounts.ts         # history under all the account's callsigns; last switch
apps/worker/src/entrants/export.ts           # export under all the account's callsigns
apps/worker/src/entrants/account.ts          # account view: notice
apps/worker/src/http/routes/me.ts            # POST /me/primary, POST /me/notices/dismiss
apps/worker/src/http/routes/organiser-accounts.ts  # POST /organiser/accounts/:callsign/primary
apps/worker/src/identity.ts                  # signInWithAliases: true; principal.fingerprintCallsign
apps/worker/src/entries/context.ts           # lists over all approved callsigns; group order
apps/worker/src/entries/service.ts, http/routes/contests.ts, http/routes/scoring.ts,
  rerun/run.ts, scoring/snapshot.ts          # pass the player to list resolution
apps/worker/src/scoring/rescore-scan.ts      # list changes re-score accounts holding the callsign as an alias
apps/worker/src/scoring/checks.ts            # assumed station: fingerprint from fingerprint callsign
apps/worker/src/public/entrant.ts            # alias -> {redirect}
apps/worker/src/http/routes/avatars.ts       # alias resolves
apps/worker/src/wrapped/view.ts              # ETag includes the callsign
apps/worker/src/public/results.ts            # adjustments use the published callsign
apps/worker/src/refdata/audit.ts             # 'entrant.primary'

apps/web/src/pages/Account.tsx               # "Make this my main callsign", confirmation, notice
apps/web/src/organiser/Account.tsx           # "Make main callsign" with reason
apps/web/src/lib/app-state.tsx               # relabel the remembered key
apps/web/src/upload/qrz/device-keys.ts       # keys by player id, migrated on read
apps/web/src/pages/Upload.tsx, upload/preview.ts, playground/score.ts   # fingerprintCallsign
apps/web/src/... entrant page                # follow {redirect}

scripts/entrants/commands.ts (+ test)        # aliases primary; entrants show finds aliases
scripts/admin/help.ts

apps/worker/test/primary-switch.test.ts      # switch, guards, concurrency, limit, notice, audit  [new]
apps/worker/test/alias-sign-in.test.ts       # login/recover under alias, revoked, unknown  [new]
apps/worker/test/alias-lists.test.ts         # eligibility, group order, revoke, rescore scan  [new]
apps/worker/test/fingerprint-switch.test.ts  # re-upload after a switch counts nothing twice  [new]
apps/worker/test/...                          # redirects, history, export, results adjustments
tests/e2e/primary-callsign.spec.ts           # User Stories 1-3, both widths, axe  [new]

docs/decisions/0043-approved-callsigns-are-one-identity.md   [new]
docs/OPERATIONS.md, docs/TRACEABILITY.md, specs/004-…/spec.md (US5 note)
```

**Structure Decision**: the existing Worker layout. The switch is one module in `entrants/`, used by
the entrant route, the organiser route and the CLI, as moderation is. List resolution stays in
`entries/context.ts`, the one place every scoring path builds membership.

**Order of work**:

1. **radio-kit v0.12.0**: tests first, then the flag and the id-based session. `release:check`; the
   owner pushes the tag.
2. **Worked All PR**, after the tag:
   - `kit:switch`, then turn the flag on, with alias sign-in tests;
   - migration 0026;
   - list resolution and the rescore scan, with equivalence tests;
   - the fingerprint callsign, server and browser;
   - the switch module, routes and CLI, tests first;
   - redirects, notices, history, export, device keys, results adjustments;
   - the pages and the e2e spec;
   - ADR-0043 and the docs.
3. The owner approves the merge, which deploys it. Then the live checks in quickstart.md.

**Numbering**: migration 0026 and ADR-0043. No open PR claims either (2026-12-24).

**Rollback**: revert the Worked All PR and redeploy. Migration 0026 only adds two tables; the queued
re-scores run under whichever code is live. Switched primaries stay switched and the old code reads them as normal primaries. Sign-in
goes back to primary only. One gap: after a revert, re-uploading a log with no station callsign for
an account that has switched would fingerprint under the new primary and could count those
contacts twice. An organiser can switch such an account back with the CLI first. The kit tag needs
no rollback: the flag defaults off.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| `player_identity` table | FR-018: fingerprints must not follow the primary; FR-016: the daily limit atomic with the switch | A column on `players` breaks the kit's table contract; re-deriving from history costs reads and the browser cannot do it (R4, R12) |
| A radio-kit release | FR-011: sign-in by alias | A Worked All wrapper patches kit behaviour locally (Principle VI) |
| `account_notices` table | FR-015: tell the entrant what an organiser did | No entrant notice exists; `organiser_notices` is for organisers (R8) |
| A one-off deploy re-score in the scheduled run | FR-009a: contests that can still change follow the new list rule, publicly | Rows inserted by the migration break restore verification of older backups; an admin command after deploy is easy to forget (R6) |
