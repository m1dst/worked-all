# Tasks: Organisers in the site

**Input**: Design documents from `specs/024-organisers-in-site/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/{http,cli,ui}.md, quickstart.md

**Tests**: test-first (constitution VIII). Each service's tests (including parity with the command line) are written first and fail.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Foundational (blocks every story)

- [ ] T001 Migration `migrations/0010_organisers.sql`, following data-model.md:
  - `organisers(player_id INTEGER PRIMARY KEY REFERENCES players(id), granted_at INTEGER NOT NULL, granted_by TEXT NOT NULL, email TEXT NULL, email_set_at INTEGER NULL, email_status TEXT NULL CHECK (email_status IN ('ok','unverified','failed')), digest_keys TEXT NULL, digest_sent_at INTEGER NULL)`;
  - `organiser_notices(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL)` with an index on `at`.

  Update the migration checks (`scripts/ops/check-migrations.ts` expectations, if they list files).
- [ ] T002 Add the audit actions `organiser.grant`, `organiser.remove`, `organiser.email` and `members.reject` to `AUDIT_ACTIONS` in `apps/worker/src/refdata/audit.ts`. Add `organiserWrite` (300 per hour per player) to `LIMITS` in `apps/worker/src/identity.ts`.
- [ ] T003 Failing tests `apps/worker/test/organisers/role.test.ts`:
  - **add:** refuses a callsign that isn't an active entrant (`not_registered`) or is already an organiser (`already_organiser`);
  - **remove:** refuses the last organiser (`last_organiser`) unless `force`;
  - **records:** every change writes an audit row and an `organiser_notices` row;
  - **account deletion:** deleting the account deletes the organiser row;
  - **export:** includes the organiser record.
- [ ] T004 `apps/worker/src/organisers/role.ts`, to pass T003:
  - `isOrganiser(db, playerId)`, `listOrganisers(db)`;
  - `addOrganiser(db, {callsign, actor, reason, now})`, `removeOrganiser(db, {callsign, actor, reason, now, force?})`;
  - `notices(db, now)`, `addNoticeStmt`;
  - `organiserActor(callsign)` → `{name, prefixed}` (research R2).

  Also:
  - `apps/worker/src/entrants/deletion.ts`: delete the organisers row in the same batch;
  - `apps/worker/src/entrants/export.ts`: add `organiser: {grantedAt, email} | null`.
- [ ] T005 `apps/worker/src/organisers/guard.ts`:
  - `requireOrganiser(c)`: `auth.requireSession(c)`, then `isOrganiser`; otherwise throw 404 `not_found`;
  - `organiserWrite(c, body)`: `assertSameOrigin`, rate limit `organiserWrite`, daily allowance headroom (503 `daily_limit`), `reason` 1–300 characters (400 `reason_required`), and an optional `confirm` match (400 `confirm_mismatch`).

  Tests in `apps/worker/test/organisers/guard.test.ts`:
  - non-organisers get 404 on every `/organiser` path;
  - a removed organiser is refused on the next request;
  - a cross-origin write is refused.
- [ ] T006 CLI `scripts/admin/organisers.ts` and the routing in `scripts/admin/help.ts` and `scripts/admin/dispatch.ts`, per contracts/cli.md:
  - `organisers list|add|remove [--force]`;
  - the list never prints addresses.

  Test: `scripts/admin/organisers.node.test.ts`.
- [ ] T007 Route skeleton `apps/worker/src/http/routes/organiser.ts`, registered in `apps/worker/src/http/app.ts`:
  - `GET /me/roles` (`{organiser:false}` or `{organiser:true, waiting}`);
  - `GET /organiser` (overview, per contracts/http.md).

  Allow 64 KB bodies on the rules endpoints (`ORGANISER_RULES_BYTES` in `apps/worker/src/http/limits.ts`).

## Phase 2: User Story 1 - An organiser deals with what's waiting (P1) 🎯 MVP

**Independent test**: an alias request, a held sync and a recovery are each handled in the site, and the outcome and audit rows equal the CLI's.

- [ ] T008 [US1] Move the status report core from `scripts/admin/status.ts` to `apps/worker/src/organisers/attention.ts`:
  - signature: `attention(db, now, {environment, backups?})` → items `{code, text, count?, command, site?}`;
  - `site` is set for aliases, members held, recovery and contest steps.

  `scripts/admin/status.ts` and `scripts/watch/run.ts` keep their output byte for byte; existing tests in `scripts/admin` and `scripts/watch` stay green.
- [ ] T009 [P] [US1] Move recovery issuing into `apps/worker/src/entrants/recovery.ts`:
  - signature: `issueRecovery(db, {callsign, actor, reason, now})` → `{code, expiresAt, restored}`;
  - refusals: `not_registered`, `suspended`.

  `scripts/entrants/commands.ts` calls it, with identical CLI output. Test: `apps/worker/test/organisers/recovery.test.ts`.
- [ ] T010 [P] [US1] In `apps/worker/src/refdata/sync-job.ts`:
  - `rejectSync(store, {runId, actor, reason, now})`: held → superseded, plus a `members.reject` audit row;
  - `heldSyncs(store)`: runs with their additions and removals, from the stored plan.

  CLI: `members reject <run>` in `scripts/refdata/commands.ts`, plus the admin help. Tests in `apps/worker/test/refdata` (or `d1-store.test.ts`) and in the refdata CLI tests.
- [ ] T011 [US1] Endpoints in `organiser.ts`:
  - `GET /organiser/aliases`; `POST /organiser/aliases/:id/approve|reject` (`approveAliasRequest`/`rejectAliasRequest`);
  - `POST /organiser/recovery` (`no-store`);
  - `GET /organiser/members/held`; `POST /organiser/members/:runId/confirm|reject`.

  Parity test `apps/worker/test/organisers/approvals.test.ts`: the audit rows equal those produced by the CLI service call with the same actor.
- [ ] T012 [US1] Web: `apps/web/src/lib/app-state.tsx` gains `roles` (fetched after sign-in, refreshed every 5 minutes while visible). `apps/web/src/frame/Layout.tsx` gets the Organiser link and badge (accessible name "Organiser, N waiting").
- [ ] T013 [US1] Web: `apps/web/src/pages/Organiser.tsx` (route `/organiser` in `App.tsx`; title "Organisers") with the panels in `apps/web/src/organiser/`:
  - `Waiting`, `AliasRequests`, `HeldSyncs`, `Recovery`, `Notices`;
  - `ConfirmDialog` (a `<dialog>` with reason and an optional typed confirmation; focus is managed).

  Tests in `apps/web/src/organiser/organiser.test.tsx`.

## Phase 3: User Story 2 - An organiser runs a contest (P1)

**Independent test**: preset → draft → publish → amend → (overdue step) → adjustment, all in the site. What is stored equals the CLI's for the same steps.

- [ ] T014 [US2] Move registration into `apps/worker/src/contests/register.ts`:
  - signature: `registerContestDocument(store, {doc, status, actor, reason, now})` → `{id, status, rulesHash, warnings}`;
  - it throws `RegisterRefusal{code, message, errors?}` with the existing messages;
  - `scripts/refdata/commands.ts`'s `registerFromFile` calls it;
  - the existing refdata and admin contest tests stay green.
- [ ] T015 [US2] Endpoints:
  - `POST /organiser/contests/check`;
  - `POST /organiser/contests/draft`;
  - `POST /organiser/contests/:id/publish` (re-registers the stored draft as published; ✱);
  - `GET /organiser/contests/:id` (with `finaliseBlockers` and the command);
  - `POST /organiser/contests/:id/amend` (`validateAmendment` + `applyAmendment`; `fromHash` stale check; ✱);
  - `POST /organiser/contests/:id/advance` (`nextTransition`, then `advance` with one step; refuses if there is none; ✱);
  - `POST|DELETE /organiser/contests/:id/adjustments[/:adjId]` (`makeAdjustment`/`undoAdjustment`).

  Parity test `apps/worker/test/organisers/contests.test.ts`.
- [ ] T016 [US2] Web: `apps/web/src/pages/OrganiserContest.tsx` (routes `/organiser/contests/new` and `/organiser/contests/:id`) and `apps/web/src/organiser/`:
  - `RulesInput` (textarea + dropzone);
  - `RulesIssues` (shared with the playground's issue list if one exists);
  - the rules preview through the existing rules-view components;
  - `RulesDiff` (`lineDiff`; added and removed marked by text);
  - action panels per contract ui.md, including the Finalising box with the command.

  Tests in `apps/web/src/organiser/contest.test.tsx`.

## Phase 4: User Story 4 - Organisers manage organisers (P2)

- [ ] T017 [US4] Endpoints:
  - `POST /organiser/organisers` (✱);
  - `DELETE /organiser/organisers/:callsign` (✱; no `force` in the site).

  These notify every organiser: a notice, plus email through T020 once it exists. Tests in `apps/worker/test/organisers/role.test.ts` (HTTP part).
- [ ] T018 [US4] Web: an Organisers panel in `Organiser.tsx`:
  - the list (masked addresses);
  - Make an organiser, and Remove (disabled with a reason when there is one organiser left).

## Phase 5: User Story 3 - Organisers hear when something needs them (P2)

- [ ] T019 [US3] `apps/worker/src/organisers/email.ts`:
  - `emailAvailable(env)` (`env.EMAIL` and `ORGANISER_EMAIL_FROM`);
  - `sendOrganiserEmail(env, to, subject, text)`, which maps error codes to `unverified` or `failed`;
  - `validEmail`, `maskEmail`.

  Add `EMAIL?: SendEmail` and `ORGANISER_EMAIL_FROM?: string` to `apps/worker/src/env.ts`. Add the commented binding to `wrangler.jsonc.example`.
- [ ] T020 [US3] Endpoints `PUT|DELETE /organiser/me/email` and `POST /organiser/me/email/test`:
  - audit `organiser.email {set}`, never the address;
  - the grant and remove notices of T017 also email every organiser with status `ok`.

  Tests with a fake `EMAIL` binding (records sends; can throw `E_RECIPIENT_PLAN_RESTRICTED`).
- [ ] T021 [US3] `apps/worker/src/organisers/digest-job.ts` and the `organiser-digest` entry in `SCHEDULE` (`apps/worker/src/refdata/jobs.ts`; daily at 07:00 UTC; registered in `refdata/registry.ts`):
  - it sends only new keys and stores `digest_keys`/`digest_sent_at`;
  - failures are recorded as notices.

  The prune job deletes notices older than 180 days. Tests in `apps/worker/test/organisers/digest.test.ts`.
- [ ] T022 [US3] Web: an email panel in `Organiser.tsx` (add, change, remove, test, status, "not set up").

## Phase 6: Polish

- [ ] T023 e2e `tests/e2e/organiser.spec.ts` (quickstart steps 1–4, minus email). Add the organiser views to `tests/acceptance/views.ts` and to the 019 checklist (signed-in organiser fixture).
- [ ] T024 [P] Docs:
  - `docs/ORGANISER_GUIDE.md` (organisers in the site: the first organiser, what the site does, what stays on the command line, setting up email: onboarding the sending domain, verifying destination addresses, `ORGANISER_EMAIL_FROM`);
  - `docs/FREE_TIER_BUDGET.md` (organiser request measurements);
  - `WORKED_ALL_SPEC.md` (roles);
  - the Help page (a short line).
- [ ] T025 Measure: CPU and queries for `GET /organiser`, `/organiser/contests/check`, `draft` and `amend` (≤ 5 ms, ≤ 20 queries). Run the full test suite, lint, typecheck, `check:portability` and the generated-docs check.

## Dependencies

- Phase 1 comes before everything.
- US1 (T008–T013) is the MVP.
- US2 needs T005 and T007.
- US4 needs T004 and T005.
- US3's T020 extends T017's notifications.
- Polish comes last.
- [P] tasks touch different files.
