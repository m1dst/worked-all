# Tasks: Organisers manage registered members

**Input**: Design documents from `specs/038-organiser-members/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md,
contracts/ui.md, contracts/cli.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Fixtures use made-up callsigns (G4ABC, M0AAA…), never real members
(constitution II).

**Where**: work in the `L:/Projects/Radio/SDARC/WorkedAll-038` worktree on branch
`038-organiser-members`. Other sessions switch branches in the main checkout. Run vitest from `L:`,
not `l:`.

**Order**:

- Phase 2 blocks every story. It holds the migration, the refusal reasons, the notice helper,
  `deleteAccountStmts` and the guard, the guard being checked on D1 first.
- US1 (list) comes first: the other pages are reached from it.
- US2 (account page) needs US1's route file.
- US4 (delete) needs US2's page for its dialog.
- US5 (safeguards) tests US4's delete and finishes the Actions section's text. US3 (suspend and
  restore, P2) adds its own guard tests and can be built alongside US5.
- Release last, with the owner's go-ahead at each step.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US5)

## Phase 1: Setup

- [X] T001 Commit `specs/038-organiser-members/` (spec, checklist, plan, research, data-model,
  contracts, quickstart, tasks) on branch `038-organiser-members`. Run `ls docs/decisions` and
  `ls migrations` to confirm ADR `0042` and migration `0024` are still free. If another branch took
  either, renumber every reference in this folder and in plan.md's file list.

## Phase 2: Foundational (blocks every story)

- [X] T002 Check research R3 on D1 before relying on it. Write a Workers-pool test in
  `apps/worker/test/organisers/guard-batch.test.ts`:
  - register G4ABC and make it an organiser;
  - run `db.batch([pre, UPDATE players SET status = 'suspended' WHERE id = ?1, INSERT INTO audit_log …])`,
    where `pre` is the precondition statement (research R3):
    `SELECT CASE WHEN ?2 = 1 AND EXISTS (SELECT 1 FROM organisers WHERE player_id = ?1) THEN json('refused') WHEN (SELECT status FROM players WHERE id = ?1) NOT IN (SELECT value FROM json_each(?3)) THEN json('refused') END`,
    bound to `(playerId, 1, '["active"]')`;
  - assert the batch rejects, `players.status` is still `active`, and no audit row was written;
  - with G4ABC no longer an organiser but already `suspended`, the same batch rejects on the
    status condition, again with nothing written;
  - with `?2 = 0` (the command line), an organiser's account passes the organiser condition;
  - for an active non-organiser the batch succeeds and both writes land.

  Record the exact error message D1 gives, which the service matches in T007, in a comment at the
  top of the test. If the batch does not roll back, stop and use R3's fallback: a guard table with
  a failing `CHECK`, added to T003's migration. Update research.md R3 and data-model.md to match.
- [X] T003 [P] Write a failing test in `apps/worker/test/migration-0024.test.ts`, modelled on
  `migration-0021.test.ts`. It asserts that:
  - `organiser_notices` accepts the kinds `entrant.suspend`, `entrant.restore` and `entrant.delete`
    and still accepts the five existing kinds (`organiser.grant`, `organiser.remove`,
    `email.failed`, `digest.failed`, `newsletter.failed`);
  - an unknown kind, such as `entrant.other`, is refused;
  - `text` longer than 300 characters is still refused;
  - the index `audit_log_target` exists on `audit_log (target, at)`, checked with
    `PRAGMA index_list` and `PRAGMA index_info`;
  - the index `organiser_notices_at` still exists.
- [X] T004 Make T003 pass with `migrations/0024_account_actions.sql`:
  - a header and forward-only rollback note in 0021's style (an older Worker never writes the new
    kinds and ignores the index; or restore the backup taken before the deploy);
  - rebuild `organiser_notices` as 0021 did: `organiser_notices_new` with the eight kinds, copying
    the rows with their ids, the `-- allow-destructive:` note before `DROP TABLE`, then rename and
    recreate `organiser_notices_at`;
  - `CREATE INDEX audit_log_target ON audit_log (target, at);`.

  Check that `apps/worker/test/migration.test.ts` and `apps/worker/test/helpers.ts` `resetDb` need
  no change; update them if they list tables or migrations.
- [X] T005 [P] In `apps/worker/src/organisers/role.ts`:
  - widen `addNoticeStmt`'s `kind` type to include `'entrant.suspend' | 'entrant.restore' | 'entrant.delete'`;
  - add the refusal reasons `'self' | 'target_organiser' | 'not_active' | 'not_suspended' | 'already_deleted'`
    to `OrganiserRefusal`;
  - export `actorPhrase(actor: string): string`, which gives "from the command line" for
    `organiser:organiser` and `by <CALL>` otherwise. Refactor `addOrganiser` and `removeOrganiser`
    to use it, keeping their notice text byte-for-byte; the existing
    `apps/worker/test/organisers/organisers.test.ts` must pass unchanged.
- [X] T006 [P] In `apps/worker/src/entrants/deletion.ts`, extract
  `deleteAccountStmts(db, input): D1PreparedStatement[]`, which returns exactly the statements
  `deleteAccount` batches today, in the same order. `deleteAccount` becomes
  `db.batch(deleteAccountStmts(db, input))`. Add a comment that the deletion dialog's list in
  `apps/web/src/organiser/Account.tsx` must be kept in step (research R7). The existing deletion
  tests (`apps/worker/test/organisers/organisers.test.ts`, `apps/worker/test/register.test.ts`) must
  pass unchanged.
- [X] T007 Create `apps/worker/src/entrants/moderation.ts` (no exported actions yet; US3 and US4
  add them):
  - `preconditionStmt(db, playerId, { refuseOrganiser: boolean, statuses: PlayerStatus[] })`: the
    T002 statement;
  - `runGuarded(db, player, stmts, pre)`: always prepends `preconditionStmt`, so the status
    precondition applies on the command line too. The organiser condition applies only when
    `pre.refuseOrganiser`. It runs the batch. On the error recorded in T002, it re-reads the
    player (status and organiser) and refuses with the cause:
    - an organiser while `refuseOrganiser` is set:
      `refuse('target_organiser', "<CALL> is an organiser. Remove the organiser role first, on the organiser page.")`;
    - otherwise, by the status now: `deleted` gives `already_deleted`, `suspended` gives
      `not_active`, and `active` gives `not_suspended`.

    Any other error is rethrown. Callers put no conditions on their own statements: the batch is
    all-or-nothing (research R3).
  - `accountNoticeStmt(db, { at, kind, callsign, actor, reason })`: the text
    `"<CALL>'s account was <suspended|restored|deleted> <actorPhrase>: <reason>"`, with the reason
    cut so the whole text is at most 300 characters.

  Extend T002's test file with unit tests for each of `runGuarded`'s refusals (organiser, and each
  status) and for `accountNoticeStmt`'s text and 300-character limit.

**Checkpoint**: the migration applies, the guard is proven on D1, and the existing tests pass.

## Phase 3: User Story 1 - An organiser sees everyone who has registered (P1) 🎯 MVP

**Goal**: an organiser can list, search and filter every account in the site.

**Independent Test**: with active, suspended and deleted accounts, an organiser opens Accounts.
They see every account with the right status and dates, search and filter narrow the list, and a
non-organiser gets "not available" (quickstart §1).

### Tests for User Story 1

- [X] T008 [P] [US1] Write failing Workers tests in `apps/worker/test/organisers/accounts.test.ts`,
  using `registerAs`, `client` and `T0` from `../client.js` and the `organiser()` helper pattern
  from `organisers.test.ts`, for `GET /api/v1/organiser/accounts` (contracts/http.md):
  - 60 accounts across the three statuses come back 50 then 10 (`page=2`), newest `created_at`
    first, ties by callsign, `pageSize: 50`, `total` right;
  - `q=G4A` matches callsigns containing it, case ignored (`q=g4a` too);
  - `q` set to an account's approved alias returns that account with `matchedAlias` set, and a
    revoked alias doesn't match;
  - `status=suspended` filters, and `counts` and `total` respect `q` but ignore `status`;
  - `q` of 21 characters, `q=G4%`, `q=G4_` and `status=gone` each give 400 `VALIDATION_FAILED`
    with `field` `q` or `status`;
  - `page=0` and `page=x` give 400; a page past the end gives `accounts: []`;
  - `lastSeenAt` is the latest `sessions.last_seen_at` with a revoked session included, and `null`
    with no session rows;
  - `organiser` is true for organisers;
  - a signed-out request and a signed-in non-organiser each get 404 `NOT_FOUND`;
  - the response has `Cache-Control: no-store`;
  - with `countingDb`, the request makes at most 3 queries.
- [X] T009 [P] [US1] Write failing web tests in `apps/web/src/organiser/accounts.test.tsx`, following
  `apps/web/src/activity/members.test.tsx`'s API mocking, for `Accounts.tsx` (contracts/ui.md
  "Accounts list"):
  - the table caption, columns and status in words, and "not known" for a null last seen;
  - an alias match shows "(alias G4ABD)";
  - typing in "Callsign or alias" and pressing Search sets `?q=G4A` and refetches;
  - status links show counts and set `?status=`, and the current one has `aria-current`;
  - "Showing 51–100 of 217" with Previous and Next;
  - the no-match line with its clear link;
  - the loading status and the error summary with Retry;
  - each callsign links to `/organiser/accounts/<CALL>`.

### Implementation for User Story 1

- [X] T010 [US1] Create `apps/worker/src/entrants/accounts.ts` with
  `listAccounts(db, { q, status, page }, now)` (research R5):
  - one paged query: `players` with `EXISTS organisers`, `MAX(sessions.last_seen_at)`, and the
    matched alias. `q` matches `callsign LIKE '%' || ?q || '%'` or `EXISTS` an approved
    `player_aliases` row with `LIKE`;
  - `ORDER BY created_at DESC, callsign`, `LIMIT 50 OFFSET (page-1)*50`;
  - one counts query grouped by status, with `q` applied;
  - times as ISO via the existing `iso` helper used by `entrants/account.ts`.
- [X] T011 [US1] Create `apps/worker/src/http/routes/organiser-accounts.ts`:
  - `registerOrganiserAccountRoutes(router)` with
    `router.get('/organiser/accounts', list)`;
  - `list` calls `requireOrganiser`, then validates the query: `q` "trimmed and upper-cased; at
    most 20 characters of `A–Z 0–9 /`", `status` "`active`, `suspended` or `deleted`", `page`
    "whole number ≥ 1; default 1". Each failure is `codes.fail('VALIDATION_FAILED', …, { field })`;
  - `list` returns `jsonResponse(…, noStore)`.

  Register the routes from `registerOrganiserRoutes` in `apps/worker/src/http/routes/organiser.ts`.
  T008 passes.
- [X] T012 [P] [US1] Create `apps/web/src/organiser/accounts-api.ts`: the response types from
  contracts/http.md (`AccountsList`, `AccountRow`, `AccountDetail`, `AccountAction`) and
  `fetchAccounts({ q, status, page })` using `api` from `../lib/site.js`.
- [X] T013 [US1] Create `apps/web/src/organiser/Accounts.tsx` per contracts/ui.md "Accounts list",
  reading and writing the query string as Activity's pages do. Use existing classes and tokens only;
  no inline style. T009 passes.
- [X] T014 [US1] Wire the page in:
  - in `apps/web/src/App.tsx`, `const Accounts = lazy(() => import('./organiser/Accounts.js'))`, a
    `case '/organiser/accounts'` with `LazyRoute`, and the title "Accounts" in the titles map;
  - in `apps/web/src/pages/Organiser.tsx`, a half-width "Accounts" card beside the Activity card,
    with the line "Everyone who has registered, and suspending or deleting an account." and a
    `Link` "Open accounts".

  Extend `apps/web/src/organiser/organiser.test.tsx` to assert the card and its link.

**Checkpoint**: US1 works on its own: list, search, filter and paging, for organisers only.

## Phase 4: User Story 2 - An organiser looks at one member (P1)

**Goal**: each account has a page showing its sign-in, aliases, entries, uploads and history,
without secrets.

**Independent Test**: open an account with entries, aliases and uploads, and compare it with
`entrants show` (quickstart §2).

### Tests for User Story 2

- [X] T015 [P] [US2] Add failing tests to `apps/worker/test/organisers/accounts.test.ts` for
  `GET /api/v1/organiser/accounts/:callsign`:
  - an unknown callsign gives 404; `g4abc` finds G4ABC;
  - `account` fields, with `liveSessions` counting only sessions that aren't revoked or expired;
  - `aliases` and `aliasRequests` (latest 50) as `accountView` gives them;
  - `entries` equals `entrySummaries` for the player;
  - `uploads` has the latest 50 `imports` rows with the fields in contracts/http.md;
  - `history` holds only the six R6 actions for this target, latest 50, newest first, with
    `by` set to the callsign, `"command line"` or `"member"`;
  - `deletion`: `rescored` lists open, closed and judging contests with a live entry, `withdrawn`
    lists draft ones, `kept` lists final ones, and a withdrawn entry is in none;
  - `actions` for an active, suspended, deleted, own and other-organiser account, with the `why`
    values from contracts/http.md;
  - a secrets test: seed an access key, a recovery code, a session, a QRZ link with `key_tail` and
    `sealed_key`, and a contact, then assert the raw response text contains none of their
    verifier, token hash, key or contact values;
  - with `countingDb`, at most 12 queries.
- [X] T016 [P] [US2] Write failing web tests in `apps/web/src/organiser/account.test.tsx` for
  `Account.tsx`, the sections only (contracts/ui.md "One account"):
  - the title with status and Organiser in words;
  - each section's content and its empty line ("No uploads.");
  - history wording ("Suspended by M0XYZ", "Deleted by the member", "Recovery code issued from
    the command line");
  - entries linked to the public contest page, each with its group, declarations and status;
  - "Back to accounts" keeps the list's query.

### Implementation for User Story 2

- [X] T017 [US2] Add `accountDetail(db, callsign, viewer: { playerId }, now)` to
  `apps/worker/src/entrants/accounts.ts` (research R6, R7):
  - parallel queries selecting named columns only, with `entrySummaries` from
    `../entries/store.js`;
  - history from `audit_log WHERE target = ?1 AND action IN (…) ORDER BY at DESC, id DESC LIMIT 50`;
  - `deletion` built from the same contest-status conditions as `deleteAccountStmts`;
  - `actions` computed from status, `you` and `organiser`.

  It returns `null` for an unknown callsign.
- [X] T018 [US2] Add `router.get('/organiser/accounts/:callsign', one)` to
  `apps/worker/src/http/routes/organiser-accounts.ts`: `requireOrganiser`, then
  `decodeURIComponent` and upper-case the callsign, then `accountDetail`, with 404 when it returns
  `null` and `noStore` otherwise. T015 passes.
- [X] T019 [US2] Add `fetchAccount(callsign)` to `apps/web/src/organiser/accounts-api.ts`. Create
  `apps/web/src/organiser/Account.tsx` with the sections from contracts/ui.md. The Actions section
  is a placeholder that US4, US5 and US3 fill. Add a lazy route for `/organiser/accounts/:callsign`
  in `apps/web/src/App.tsx`, using `matchPath` as `orgContest` does, titled "<CALL>, Accounts".
  T016 passes.

**Checkpoint**: US1 and US2 work; still read-only.

## Phase 5: User Story 4 - An organiser deletes an account and its data (P1)

**Goal**: an organiser deletes an account from its page, with the same effect as
`entrants delete`.

**Independent Test**: delete accounts with open-contest and final-contest entries. Rows match the
command line's, the open contest rescores, final results are unchanged, and the callsign stays
reserved (quickstart §5).

### Tests for User Story 4

- [X] T020 [P] [US4] Add failing Workers tests to `apps/worker/test/organisers/accounts.test.ts`
  for `POST /api/v1/organiser/accounts/:callsign/delete`:
  - success returns `{ callsign, status: 'deleted', rescored: [...] }`, with an `entrant.delete`
    audit row (actor `organiser:M0AAA`, reason) and an `entrant.delete` notice reading
    "G4ABC's account was deleted by M0AAA: <reason>";
  - `notifyOrganisers` sends "Worked All: an account changed" to each organiser with an address,
    using the `mailer()` fake from `organisers.test.ts`;
  - `confirm` missing or wrong gives 400 with `field: 'confirm'`; a missing reason gives 400 with
    `field: 'reason'`;
  - an already-deleted account gives 409 `already_deleted`;
  - a cross-origin request is refused;
  - registering G4ABC afterwards is refused;
  - a **parity test (SC-003)**: build two identical accounts (aliases, an alias request, an entry
    in an open contest and one in a final contest, a session, an avatar, a Bingo card, a QRZ link
    and records, activity). Delete one through the site and the other through `deleteAccount`
    called as `entrants delete` does. For every table touched by `deleteAccountStmts`, compare the
    rows, mapping one player id to the other. They must be identical apart from the audit `actor`
    and the notice row.
- [X] T021 [P] [US4] Add failing tests to `scripts/entrants/entrants.test.ts` for
  `entrants delete`: output and exit codes unchanged, plus one `entrant.delete` notice reading
  "… deleted from the command line: <reason>". Deleting an organiser's account still works (no
  guard).
- [X] T022 [P] [US4] Add failing web tests to `apps/web/src/organiser/account.test.tsx` for the
  delete dialog:
  - the wording from contracts/ui.md "Delete dialog", with `rescored`, `withdrawn` and `kept`
    lines shown only when non-empty;
  - the typed callsign is case-insensitive;
  - a server refusal shows inside the dialog;
  - on success the page refetches, shows the deleted state with the recovery link to
    `/organiser#recovery`, and announces "G4ABC's account is deleted." in a live region.

