# Tasks: Switching the primary callsign to an alias

**Input**: Design documents from `specs/040-primary-callsign-switch/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md,
contracts/kit-auth.md, contracts/cli.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Tests use synthetic callsigns (2E0WHQ and M9WHQ as in the spec, M0XYZ and
G4XYZ for lists, M0TST for other entrants) and the existing helpers in `apps/worker/test/`.

**Two repositories**:

- `radio-kit` (`L:\Projects\Radio\SDARC\radio-kit`), Phase 2a: release v0.12.0. Only the owner
  pushes the tag.
- Worked All, everything else, on branch `040-primary-callsign-switch`, after the tag exists.

**Order**:

1. Phase 2 blocks every story: the kit tag, `kit:switch`, migration 0026 and the shared helpers.
2. US1 (entrant switch) is the MVP. US2 reuses its switch module.
3. US3 needs the switch (US1) to test against, but its parts are independent of each other.
4. US4 needs only Phase 2.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task).
- **[Story]**: US1 to US4, from spec.md.

## Phase 1: Setup

- [X] T001 Check `git status` is clean in Worked All on `040-primary-callsign-switch`, rebased onto
  `main`, and clean in `radio-kit` on its default branch at v0.11.1 (`git describe --tags`).
- [X] T002 [P] Check numbering: `ls migrations`, `ls docs/decisions`, `git branch -a` and
  `gh pr list`. If anything has taken `0026_*` or ADR-0043, use the next free numbers here, in
  plan.md and in data-model.md. `npm run check:migrations` must pass later.

## Phase 2: Foundational (blocks every story)

### 2a. radio-kit v0.12.0 (contract kit-auth.md, research R1)

- [X] T003 In `radio-kit/src/auth/auth.test.ts` (the existing auth tests), write failing tests:
  - with `signInWithAliases: true`, login and recovery under an approved alias succeed, and the
    session's principal has `callsign` = the primary and `aliases` = the approved aliases;
  - a revoked alias, an unknown callsign and a wrong key give the identical `INVALID_CREDENTIALS`
    (login) or `RECOVERY_INVALID` (recovery) response;
  - with the flag off or missing, an approved alias fails as today;
  - registration still refuses a callsign held as an approved alias;
  - audit facts for an alias login carry the primary.
- [X] T004 In `radio-kit/src/auth/auth.ts`:
  - add `signInWithAliases?: boolean` to `AuthPolicy` (default false);
  - when on, `SELECT_LIVE_KEY` and the recovery query match `p.callsign = ?1 OR p.id = (SELECT
    player_id FROM player_aliases WHERE callsign = ?1 AND status = 'approved')` and return `p.id`
    and `p.callsign`;
  - change `newSessionStatement` and `principalFor` to take the player id; registration resolves
    the new player's id after its insert;
  - audit facts use the primary.
  T003 passes; the kit's other tests still pass.
- [X] T005 In `radio-kit`: bump `package.json` to 0.12.0, add a `CHANGELOG.md` entry for v0.12.0
  (the flag, default off; sessions and principals by player id), and document the flag where
  `AuthPolicy` is described in `README.md`.
- [X] T006 In `radio-kit`: run `npm run release:check`. Commit, push, and ask the owner to push
  tag `v0.12.0` (ADR-0020). Wait for the tag before T007.
  Done 2026-12-24: `release:check` passed (626 tests); m1dst/radio-kit#14 merged (9f52429) and
  tag `v0.12.0` pushed with the owner's approval.

### 2b. Worked All adopts the kit, and the migration

- [X] T007 In Worked All: `npm run kit:switch -- --tag v0.12.0`, then `npm run check:kit-pin`,
  `npm run typecheck` and `npm test`. Everything passes with the flag still off.
- [X] T008 [P] Write failing `apps/worker/test/migration-0026.test.ts`:
  - `player_identity` has one row per existing player, with `fingerprint_callsign` = that
    player's `players.callsign` and `primary_changed_at` NULL; it checks the callsign's length and
    goes with the player;
  - `account_notices` exists and rejects a `kind` other than `'primary-switched'`, a `reason` of 0
    or 301 characters and a `detail_json` over 200 characters;
  - it adds no rows to existing tables (no `rescore_requests`, no `changelog_entries`), so a
    restore of an older backup still verifies (research R6).
- [X] T009 Write `migrations/0026_primary_callsign.sql` per data-model.md, with the header comment
  and a rollback note ("forward-only; reverting the code leaves these tables unused"):
  - `player_identity (player_id INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
    fingerprint_callsign TEXT NOT NULL CHECK (length(fingerprint_callsign) BETWEEN 3 AND 20),
    primary_changed_at INTEGER)`, backfilled `SELECT id, callsign FROM players`;
  - `account_notices (player_id INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('primary-switched')), detail_json TEXT NOT NULL CHECK
    (length(detail_json) <= 200), reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
    at INTEGER NOT NULL)`.
  Add both tables to `TABLES` in `apps/worker/test/helpers.ts`. T008 passes;
  `npm run check:migrations` passes; the backup and restore node tests pass.
- [X] T010 [P] Write failing tests, then add `accountCallsigns(db, playerId)` in
  `apps/worker/src/entrants/callsigns.ts` [new]: returns `{primary, approved: string[] (sorted),
  held: string[]}`, where `held` is every callsign the account has had (primary, `player_aliases`
  of any status, `alias_requests`). Also `resolveAccount(db, callsign)`: the player for a primary
  or an approved alias, or null. Tests in `apps/worker/test/account-callsigns.test.ts`.
- [X] T011 Use `resolveAccount` in `findAccount` (`apps/worker/src/entrants/moderation.ts:39-44`)
  and `accountDetail` (`apps/worker/src/entrants/accounts.ts:133-136`), so organiser account
  routes and the CLI find an account under an approved alias. Extend
  `apps/worker/test/organisers/accounts.test.ts` first (where the organiser account routes are
  tested). Done: `resolveAccount` also returns `createdAt`, so the account page stays within its
  12-query budget.
- [X] T012 [P] Add `'entrant.primary'` to the audit actions in `apps/worker/src/refdata/audit.ts`
  and to `HISTORY_ACTIONS` in `apps/worker/src/entrants/accounts.ts`.

**Checkpoint**: the kit is on v0.12.0, migration 0026 is in, accounts resolve by alias.

## Phase 3: User Story 1 - An entrant shows their new callsign (P1) MVP

**Goal**: an entrant makes an approved alias their primary from the account page.

**Independent test**: register 2E0WHQ, approve M9WHQ, switch from the account page; boards, entrant
page, account page and organiser account page show M9WHQ; 2E0WHQ is an approved alias.

- [X] T013 [P] [US1] Write failing `apps/worker/test/primary-switch.test.ts` for `switchPrimary`:
  - success: `players.callsign` = M9WHQ, a `player_aliases` row 2E0WHQ `approved`, M9WHQ no longer
    an alias; an `alias_requests` row for 2E0WHQ `approved` with reason "Primary callsign switched
    to M9WHQ"; an audit row `entrant.primary` with actor `entrant:<id>`, target `2E0WHQ`,
    `detail_json {"player", "from", "to"}`; one `entrant` re-score request per open, closed or
    judging contest entered (cause `alias`); the player's contests' `scores_version` bumped;
    `player_identity` row present with `fingerprint_callsign` 2E0WHQ and `primary_changed_at` = now;
  - a revoked `player_aliases` row holding the old primary is removed first and the switch works;
  - refused with nothing changed: a requested, rejected, withdrawn or revoked alias, another
    account's alias, a deleted account (`NOT_AN_APPROVED_ALIAS` or 404);
  - FR-017: when `players.callsign` is no longer the expected old primary at batch time, the batch
    refuses (`PRIMARY_CHANGED`) and nothing is written;
  - FR-016: an entrant switch within 86,400 s of `primary_changed_at` is refused
    (`SWITCH_TOO_SOON`, with the time it is allowed again); at 86,400 s it is allowed; an organiser
    switch is never refused for time;
  - switching back restores the original state (apart from history rows);
  - no log line contains a key, token or cookie.
- [X] T014 [US1] Implement `switchPrimary(db, {playerId, to, actor, reason, now, by: 'entrant' |
  'organiser'})` in `apps/worker/src/entrants/primary.ts` [new]: one `db.batch` led by a
  precondition statement in the `preconditionStmt` / `runGuarded` style of
  `apps/worker/src/entrants/moderation.ts:47-90`, then the steps in research R3 in this order:
  `INSERT OR IGNORE` into `player_identity` from the old primary; delete a revoked alias row for the
  old primary; `UPDATE player_aliases SET callsign = old`; `UPDATE players SET callsign = new,
  updated_at = now`; set `primary_changed_at`; the `alias_requests` row; the audit row;
  `playerRescoreStmt(db, playerId, 'alias', now)`; `bumpPlayerContestsStmt`. At most 12
  statements. Map refusals to the error codes in contracts/api.md. T013 passes.
- [X] T015 [US1] Add `POST /me/primary` in `apps/worker/src/http/routes/me.ts` (pattern of
  `postAlias`: `assertSameOrigin`, `auth.requireSession`, `readJson`, `consumeLimit(LIMITS.entrantWrite)`),
  body `{callsign}`, response `{callsign, aliases}`. Tests in `apps/worker/test/primary-switch.test.ts`
  cover the route: origin refused, signed out 401, success, and each error code.
- [X] T016 [P] [US1] Write failing tests in `apps/web/src/pages/account.test.tsx`: each approved
  alias has "Make this my main callsign"; requested and revoked aliases have none; the
  confirmation names both callsigns and says the old one stays and still signs in, published
  results keep their callsign, and when they can switch again; confirming posts `/me/primary` and
  shows the new primary; `SWITCH_TOO_SOON` disables the buttons with the time.
- [X] T017 [US1] Implement the control and confirmation in `apps/web/src/pages/Account.tsx`
  ("Your other callsigns"), reusing the existing confirm dialog pattern, at phone and desktop
  widths. T016 passes.

Done notes: `switchPrimary` is 10 statements and returns `{from, to, contests}`. `GET /me` gained
`switchAllowedAt` (contracts/api.md) so the page can disable the buttons before a refusal.

**Checkpoint**: an entrant can switch; the MVP works.

## Phase 4: User Story 2 - An organiser switches it for an entrant (P1)

**Goal**: an organiser switches an entrant's primary from the organiser account page or the CLI,
with a reason; the entrant is told.

**Independent test**: as an organiser, switch an entrant's primary with a reason; the entrant sees
a notice; the audit trail records the organiser and the reason.

- [X] T018 [P] [US2] Extend `apps/worker/test/primary-switch.test.ts`: an organiser switch through
  `POST /organiser/accounts/:callsign/primary` (`:callsign` may be the primary or an approved
  alias) with `{callsign, reason}` succeeds with actor `organiser:<CALL>` and the reason in the
  audit row; refused without a reason (`REASON_REQUIRED`) or with one over 300 characters; works on
  a suspended account; 404 on a deleted one; non-organisers refused; other organisers notified as
  for suspend; an `account_notices` row is upserted with `kind 'primary-switched'`, `detail_json
  {"from","to"}` and the reason; an entrant's own switch writes no notice.
- [X] T019 [US2] Add the route in `apps/worker/src/http/routes/organiser-accounts.ts` with
  `organiserWrite` and `reasonOf` (`apps/worker/src/organisers/guard.ts`), calling `switchPrimary`
  with `by: 'organiser'`, and `notifyOrganisers` as `change(...)` does. Extend `switchPrimary` to
  upsert the account notice for organiser switches. T018 passes.
- [X] T020 [P] [US2] Write failing tests in `apps/worker/test/account.test.ts`: `GET /me` returns
  `notice: {kind, from, to, reason, at}` or `null`; `POST /me/notices/dismiss` deletes it (204,
  origin and session checked).
- [X] T021 [US2] Implement the notice in `apps/worker/src/entrants/account.ts` (account view) and
  `POST /me/notices/dismiss` in `apps/worker/src/http/routes/me.ts`. T020 passes.
- [X] T022 [P] [US2] Write failing tests in `apps/web/src/pages/account.test.tsx` (the notice shows
  "An organiser changed your main callsign from 2E0WHQ to M9WHQ: <reason>. Sign in with either."
  and dismisses) and `apps/web/src/organiser/account.test.tsx` ("Make main callsign" beside each
  approved alias, a required reason, success shows the new primary).
- [X] T023 [US2] Implement the notice in `apps/web/src/pages/Account.tsx` and the action in
  `apps/web/src/organiser/Account.tsx` (with `apps/web/src/organiser/accounts-api.ts`), using the
  confirm-with-reason pattern of suspend and restore (`apps/web/src/organiser/ConfirmDialog.tsx`).
  T022 passes.
- [X] T024 [P] [US2] Write failing tests in `scripts/entrants/aliases.test.ts` for `npm run admin --
  aliases primary <ACCOUNT> <CALLSIGN> --reason "…"` per contracts/cli.md: the output lines, `--json`
  `{from, to, contests}`, exit 2 without a reason, for an unknown account or a non-approved alias,
  exit 1 when the account changed at the same moment; and that `entrants show` finds an account
  under an approved alias and shows when the primary last changed (`scripts/entrants/entrants.test.ts`).
- [X] T025 [US2] Implement the subcommand in `scripts/entrants/commands.ts` (the `aliases` switch,
  calling `switchPrimary` with `by: 'organiser'`) and the `entrants show` change; list it in
  `scripts/admin/help.ts`. T024 passes.

Done notes: a missing or long reason answers `VALIDATION_FAILED` (field `reason`), as suspend and
restore do, not `REASON_REQUIRED`; `POST /me/notices/dismiss` answers `200 {ok: true}` like the
avatar notice (the browser client expects a JSON body). contracts/api.md says both. Other
organisers are told by email (`notifyOrganisers`); `organiser_notices` only admits its listed
kinds, and widening it would rebuild the table. The T020 tests are in `primary-switch.test.ts`.

**Checkpoint**: organisers can switch from the site and the CLI; entrants are told.

## Phase 5: User Story 3 - Nothing breaks for the entrant after a switch (P1)

**Goal**: sessions, sign-in, remembered sign-in, QRZ, links, history and re-uploads all keep
working.

**Independent test**: quickstart.md Local step 5.

### Sign-in (FR-010, FR-011)

- [X] T026 [P] [US3] Write failing `apps/worker/test/alias-sign-in.test.ts`: after a switch, the
  existing session still works and `/auth/me` shows M9WHQ; `POST /auth/login` with 2E0WHQ and with
  M9WHQ and the same key both succeed with principal callsign M9WHQ; a revoked alias, an unknown
  callsign and a wrong key give the identical response; organiser-approved recovery accepts an
  approved alias.
- [X] T027 [US3] Set `signInWithAliases: true` in the `createAuth` policy in
  `apps/worker/src/identity.ts`. T026 passes.
- [X] T028 [P] [US3] Write a failing test in `apps/web/src/lib/app-state.test.tsx` (create it if
  missing): with a remembered key saved under 2E0WHQ and a principal M9WHQ, the store is relabelled
  to M9WHQ with the same key; nothing changes when they match.
- [X] T029 [US3] Relabel the remembered key in `apps/web/src/lib/app-state.tsx` once a principal is
  known (research R2). T028 passes.

### Re-uploads (FR-018, research R4)

- [X] T030 [P] [US3] Write failing `apps/worker/test/fingerprint-switch.test.ts`: upload a log whose
  records have no station callsign or operator as 2E0WHQ; switch to M9WHQ; upload the same log
  again in merge mode: the contact count and every total are unchanged; the stored `station_call`
  of newly stored assumed records is M9WHQ; a record naming 2E0WHQ as `STATION_CALLSIGN` still
  matches its stored copy; an account that never switched gets the same fingerprints as before 040.
- [X] T031 [US3] In `apps/worker/src/scoring/checks.ts` (and `scoring/store.ts` where the player is
  loaded), for station source `assumed`, compute the fingerprint from
  `baseCallsign(player_identity.fingerprint_callsign ?? players.callsign)` while keeping
  `station_call` = the current primary. Add `fingerprintCallsign` to the principal in
  `apps/worker/src/identity.ts` (`publicPrincipal`). T030 passes.
- [X] T032 [US3] Use `principal.fingerprintCallsign` for assumed records in
  `apps/web/src/pages/Upload.tsx` (QRZ logid pairs), `apps/web/src/upload/preview.ts` and
  `apps/web/src/playground/score.ts`, with tests beside each that the browser's fingerprint equals
  the server's for a switched account.

### QRZ keys on the device (FR-012, research R10)

- [X] T033 [P] [US3] Write failing tests beside `apps/web/src/upload/qrz/device-keys.ts`: a key
  saved as `wa.qrz.2E0WHQ.<link>` is found for player id N after a switch to M9WHQ, copied to
  `wa.qrz.N.<link>` and the old entry removed; new keys are saved under the player id;
  `forgetQrzKeys` still clears them.
- [X] T034 [US3] Key device keys by player id with migration on read in
  `apps/web/src/upload/qrz/device-keys.ts`, and pass the player id from
  `apps/web/src/pages/Account.tsx` and `apps/web/src/pages/Upload.tsx`. T033 passes.

### Links under the old callsign (FR-013, research R7)

- [X] T035 [P] [US3] Write failing tests in `apps/worker/test/` (beside the existing public entrant
  and avatar tests): `GET /contests/:id/entrants/2E0WHQ` after a switch returns `200 {"redirect":
  "M9WHQ"}` with `Cache-Control: no-store`; under M9WHQ it returns the page; a revoked or unknown
  callsign is 404; `GET /avatars/2E0WHQ` serves M9WHQ's picture; wrapped's ETag changes after a
  switch.
- [X] T036 [US3] Resolve aliases in `apps/worker/src/public/entrant.ts` (return `{redirect}`, as
  `apps/worker/src/wrapped/view.ts:48-65` does), in `apps/worker/src/http/routes/avatars.ts`, and
  add the callsign to wrapped's ETag in `apps/worker/src/wrapped/view.ts`. T035 passes.
- [X] T037 [US3] In `apps/web/src/pages/Entrant.tsx`, follow `{redirect}` with
  `navigate(…, {replace: true})` as `apps/web/src/wrapped/Story.tsx:42` does; test in
  `apps/web/src/pages/entrant.test.tsx`.

### History, export and published results (FR-007, FR-014, research R9, R11)

- [X] T038 [P] [US3] Write failing tests in `apps/worker/test/account.test.ts`: after a switch, the
  organiser account history and `GET /me/export` include rows targeted at 2E0WHQ from before the
  switch (including `${contest}:2E0WHQ` entry targets); for a callsign the account held but that
  another account now holds, only alias actions or rows whose `detail_json` names the player are
  included.
- [X] T039 [US3] Match audit targets under `accountCallsigns(...).held` with the rule above in
  `apps/worker/src/entrants/accounts.ts:175-179` and `apps/worker/src/entrants/export.ts:24-25`.
  T038 passes.
- [X] T040 [P] [US3] Write a failing test beside the public results tests: for a contest finalised
  before a switch, `GET /contests/:id/results` shows the old callsign in result rows, awards,
  certificates and adjustments alike; nothing in `result_rows`, `award_results`,
  `fun_award_results` or `certificates` changes.
- [X] T041 [US3] In `apps/worker/src/public/results.ts:86-90`, take an adjustment's callsign from
  the same revision's `result_rows` row for the player, falling back to `players.callsign`. T040
  passes.

Done notes:
- `fingerprintCallsign` is on `GET /scoring/bootstrap` and `GET /me`, not the principal (the kit's
  `publicPrincipal` has no database read); contracts/api.md says so.
- The re-run plan (`rerun/plan.ts`) also passes it, as it matches stored contacts by fingerprint.
- The playground needs no change: it scores typed-in logs with no account to match.
- The browser's rule is one helper, `apps/web/src/upload/fingerprint.ts`, tested against the
  server's value.
- QRZ device keys are kept under the registered callsign, not the player id (research R10 note).
- The T038 tests are in `held-history.test.ts`, the T035 tests in `alias-links.test.ts`, and the
  T040 test in `public/results-switch.test.ts`. The matching rule is `heldAuditMatch` in
  `entrants/callsigns.ts`, inside the existing query, so the account page stays within 12 queries.

**Checkpoint**: a switch breaks nothing the entrant relies on.

## Phase 6: User Story 4 - Eligibility follows the person (P2)

**Goal**: a list entry under any approved callsign counts; group order as the spec says.

**Independent test**: quickstart.md Local step 7.

- [X] T042 [P] [US4] Write failing `apps/worker/test/alias-lists.test.ts`:
  - after switching 2E0WHQ (on `members`) to M9WHQ (not listed), a re-score keeps the entrant
    eligible and in the same group (`entries.grp` unchanged);
  - M0XYZ (not listed) with approved alias G4XYZ (on `members`) counts as a member for `inList`
    and not for `notInList`, without any switch;
  - entering a contest with entries under two callsigns in different groups: the primary's group
    wins; with no primary entry, the alias first alphabetically; across lists, callsign order comes
    before list order;
  - shipped lists match aliases too;
  - after revoking G4XYZ and the re-score, M0XYZ is no longer a member;
  - a list change adding G4XYZ queues a re-score of M0XYZ's account (`rescore-scan`);
  - a requested or rejected alias's list entry does not count.
- [X] T043 [P] [US4] Extend the scoring equivalence test (`apps/worker/test/scoring-runner-equivalence.test.ts`
  or the rebuild tests beside `apps/worker/src/scoring/rebuild.ts`): with aliases on lists, a full
  rebuild equals incremental scoring, byte for byte.
- [X] T044 [US4] In `apps/worker/src/entries/context.ts`: `memberPeriodsSql` takes the player id
  and matches the primary or approved aliases; `listsFromRows` takes the primary and sorted
  approved aliases, filters shipped lists on the set, builds `lists` as the union, and picks the
  group by callsign order (primary, then aliases alphabetically), walking lists in the rule's order
  within each callsign (research R5).
- [X] T045 [US4] Pass the player to list resolution in every caller:
  `apps/worker/src/entries/service.ts` (entering, re-run eligibility), `apps/worker/src/http/routes/contests.ts`,
  `apps/worker/src/http/routes/scoring.ts`, `apps/worker/src/rerun/run.ts`,
  `apps/worker/src/scoring/snapshot.ts` (`:46`, `:118`), and `buildContext` in `context.ts`.
- [X] T046 [US4] In `apps/worker/src/scoring/rescore-scan.ts` (own-call branch near `:163`), also
  match entrants whose approved aliases are among the changed values. T042 and T043 pass.
- [X] T047 [US4] Write failing tests in `apps/worker/test/alias-lists-040.test.ts`, then add
  `queueAliasListRescore(db, now)` in `apps/worker/src/scoring/alias-lists-040.ts` [new] and call it
  in `runRefdataJobs` (`apps/worker/src/refdata/jobs.ts`) before `scoringDueAndSwitch` (research R6):
  - with no setting `scoring.alias-lists-040`, one batch writes, per contest with `status IN
    ('open', 'closed', 'judging')`, a `changelog_entries` row (kind `list`, text "Club lists now
    also count an entrant's approved other callsigns.", `detail_json {"version":"aliases@040"}`)
    and a `rescore_requests` row (kind `list`, `detail_json {"list":"aliases","revision":"040"}`,
    no `values`), and the setting; none for `draft` or `final` contests;
  - with the setting present it writes nothing, and costs one read;
  - draining the request appends "N entrants' totals changed." to that contest's changelog entry.

Done notes (US4):

- T042 and T043 are both in `alias-lists.test.ts`; T043's check is the last test there (upload,
  then a switch, a full rebuild equal to the stored results each time). The T047 tests are in
  `alias-lists-040.test.ts`.
- `heldInOrder(primary, aliases)` in `entries/context.ts` gives the callsign order; `listsFor` takes
  the entrant (`playerId`, `callsign`, `aliases`), and `listContext` takes that order.
- `scripts/admin/preview.ts` also calls the list functions and was updated; a log file's station
  has no account, so only its own callsign counts.
- Found during US4 and fixed in the polish phase (it predates 040): the Worker loaded only the lists
  a rule names with `inList` or `list`, so a `notInList` rule never saw its list and always passed.
  `listsUsed` (`packages/refdata/src/contest.ts`) and the entrant's list walk
  (`packages/refdata/src/entrant.ts`) now include `notInList`; a list named only by `notInList`
  never gives a group. Tested in `packages/refdata/test/unit/not-in-list.test.ts` and
  `apps/worker/test/not-in-list.test.ts`, and the T042 case now runs the full path. No preset uses
  `notInList`, so no stored score changes. A contest already registered with a QSO-level `notInList`
  picks up the list's version when it is next registered or amended.

**Checkpoint**: lists follow the person; the deploy re-score is shown publicly.

## Phase 7: Polish and cross-cutting

- [X] T048 [P] Write `docs/decisions/0043-approved-callsigns-are-one-identity.md`: an account's
  approved callsigns sign in and count on lists; the primary is the one shown; published results
  keep their callsign; why (licence upgrades); alternatives (primary-only lists, new accounts).
- [X] T049 [P] Write `tests/e2e/primary-callsign.spec.ts`: register, approve an alias, switch from
  the account page, check the board and entrant page within 60 s, sign out and in under the old
  callsign, open the old entrant link and land on the new one; an organiser switches back with a
  reason and the entrant sees the notice; axe on the account and organiser account pages; at phone
  and desktop widths.
- [X] T050 [P] Docs: `docs/OPERATIONS.md` (switching a primary, the CLI, what the entrant sees, the
  deploy re-score), a note on User Story 5 in `specs/004-entrants-and-entry/spec.md` that 040 adds
  the switch, alias sign-in and alias list matching, and FR-001 to FR-020 and SC-001 to SC-009 in
  `docs/TRACEABILITY.md` with their tests.
- [X] T051 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run bench`,
  `npm run format:check` and the e2e shards (`npm run test:e2e -- --shard=N/4`, on a free
  `WA_E2E_PORT`). Each must pass. Note any flaky test separately, rather than retrying it until it
  passes.
  - Done 2026-12-24: lint, typecheck, format, build and `npm test` (3,383 passed, 2 skipped) pass;
    the e2e shards pass (139 passed, 3 skipped). The first e2e run found three 040 problems, fixed
    in 28c15a3: the new spec left its contest open for other specs, `accounts.spec` matched the
    alias more than once, and the main chunk reached 110.7 KB (the account page now loads on its
    own; 100.8 KB). `npm run bench` fails on this machine, and fails the same way on `main` (7
    failures there, 6 here; the engine's `map500x3` is 6 ms against 4 ms on both), so it is the
    machine, not 040. CI does not run the bench. Earlier full runs (US3, US4) had a few tests time
    out under load that passed when rerun alone; none timed out in this run.
- [X] T052 Open the Worked All pull request, linking the spec, ADR-0043 and the kit release. Its
  description needs a Rollback section (plan.md). Ask the owner before merging, because merging
  deploys. After the deploy, run the live checks in quickstart.md and report what `doctor` shows.
  - Done 2026-12-24: PR #59 opened, CI green (validate, rehearse, e2e 1-4), merged with the owner's
    authorisation as 1960ab4, deployed. `doctor`: migrations all applied, scoring runner idle, site
    answering; its only cross is the version check, which compares against the last deploy made
    from this machine (deploys now come from CI). The one-off re-score ran at 13:30 UTC and set
    `scoring.alias-lists-040`; production had no open, closed or judging contests (one draft, one
    final), so it queued nothing and wrote no changelog entries, and there was nothing to rebuild.

## Dependencies

```text
Setup (T001-T002)
  └─ Phase 2a kit (T003-T006, owner pushes tag)
       └─ Phase 2b (T007-T012)
            ├─ US1 (T013-T017)  MVP
            │    ├─ US2 (T018-T025)   uses switchPrimary
            │    └─ US3 (T026-T041)   tests switch first; its sub-groups are independent
            └─ US4 (T042-T047)        needs only Phase 2
                 └─ Polish (T048-T052) after all stories
```

Within each story, tests come before the code that makes them pass.

## Parallel examples

- **Phase 2b**: T008 (migration test), T010 (callsign helpers) and T012 (audit action) together.
- **US1**: T013 (Worker tests) and T016 (web tests) together.
- **US2**: T018, T020, T022 and T024 together; then T019, T021, T023 and T025.
- **US3**: T026, T028, T030, T033, T035, T038 and T040 together, one per sub-group.
- **US4**: T042 and T043 together.
- **US1 and US4** can run side by side after Phase 2: they touch different files.

## Implementation strategy

1. **Kit first**: T003-T006. Nothing in Worked All can sign in by alias until the owner pushes the
   tag.
2. **MVP**: Phase 2b and US1. An entrant can switch, and it shows. On its own this would still sign
   the entrant in under the new callsign only, so do not ship US1 without US3's sign-in tasks.
3. **Then** US2, US3 and US4, in any order; US3 and US4 can be split between two people.
4. **One pull request** for Worked All at the end (T052): the migration and the list change go out
   together, so the deploy re-score matches the code.