### Implementation for User Story 4

- [X] T023 [US4] Add `deleteAccountAsOrganiser(db, { callsign, actor, reason, now, guard })` to
  `apps/worker/src/entrants/moderation.ts`:
  - look up the player (`not_found`, 404, if absent; `already_deleted` if deleted);
  - when `guard.on`, check first: `guard.viewerId === player.id` gives `self` ("This is your
    account. Delete it from your account page."); the player being an organiser gives
    `target_organiser`;
  - collect `rescored` contest ids as T017's preview does;
  - run `runGuarded(db, player, [...deleteAccountStmts(db, …), accountNoticeStmt(…, 'entrant.delete')], { refuseOrganiser: guard.on, statuses: ['active', 'suspended'] })`.
    The status precondition makes a second delete arriving at the same moment fail as a whole,
    with `already_deleted`, and write no second audit row, notice or email (FR-015). That applies
    on the command line too;
  - return `{ callsign, rescored }`.
- [X] T024 [US4] Add `router.post('/organiser/accounts/:callsign/delete', del)` to
  `apps/worker/src/http/routes/organiser-accounts.ts`. It runs `organiserWrite`, then
  `confirmOf(body, callsign)`, `reasonOf(body)` and `deleteAccountAsOrganiser(…, guard: { on: true, viewerId: o.playerId })`,
  then `notifyOrganisers(c.env, c.env.DB, c.now, 'Worked All: an account changed', text)`. T020
  passes.
- [X] T025 [US4] In `scripts/entrants/commands.ts`, `case 'delete'` calls
  `deleteAccountAsOrganiser(c.db, { …, actor: \`organiser:${c.actor}\`, guard: { on: false } })`
  in place of `deleteAccount`, with the same output and JSON. T021 passes.
- [X] T026 [US4] In `apps/web/src/organiser/Account.tsx`, add the Delete account `ConfirmDialog`
  (`danger`, `typed={callsign}`) and its text built from `deletion`, plus `deleteAccount(callsign, { confirm, reason })`
  in `accounts-api.ts`. Show the deleted state with its recovery link. T022 passes.

**Checkpoint**: the owner's request is met: organisers can see accounts and delete them, with
their data.

## Phase 6: User Story 5 - Organisers' own accounts are protected (P1)

**Goal**: nothing on the Accounts page can remove the organiser's own account or another
organiser's, or leave the site without an organiser.

**Independent Test**: the refusals in quickstart §4, including a direct request that bypasses
the page.

### Tests for User Story 5

- [X] T027 [P] [US5] Add failing Workers tests to `apps/worker/test/organisers/accounts.test.ts`:
  - deleting your own account gives 409 `self`, with nothing changed;
  - deleting another organiser's account gives 409 `target_organiser`, with nothing changed;
  - after `removeOrganiser`, the same delete succeeds;
  - **the race**: build the delete batch for G4ABC, call `addOrganiser` for G4ABC before running
    it (call `runGuarded` directly with the prepared statements), and assert it refuses and
    changes nothing;
  - **two deletes at once** (FR-015, the spec's "two organisers at once" edge case): M0AAA and
    M0BBB each delete G4ABC, the second batch prepared before the first runs (call
    `deleteAccountAsOrganiser` twice with `Promise.all`). Exactly one succeeds; the other is
    refused `already_deleted`. There is exactly one `entrant.delete` audit row, one notice and one
    email for G4ABC;
  - with two organisers, no combination of delete requests on the Accounts endpoints leaves zero
    organisers (SC-005). Loop over each actor and target pair.
- [X] T028 [P] [US5] Add failing web tests to `apps/web/src/organiser/account.test.tsx`: on your
  own account, and on another organiser's, no action buttons are rendered; the explanation text and
  its link (`/account`, `/organiser#organisers`) are shown, per contracts/ui.md "Actions section".

### Implementation for User Story 5

- [X] T029 [US5] In `apps/web/src/organiser/Account.tsx`, render the Actions section from
  `actions`. Where an action isn't allowed because of `self` or `target_organiser`, show the
  contracts/ui.md text with its link instead of the button. T027 already passes from T023; T028
  passes now.

## Phase 7: User Story 3 - An organiser suspends and restores an account (P2)

**Goal**: an organiser suspends an account, ending every session at once, and restores it later.

**Independent Test**: quickstart §3, plus the command-line check in §6.

### Tests for User Story 3

- [X] T030 [P] [US3] Add failing Workers tests to `apps/worker/test/organisers/accounts.test.ts`
  for `POST …/suspend` and `POST …/restore`:
  - suspend sets `suspended`, revokes every session (the member's next `/me` is refused), writes
    the audit row `entrant.suspend` and the notice, and sends the email;
  - restore sets `active`; the member signs in with their existing key; the audit row and notice
    `entrant.restore` are written;
  - each needs a reason (`field: 'reason'`);
  - refusals: `not_active` (suspending a suspended or deleted account), `not_suspended`,
    `already_deleted` (restore; its message names the recovery code), `self`, and
    `target_organiser` for suspend;
  - two suspends at once (`Promise.all`): one succeeds and the other is refused `not_active`, with
    exactly one audit row and one notice;
  - restoring a suspended organiser's account (suspended on the command line) succeeds in the site;
  - **an upload in progress** (R9): start an import of two batches, suspend, then send batch 2. It
    is refused and the import stays `receiving`. Do the same with a delete in place of the suspend.
- [X] T031 [P] [US3] Add failing tests to `scripts/entrants/entrants.test.ts`: `entrants suspend`
  and `entrants restore` keep their output, JSON and exit codes, and each writes its notice "… from
  the command line: <reason>". Suspending an organiser still works (no guard).
- [X] T032 [P] [US3] Add a failing test to `scripts/entrants/recovery.test.ts`: `recovery issue`
  on a deleted account writes an `entrant.restore` notice. On an active account it writes none.
- [X] T033 [P] [US3] Add failing web tests to `apps/web/src/organiser/account.test.tsx`: the
  Suspend and Restore dialogs' wording (contracts/ui.md), a reason required, and refetch after
  success.

### Implementation for User Story 3

- [X] T034 [US3] Add `suspendAccount` and `restoreAccount` to `apps/worker/src/entrants/moderation.ts`,
  moving the SQL from `scripts/entrants/commands.ts`'s `suspend` and `restore` cases:
  - suspend: `runGuarded(db, player, [UPDATE players SET status = 'suspended' …, auth.revokeAllSessionsStatement(db, id, now), bumpPlayerContestsStmt(…), audit 'entrant.suspend', accountNoticeStmt(…)], { refuseOrganiser: guard.on, statuses: ['active'] })`;
  - restore: the same statements for `active` and `entrant.restore`, with
    `{ refuseOrganiser: false, statuses: ['suspended'] }`. Restoring an organiser's suspended
    account is allowed in the site, because it can only add organisers back (data-model.md);
  - both: when `guard.on`, refuse `self` before the batch, as T023 does;
  - the statements carry no conditions of their own. The T007 precondition aborts the whole batch
    when the status has changed, and `runGuarded` gives `not_active`, `not_suspended` or
    `already_deleted`.
- [X] T035 [US3] Add the `suspend` and `restore` routes to
  `apps/worker/src/http/routes/organiser-accounts.ts`, as T024 does but without `confirmOf`.
  T030 passes.
- [X] T036 [US3] In `scripts/entrants/commands.ts`, the `suspend` and `restore` cases call the
  services with `guard: { on: false }`, keeping their messages and JSON. In
  `apps/worker/src/entrants/recovery.ts`, add `accountNoticeStmt(…, 'entrant.restore')` to the batch
  when `restored`. T031 and T032 pass.
- [X] T037 [US3] In `apps/web/src/organiser/Account.tsx` and `accounts-api.ts`, add the Suspend and
  Restore dialogs and `suspendAccount` and `restoreAccount` calls. T033 passes.

## Phase 8: Polish and cross-cutting

- [X] T038 [P] Create `tests/e2e/accounts.spec.ts` with the helpers in `tests/e2e/helpers.ts` (the
  organiser CLI runner and sign-in helpers), covering quickstart §1–§5 end to end:
  - list and search, then open G4ABC;
  - suspend, and check G4ABC's other browser context is signed out; restore;
  - the refused actions on your own account and on another organiser's;
  - delete, and check registration is refused;
  - axe, target size and no horizontal overflow at 320 px on both pages, in light and dark themes,
    as `tests/e2e/activity.spec.ts` does.
- [X] T039 [P] Write `docs/decisions/0042-organisers-moderate-accounts.md` in the existing ADRs'
  format:
  - context: 024's scope, and the owner's request of 2026-12-23;
  - decision: Accounts in the site, one service for the site and the CLI, the guard inside the
    batch (with T002's measured result);
  - consequences, including research R11's open question about the last organiser deleting their
    own account.
- [X] T040 [P] Update `docs/OPERATIONS.md`: beside the `entrants suspend|restore|delete` commands,
  name the organiser site's Accounts page as the alternative and note the new notices. Update
  `docs/TRACEABILITY.md` with 038's FR-001–FR-017 and SC-001–SC-007 mapped to the tests above.
- [X] T041 Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` in the
  worktree. Record in plan.md's Performance Goals the main chunk's size before and after, and the
  new chunks' sizes, as 037 did. The main chunk must grow by at most 1 KB.

  Measure SC-007:
  - with `npm run dev`, seed 5,000 accounts into the local database with a throwaway script in the
    scratchpad (not committed): players with sessions, 200 with aliases, 50 suspended and 50
    deleted;
  - time `GET /api/v1/organiser/accounts` five times each for: no filter, `q=G4`, an alias match,
    and `status=deleted`, page 1;
  - time the Accounts page's first render in the browser;
  - record the medians, and the Worker's CPU time from the dev log, in plan.md's Performance Goals.

  The page must show its first page in under 2 seconds and each request must stay within 10 ms of
  CPU. If either fails, fix it before T042: an index on `players (created_at)`, or a
  `player_aliases (callsign)` lookup in place of the `LIKE` scan, in migration 0024.
- [X] T042 Run `npm run test:e2e`. Then walk quickstart §1–§6 against `npm run dev` and fix any
  difference between it and the contracts. Update the spec or contracts wherever the built
  behaviour deliberately differs (constitution: artifacts reflect the implementation).
- [X] T043 Ask the owner before each step: push the branch, open the PR (body ending with the
  Claude Code line), and merge. Merging deploys and applies migration 0024, so take
  `npm run admin -- backup` first. After the deploy, open Accounts on the live site without
  changing any account.
  - Done 2026-12-23: PR #53 merged as 9cee180 and deployed (build 9cee180-202612231746); 0024
    applied. The owner chose an unencrypted backup, taken before the merge. Checked live while
    signed out: the page loads and the API answers 404. The owner opens Accounts signed in.

## Dependencies

```text
T001 → T002 → T007 ─┐
       T003 → T004 ─┼─→ US1 (T008–T014) → US2 (T015–T019) → US4 (T020–T026) → US5 (T027–T029)
       T005, T006 ──┘                                    └──────────────→ US3 (T030–T037)
                                                         US3, US5 → Polish (T038–T043)
```

- T007 needs T002 (the error text), T005 (`refuse` reasons, `actorPhrase`) and T006.
- US4's service (T023) uses T017's preview conditions; US3's (T034) uses only Phase 2.
- US3 can start once US2 is done, in parallel with US4 and US5, if `Account.tsx` edits are merged
  with care (T026, T029 and T037 all edit it; do them one at a time).
- T025 and T036 both edit `scripts/entrants/commands.ts`: one at a time.

## Parallel examples

- **Phase 2**: T003, T005 and T006 together, after T002 is running.
- **US1**: T008 (worker tests) and T009 (web tests) together, then T010/T011 alongside T012/T013.
- **US2**: T015 and T016 together.
- **US4**: T020, T021 and T022 together.
- **US3**: T030, T031, T032 and T033 together.
- **Polish**: T038, T039 and T040 together.

## Implementation strategy

- **MVP**: Phases 1–3 (US1). Organisers can see who has registered, which answers the first half
  of the owner's request on its own.
- **Owner's full request**: add US2, US4 and US5. Organisers can open an account and delete it
  with its data, safely. This is the smallest set worth deploying, because deletion without the
  safeguards must not ship.
- **Complete**: add US3 (suspend and restore), then Polish. US3 is P2, but it's small and moves the
  command line's suspend onto the shared service, so ship it in the same release unless time is
  short.
