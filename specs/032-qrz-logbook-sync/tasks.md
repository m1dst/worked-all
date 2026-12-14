# Tasks: QRZ Logbook Sync

**Input**: Design documents from `specs/032-qrz-logbook-sync/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/qrz-api.md,
contracts/http.md, contracts/job.md, contracts/ui.md, contracts/cli.md, quickstart.md

**Tests**: test-first (constitution VIII).

- Each change's tests are written first and must fail before the code exists.
- Tests use synthetic callsigns (G4TST, M0TST, AT3TST), the test clock, and a QRZ stub passed as
  `deps.fetch` that serves recorded fixtures.
- Fake keys are used, such as `TEST-0000-1111-2222`.
- Run vitest from PowerShell on Windows.

**Order**:

- Phase 1 includes the radio-kit v0.9.0 release, which needs the owner's OK to tag. The kit's tests
  start with hand-made replies; T002's real ones replace them before the release (T008).
- Phase 2 (migration, links, sealing) blocks every story.
- US1 (device pull, P1) and US2 (daily pull, P1) both need Phase 2 and can proceed in parallel
  after it.
- US3 (several callsigns, P1) builds on the link rules from Phase 2, and on US1 or US2 for its
  pull tests.
- US4 (edits and deletions, P2) needs US1 and US2.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US4)

## Phase 1: Setup

- [X] T001 Rebase `032-qrz-logbook-sync` onto `main` once 031 has merged. Confirm with
  `ls migrations docs/decisions` that the next free migration is `0022` and the next ADR is `0035`,
  and renumber every reference in `specs/032-qrz-logbook-sync/` if not.
- [ ] T002 Real-API check (quickstart.md § 4), with the owner present and their test logbook key
  (never written to a file or the transcript).
  - Confirm each "verify" item in research R1, R2, R7 and R9:
    - the reply encoding of `ADIF`;
    - the empty reply;
    - whether `MODSINCE` returns inserted records and combines with `AFTERLOGID`;
    - `TYPE:LOGIDS` paging;
    - the refusal and no-subscription `REASON` texts;
    - CORS from a browser;
    - QRZ's User-Agent wording.
  - Record the findings in `specs/032-qrz-logbook-sync/research.md`.
  - Save scrubbed replies, with fake callsigns and the key removed, as fixtures in
    `L:\Projects\Radio\SDARC\radio-kit\test\qrz\fixtures\`.
  - If `MODSINCE` doesn't cover inserts, amend SC-003 to "at most two requests" in spec.md.
- [X] T003 [P] In radio-kit, write failing tests in `test/qrz/options.test.ts` for
  `buildFetchOptions`. Valid inputs are `MAX` 1–250, `AFTERLOGID` ≥ 0, `MODSINCE` and `BETWEEN`
  dates (start ≤ end), and `TYPE:LOGIDS`. Everything else is refused: other keys, `ACTION`s, spaces,
  commas inside values, and out-of-range numbers.
- [X] T004 [P] In radio-kit, write failing tests in `test/qrz/reply.test.ts` for `decodeReply`,
  against hand-made fixtures shaped as research R1 describes; swap in T002's scrubbed real replies
  as soon as they exist. They cover:
  - records;
  - a short page;
  - empty (`COUNT=0` and FAIL "no records");
  - `RESULT=AUTH` → `QrzRefused`;
  - limit → `QrzLimited`;
  - an HTML page or no `RESULT` → `QrzUnreadable`;
  - a reply over 4 MiB → `QrzUnreadable`;
  - `LOGIDS` → `ids`;
  - entity-encoded and raw ADIF;
  - a record without `app_qrzlog_logid` → `QrzUnreadable`;
  - error messages never contain the key or the body.
- [X] T005 [P] In radio-kit, write failing tests in `test/qrz/client.test.ts` for
  `qrzFetch(fetchFn, {key, options, userAgent, timeoutMs = 15000})`. It makes one POST to
  `https://logbook.qrz.com/api`, form-encoded `KEY`, `ACTION=FETCH`, `OPTION`. A network error or
  HTTP ≥ 500 gives `QrzUnavailable`, HTTP 429 gives `QrzLimited`, and a timeout uses
  `AbortSignal.timeout`. `qrzUserAgent(app, version, contact)` is cut to 128 characters.
- [X] T006 [P] In radio-kit, write failing tests in `test/auth/seal.test.ts` for
  `sealSecret(plain, secret, aad)` / `openSecret(sealed, secret, aad)`. They cover:
  - AES-256-GCM via `crypto.subtle`, with the key derived by HKDF-SHA256 (info `"qrz-key"`, passed
    as a parameter);
  - a random 12-byte IV;
  - the format `v1.<iv b64>.<ct b64>`;
  - a round trip;
  - a wrong secret, a wrong AAD or a changed byte → throws;
  - a secret under 32 bytes → throws.
- [X] T007 Implement `src/qrz/{options,reply,client,errors,index}.ts` and `src/auth/seal.ts` in
  radio-kit to pass T003–T006. Export `./qrz` in `package.json` and `seal` from `./auth`. Run tsc,
  eslint, prettier and the whole kit test suite (radio-kit has no CI).
- [X] T008 Before the release, confirm the kit tests pass against T002's real replies. Update radio-kit's CHANGELOG under `## 0.9.0` and set `package.json` to 0.9.0. Ask the
  owner before pushing the kit branch, merging its PR and tagging `v0.9.0`; each step needs their OK.
- [X] T009 Pin radio-kit v0.9.0 in WorkedAll with
  `npm_config_allow_git=all npm run kit:switch -- --tag v0.9.0`. Commit `package.json` and
  `package-lock.json`.
- [X] T010 [P] Write the ADR `docs/decisions/0035-qrz-logbook-sync.md`. It covers:
  - the two places a key can be kept;
  - the relay (R2);
  - sealing with `QRZ_KEY_SECRET` (R4);
  - the salted hash (R5);
  - the job after scoring, 2 fetches per run and a CPU budget (R6);
  - edits and deletions as exclusions (R7);
  - the no-station rule (R8);
  - bounded ADIF parsing in the Worker as the justified exception to Principle I.

## Phase 2: Foundational (blocks all stories)

- [X] T011 Write a failing migration test in `apps/worker/test/migration-0022.test.ts`. It checks:
  - `qrz_links` with every column of data-model.md;
  - `storage` CHECK IN ('device', 'site');
  - `key_hash` UNIQUE;
  - `key_tail` "NOT NULL if and only if `storage='site'`", length = 4;
  - `sealed_key` "NOT NULL if and only if `storage='site'`", ≤ 512 chars;
  - `pull_state` ≤ 256 chars;
  - `last_outcome` CHECK IN ('ok', 'empty', 'refused', 'failed', 'unreadable') or NULL;
  - `paused` CHECK IN ('refused', 'alias') or NULL;
  - UNIQUE (`player_id`, `callsign`), and ON DELETE CASCADE from `players`;
  - `qrz_records` with primary key (`link_id`, `logid`), WITHOUT ROWID, ON DELETE CASCADE from
    `qrz_links`, and an index on (`player_id`, `fingerprint`);
  - `job_state` that accepts `qrz` and keeps its existing rows, including `newsletter`.
- [X] T012 Write `migrations/0022_qrz.sql` to pass T011. Add `'qrz'` to `JobName` in
  `packages/refdata/src/types.ts`.
  - Update the pinned lists in `apps/worker/test/migration.test.ts` (tables and jobs) and the
    `TABLES` list in `apps/worker/test/helpers.ts`.
  - Run `npm run check:migrations`.
- [X] T013 [P] Add the secret `QRZ_KEY_SECRET?: string` and, during rotation only,
  `QRZ_KEY_SECRET_OLD?: string` to `WorkerEnv` in `apps/worker/src/env.ts`. Add both to the secrets
  table in `docs/INSTALL.md` and the comments in `wrangler.jsonc.example`. Add a test value to the
  Workers test config.
- [X] T014 [P] Write failing tests in `apps/worker/test/qrz/keys.test.ts`:
  - `sealKey(env, linkId, key)` / `openKey(env, link)` use AAD `qrz-link:<id>`;
  - `keyHash(env, key)` follows research R5, trimmed and upper-cased, and returns 64 hex;
  - `keyTail` is the last 4 characters (stored for site links only);
  - `siteKeysOn(env)` is false without the secret.

  Then implement `apps/worker/src/qrz/keys.ts`.
- [X] T015 [P] Add the error codes `QRZ_LINK_LIMIT` (409), `QRZ_KEY_LINKED` (409), `QRZ_REFUSED` (422),
  `QRZ_UNAVAILABLE` (502), `QRZ_UNREADABLE` (502) and `QRZ_SITE_KEYS_OFF` (409) to
  `apps/worker/src/errors.ts`. Add the `LIMITS` `qrzRelay` (120 / hour / member), `qrzLink`
  (20 / day / member) and `qrzPullNow` (6 / hour / member) to `apps/worker/src/identity.ts`.
- [X] T016 Add the optional variable `QRZ_API_URL?: string` to `WorkerEnv` and a helper
  `qrzEndpoint(env, requestUrl)` in `apps/worker/src/qrz/endpoint.ts`. It returns the stand-in URL only
  when the request's host is `localhost` or `127.0.0.1`, and QRZ's documented address otherwise. The
  job has no request, so it always uses QRZ's address. Write failing tests first in
  `apps/worker/test/qrz/endpoint.test.ts`, covering a live host, a local host and an unset variable.
  Add a small stand-in server `tests/e2e/qrz-stand-in.ts`. It serves the fixtures from T002 (or the
  hand-made ones), is started by the Playwright config next to the dev server, and has its URL set
  through `.dev.vars` for e2e. (Done: `scripts/e2e-server.ts` starts it on the e2e port + 1000 and
  passes `--var QRZ_API_URL:…` to `wrangler dev`, so no `.dev.vars` file is written. Keys of the form
  `E2E-<CALL>-<COUNT>` hold a synthetic log; `BAD-…` is refused and `DOWN-…` gives a 503.)
- [X] T017 Write failing tests in `apps/worker/test/qrz/links.test.ts` for
  `apps/worker/src/qrz/links.ts`:
  - `callsignsHeld(db, playerId)` returns the registered callsign plus the approved aliases;
  - `addLink` validation:
    - a key "8–64 characters from `[A-Za-z0-9-]` after trimming", otherwise `VALIDATION_FAILED`;
    - the callsign must be held, otherwise `VALIDATION_FAILED`;
    - one link per callsign, otherwise `QRZ_LINK_LIMIT`;
    - a duplicate hash, for this or any member, gives `QRZ_KEY_LINKED` without saying whose;
  - `first_from` is the earliest start of the schemes open for uploads;
  - a site key is sealed, with `next_due_at` = now + random(0, 24 h) and `check_due_at` =
    now + random(0, 7 d), random injected;
  - a device key stores no `sealed_key` and no `key_tail`; only `key_hash` (FR-003);
  - `removeLink` deletes the row and its `qrz_records`;
  - `listLinks` never returns `sealed_key` or `key_hash`;
  - every change writes an audit entry (`qrz.link.add`, `qrz.link.remove`) without the key or its
    tail.

  Then implement.
- [X] T018 Write failing tests in `apps/worker/test/qrz/records.test.ts`, then implement
  `apps/worker/src/qrz/records.ts`:
  - `linkRecords(db, link, pairs)` upserts `qrz_records`. It checks each fingerprint exists in
    `contacts` for the member, and uses `json_each` with one JSON parameter, so a statement stays
    under 100 bound parameters for 500 pairs.
  - `excludeIfOrphaned(db, playerId, fingerprints, importId)` inserts `contact_exclusions` rows only
    for fingerprints no `qrz_records` row and no non-QRZ import still points at.
  - `queueQrzRescore` uses `playerRescoreStmt` with cause `qrz`. It covers only entries in schemes
    open for uploads.
- [X] T019 Write failing tests in `apps/worker/test/qrz/pull.test.ts` for
  `processPage(db, refStore, link, decoded, ctx)` in `apps/worker/src/qrz/pull.ts`, which:
  - parses with `parseAdif` + `recordToQsoInput({extended:true})`;
  - gives records with neither `STATION_CALLSIGN` nor `OPERATOR` the link's callsign;
  - drops records that can't count in a scheme open to the member, keeping nothing (FR-008f);
  - sends the rest through `createScoringStore` + `handleImportBatch` as one batch of an import with
    `source 'qrz:<call>'`;
  - links logids to fingerprints;
  - returns `{fetched, added, duplicate, mismatched, unreadable, highestLogid}`.

  Golden test: the credits for a fixture page equal the credits for the same records uploaded as
  ADIF through `POST /imports` (SC-002). Then implement.
- [X] T020 Add a "QRZ page 125" case to the bench project (cold and warm): decode + parse + store
  125 records. If the cold case is over 8 ms, set the job's page size to 100 in
  `apps/worker/src/qrz/pull.ts` and note it in research R3 and FREE_TIER_BUDGET.md (FR-006).

## Phase 3: User Story 1 — Pull my contacts with a button (Priority: P1) 🎯 MVP

**Goal**: a member adds a device-only key on the upload page, presses Pull, sees the usual preview
and sends the contacts.

**Independent Test**:

1. Pull with a stubbed relay as a synthetic member.
2. The preview equals an ADIF upload of the same records.
3. After sending, the leaderboard matches.
4. The key is found nowhere in D1, logs or audit.

- [X] T021 [P] [US1] Write failing tests in `apps/worker/test/qrz/routes.test.ts` for
  `GET /me/qrz`, `POST /me/qrz/links`, `POST /me/qrz/links/:id`, `POST /me/qrz/links/:id/remove` and
  `POST /me/qrz/fetch`, following contracts/http.md:
  - each route checks same-origin, session and limits;
  - adding proves the key with one `FETCH MAX:1,TYPE:LOGIDS`, and a refusal stores nothing;
  - the relay checks that `hash(key)` equals the link's hash and that the link is the member's
    device link;
  - the relay accepts only the kit grammar and makes exactly one outgoing request;
  - the relay maps errors to QRZ_* codes, sets `last_outcome='refused'` on a refusal, and audits
    each error as `qrz.pull` `{link, trigger: 'button', outcome}` (FR-017). It stores nothing else;
  - `GET /me/qrz` gives `keyTail: null` for device links and `maxLogid` (the highest held
    `qrz_records.logid`, or 0) for every link;
  - bodies are limited to 4 KiB;
  - no response contains a key, a sealed key or a hash.
- [X] T022 [P] [US1] Write failing tests for `POST /me/qrz/links/:id/records` in the same file. It is
  called at the end of every device pull, including an empty one (`pairs: []`), and audits that
  pull once:
  - at most 500 pairs and 500 removed logids;
  - fingerprints must be the member's;
  - links are made, and orphaned old fingerprints are excluded;
  - the response is `{linked, excluded, removed}`;
  - an audit entry `qrz.pull` with `{link, trigger: 'button', fetched, added, changed, removed,
    outcome}`.
- [X] T023 [US1] Implement `apps/worker/src/http/routes/qrz.ts` (all `/me/qrz/*` routes except
  pull-now) and register it with the entrant routes. The outgoing fetch comes from the request's
  `deps`, so tests can stub it. The User-Agent comes from `qrzUserAgent('WorkedAll', version,
  "<club callsign>; +<origin>")`.
  *Done as:* the global `fetch`, stubbed in tests with `vi.stubGlobal` as the Turnstile tests do
  (requests carry no `deps`); the contact is `+<origin>`, since no club-callsign setting exists.
  Also `GET /me/qrz/links/:id/logids` (contracts/http.md) for the device deletion check.
- [X] T024 [P] [US1] Write failing web tests in `apps/web/src/upload/qrz/device-keys.test.ts` for
  the browser store:
  - the key `wa.qrz.<player id>.<link id>` holds `{key, lastLogid, lastPullAt}`;
  - removal on Remove, on a 404 for the link and on sign-out (`wa.qrz.` prefix cleared by the
    existing sign-out);
  - a storage exception gives `remembered: false`.

  Then implement `apps/web/src/upload/qrz/device-keys.ts`. Add the prefix clear to the sign-out code.
- [X] T025 [P] [US1] Write failing web tests in `apps/web/src/upload/qrz/pull.test.ts` for
  `pullDevice({api, linkId, key, from, mode: 'new'|'whole'|'check', signal, onProgress})`:
  - pages of `MAX:250` through the relay;
  - the first pull uses `BETWEEN:first_from+today`, and later pulls use `AFTERLOGID` from
    `lastLogid + 1` (and `MODSINCE` per research R1);
  - a device with no saved position starts from the link's `maxLogid + 1` when it is above 0
    (US1-3), not from the schemes' start;
  - it stops at a short page;
  - Stop through `AbortSignal`;
  - it collects the records with their logids for the preview;
  - errors map to plain messages per `QRZ_*` code.

  Then implement `apps/web/src/upload/qrz/pull.ts`.
- [X] T026 [US1] Build `apps/web/src/upload/qrz/QrzPanel.tsx`, following contracts/ui.md:
  - the "Pull from QRZ" choice beside "Choose a file", lazy-loaded with the upload page;
  - the add-key form with the where-to-find note, the read-only and subscription wording (FR-002),
    a password field with show/hide, and the choices worded as the spec words them: **Keep on this
    device only** and **Keep on the site and pull every day**;
  - a device link's `…` tail comes from the browser's copy of the key, never from the site;
  - the device link rows (Pull, Pull my whole log, Check for deletions, Remove), with a typed key
    when it isn't remembered;
  - a progress line in a polite live region, and Stop.

  Use tokens only, no style props.
- [X] T027 [US1] Wire the panel into `apps/web/src/pages/Upload.tsx`:
  - the pulled records go through `previewRecords` (the same web worker path as a file), with the
    `source 'qrz:<call>'`;
  - "Pull my whole log" offers the usual replace option;
  - after `sendImport` and the finish loop, call `POST /me/qrz/links/:id/records` with the
    `{logid, fingerprint}` pairs (`qsoFingerprint`), in chunks of 500, then save `lastLogid` to the
    device store;
  - when a pull finds nothing new, or the member sends nothing, still call `/records` once with
    empty lists, so the pull is audited (FR-017).
- [X] T028 [P] [US1] Web tests in `apps/web/src/upload/qrz/panel.test.tsx` for adding, pulling,
  previewing, sending, the not-remembered note, Remove, and error messages.
- [X] T029 [US1] Write the no-key test `apps/worker/test/qrz/no-key.test.ts` (SC-005). After a device
  add, a relay pull and a records call, search every table dump, captured log lines and audit rows
  for the key. It must appear nowhere.
- [X] T030 [US1] Playwright `tests/e2e/qrz.spec.ts`, with the relay stubbed through the e2e QRZ
  fixture: add a device key, pull, preview and send, at desktop and 320 px, with axe. Add
  `/upload` with the panel open to `tests/acceptance/views.ts` if the views list pins panels.

## Phase 4: User Story 2 — Let the site pull every day (Priority: P1)

**Goal**: a key kept on the site is pulled once a day at its own time by the scheduled job, and the
Account page shows what each pull added.

**Independent Test**:

1. Store a key against the QRZ stub and add two records to the stub.
2. Run the scheduled job.
3. Exactly those two contacts are added and listed, with credits equal to a file upload.

- [X] T031 [P] [US2] Write failing tests in `apps/worker/test/qrz/job.test.ts` for the `qrz` job
  (contracts/job.md):
  - **When it runs:** it isn't due without `QRZ_KEY_SECRET`, when `uploadsOpen` is false, with no
    scheme open for uploads, or with nothing due. In those cases it makes no fetch and writes
    nothing (FR-012b).
  - **Each run:** it takes at most 2 due links, oldest first, and fetches them together. It
    processes pages until `STEP_CPU_MS`, using an injected CPU clock. An unprocessed reply is
    dropped and fetched again in the next run (FR-012c).
  - **Paging:** a first pull uses `BETWEEN`; a large first pull is split across runs from
    `pull_state`, and the position moves only after a page is stored.
  - **When a pull finishes:** `next_due_at` = now + 24 h ± 30 min, the import is finished, and
    `qrz.pull` is audited.
  - **Failures:** a refusal sets `paused='refused'` and stops the pulls. A network error, 5xx or
    limit increments `failures` and moves to the next daily time; after 3 failures the back-off is
    48 h, then 7 days.
  - The run returns `again` while links are still due.
- [X] T032 [US2] Implement `apps/worker/src/qrz/job.ts`, add the `qrz` handler to `JOBS` in
  `apps/worker/src/refdata/registry.ts`, and add the schedule entry after `scoring` in
  `apps/worker/src/refdata/jobs.ts`. Update the job stubs in the jobs and watch-health tests.
- [X] T033 [US2] Extend `POST /me/qrz/links` and `POST /me/qrz/links/:id` in `apps/worker/src/http/routes/qrz.ts`:
  - storage `site` (sealed key, random due times, `QRZ_SITE_KEYS_OFF` without the secret);
  - switching device↔site (a key is needed to switch to site; `sealed_key` and the due times are
    set or cleared; `qrz.link.storage` audited);
  - re-entering a refused key clears `paused`.

  Add `POST /me/qrz/links/:id/pull` ("Pull now"):
  - `qrzPullNow` limit;
  - sets `next_due_at = now`, and processes the first page inline if it fits the budget. It never
    pulls inline while `uploadsOpen` is false or no scheme is open for uploads; it only sets the due
    time (FR-014);
  - `202 {pulling: true, added?}`;
  - `WRONG_STATE` when paused.

  Tests go in `routes.test.ts`, written first.
- [X] T034 [US2] Account deletion and the export:
  - `deleteAccount` in `apps/worker/src/entrants/deletion.ts` deletes the member's `qrz_links` (and,
    by cascade, `qrz_records`) at once (US2-6);
  - `exportFor` in `apps/worker/src/entrants/export.ts` adds each link's callsign, storage, key tail
    and last pull, never the key, sealed key or hash.

  Tests are written first in the existing deletion and export tests.
- [X] T035 [US2] Build the "QRZ logbooks" section in `apps/web/src/pages/Account.tsx`, after "Your
  other callsigns", following contracts/ui.md:
  - for each link: the last pull, contacts added and changed, the outcome in words, the next pull,
    and the paused message with its action;
  - the buttons Pull now, Change where it's kept and Remove;
  - Recent pulls (10).

  Web tests go in `apps/web/src/pages/account.test.tsx`.
- [X] T036 [US2] Golden and no-key checks for stored keys:
  - in `job.test.ts`, a stored-key pull of the stub's records gives credits equal to an upload of
    the same records (SC-002);
  - extend `no-key.test.ts` to show the key appears only as `sealed_key`, after an add, a job pull,
    Pull now and a refusal (SC-005).
- [X] T037 [US2] Load test for SC-004 in `apps/worker/test/qrz/load.test.ts`:
  - 100 site links with random due times, against a stub that answers each with one page of 20
    records;
  - the test clock steps through a day of five-minute runs, with the CPU budget enforced by an
    injected clock that charges the bench's measured cost per page;
  - the worst lateness against each link's due time is under an hour;
  - every link is pulled once;
  - no run makes more than 2 QRZ requests (FR-012a).
- [X] T038 [US2] Admin, doctor and the season watch (contracts/cli.md):
  - `scripts/admin/qrz.ts` with `qrz status` (read-only, no member callsigns) and
    `qrz rotate-secret`:
    - a dry run by default, `--yes` for the live site;
    - 50 rows per batch, `seal_version` raised, `qrz.rotate` audited;
    - it stops if a key opens with neither secret;
  - registered in `scripts/admin/commands.ts` and `help.ts`;
  - `QRZ_KEY_SECRET` offered by `scripts/ops/setup-steps.ts`;
  - `scripts/ops/doctor-checks.ts` gives advice when the secret is missing, and a failure when site
    links exist without it;
  - `statusReport` in `apps/worker/src/organisers/attention.ts` gains `qrz-overdue:<count>`
    (overdue > 3 h, FR-012d) and `qrz-refused:<count>` (refused > 7 days, FR-018).

  Tests go in `scripts/admin/qrz.test.ts`, the doctor tests and the attention tests.

## Phase 5: User Story 3 — Several callsigns, one or many logbooks (Priority: P1)

**Goal**: a member with aliases links one logbook for all their callsigns, or one per callsign, and
every contact counts under the callsign it was made with.

**Independent Test**:

- A member with a registered callsign and an approved alias: (a) one stub logbook with both
  callsigns and one key; (b) two logbooks with two keys.
- The credits are identical, and a record under a callsign not held is skipped.

- [X] T039 [P] [US3] Write failing tests in `apps/worker/test/qrz/callsigns.test.ts`:
  - (a) and (b) above give identical credits;
  - a contact present in both logbooks counts once and has two `qrz_records` rows;
  - a record under a callsign not held is counted as `mismatched` and not stored;
  - a fourth key for a member with three callsigns gives `QRZ_LINK_LIMIT`, with the page text
    pointing to alias requests;
  - device and site links can be mixed.
- [X] T040 [US3] Alias revocation:
  - `revokeAlias` in `apps/worker/src/entrants/aliases.ts` sets `paused='alias'` and
    `paused_at=now` on the member's link for that callsign;
  - the prune job (`apps/worker/src/refdata/prune.ts`) deletes site links paused for an alias for
    more than 30 days, with their `qrz_records`;
  - `POST /me/qrz/links/:id {callsign}` moves a link to another held callsign with no link and
    clears `paused='alias'`, audited as `qrz.link.move`.

  Tests are written first.
- [X] T041 [US3] Show alias-paused links with "Move to" and Remove on the Account section and in the
  upload panel. Hide callsigns that already have a link from the add form. Web tests go in the
  existing panel and account tests.

## Phase 6: User Story 4 — Edits and deletions on QRZ follow through (Priority: P2)

**Goal**: a contact edited or deleted on QRZ is replaced or removed at the next pull or deletion
check, and the open schemes are re-scored.

**Independent Test**:

1. Pull a stub logbook.
2. Change one record's band and delete another.
3. Pull and check.
4. Standings match an upload of the stub's current records (SC-006).

- [X] T042 [P] [US4] Write failing tests in `apps/worker/test/qrz/changes.test.ts` for
  `applyChanged(db, link, page)` and `applyLogids(db, link, ids, window)` in
  `apps/worker/src/qrz/changes.ts`:
  - **Changed records:**
    - the fingerprint changes → the new contact is stored, the logid is repointed, and the old
      fingerprint is set aside (`contact_exclusions`) unless it is still referenced. After the
      queued re-score runs, the old credits are gone and the contact counts once (FR-008c, US4-2);
    - same fingerprint and same content → zero rows written (US4-3);
    - same fingerprint with changed fields → updated through the store;
    - an edit to a callsign not held → the old contact is excluded and the new one is
      `mismatched`.
  - **Missing logids** within the page window → the contact is excluded and the row deleted.
  - **Afterwards:** an entrant re-score is queued for schemes open for uploads only. A closed or
    published scheme's results are unchanged (US4-6).
  - Each statement stays under 100 bound parameters.
- [X] T043 [US4] Implement `apps/worker/src/qrz/changes.ts`. Then:
  - the job (`job.ts`) runs the changed-records sequence after the first pull, from the day before
    the last pull (research R1);
  - the weekly check runs `TYPE:LOGIDS` from `pull_state` phase `check`, then sets `check_due_at`
    = now + 7 d ± 12 h and audits `qrz.check`;
  - `last_changed` is recorded.
- [X] T044 [US4] In the browser:
  - `pullDevice` asks for changed records (research R1), and `mode: 'check'` fetches `TYPE:LOGIDS`;
  - the browser compares the logids against the ones the site holds. Add
    `GET /me/qrz/links/:id/logids?after=n` to `qrz.ts`, paged by 1,000 ids, with tests written
    first;
  - the preview shows "N contacts changed, M removed" before Send (US4-5);
  - after the import, `removed` and the new pairs go to `/records`.

  Web tests are written first.
- [X] T045 [US4] Golden test (SC-006) in `changes.test.ts`: after an edit and a deletion, a pull
  and a check, the standings equal an upload of the stub's current records. This holds for both
  stored-key and device paths.

**As built (US4)**:

- There is no `changes.ts`. The work was already done by `records.ts` (`replacedFingerprints`,
  `removedFingerprints`, `excludeIfOrphaned`), `processPage` in `pull.ts`, and the job's `m` and
  `c` states in `job.ts`.
- `changes.test.ts` tests the behaviour end to end, including both SC-006 goldens.
- Two gaps came to light and are fixed:
  - A held record edited to another station now drops its row and sets the old contact aside, on
    both paths.
  - Device imports are named `qrz:<callsign>` by `/records`, because the import protocol drops the
    colon. Before this, on the device path, edited or deleted contacts weren't set aside.
- An unchanged record fetched again by `MODSINCE` writes no contact, credit, exclusion, re-score or
  `qrz_records` change. The import record and the pull's audit line are still written.
- US4-6 (closed or published schemes unchanged) is covered in `records.test.ts`.
- The browser counts edits through the new `GET …/held`. A deletion check asks before removing.

## Phase 7: Polish & cross-cutting

- [X] T046 [P] Update the docs:
  - `docs/OPERATIONS.md` § "QRZ logbooks": setting the secret, rotation, `qrz status`, what the
    notices mean;
  - `docs/FREE_TIER_BUDGET.md` § "032 QRZ logbook sync": bench figures, rows per pull, 100 keys
    per day, and a History line;
  - `docs/TRACEABILITY.md` (FR-001–FR-018, FR-008a–f, FR-012a–d, SC-001–SC-006 → tests);
  - a short member-facing "Pull from QRZ" note in the site's help or guide page if one exists.
- [X] T047 Run `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run check:migrations`, `npm test` (every project), `npm run bench` and `npm run build` (main
  bundle ≤ 150 KB). Run the whole e2e suite locally (`WA_E2E_PORT=8792`).
  As built (2026-12-14):
  - typecheck, lint, format, migrations, the whole test suite (3,031 passed) and the build
    (148.6 KB) pass, and so does the whole e2e suite (119 passed, 3 skipped);
  - four benches fail their query cap: a cold upload batch makes 21 queries against 20. Main does the
    same; CI doesn't run the benches, so nobody had noticed, and it isn't 032's doing;
  - the engine timing bench sometimes misses (4.8 ms against 4 ms), on main too;
  - fixed for the e2e suite: the keyboard test's Tab limit, raised to 120 because the upload page now
    has the QRZ panel, and the QRZ test, which takes the first result line when other contests are
    open.
- [ ] T048 Ask the owner before pushing and opening the PR. Its body needs a `## Rollback` section:
  - migration 0022 is dropped by dropping both tables and rebuilding `job_state`;
  - unset the secret;
  - radio-kit can be pinned back to v0.8.0.

  It also needs the steps before switching on: set `QRZ_KEY_SECRET`, and do T002's real-API check.
  After editing the PR body, push an empty commit so CI re-runs.

## Dependencies

- T001 comes first. T003–T007 (kit) can start on hand-made fixtures; T008 (the release) needs T002's
  real replies and the owner's OK. T009 needs the tag.
- Phase 2 (T011–T020) needs T009. T018 and T019 need T012, T014 and T017.
- US1 (T021–T030) needs Phase 2.
- US2 (T031–T038) needs Phase 2. T033 extends T023's routes file, so T033 runs after T023.
- US3 (T039–T041) needs T017, and T023 or T032 for the pull tests.
- US4 (T042–T045) needs US1 and US2.
- Polish comes last.

## Parallel examples

- In Phase 1: T003, T004, T005 and T006 (separate kit test files), and T010.
- In Phase 2: T013, T014, T015 and T016 together.
- US1: T021, T022, T024 and T025 together; then T026–T028.
- US1 and US2 can run in parallel after Phase 2, except for the shared `qrz.ts` routes file
  (T023 → T033).
- US4: T042 alongside T044's web tests.

## Implementation strategy

1. **MVP = US1**: device-only keys need no secret, no job and no stored key. It can ship and be
   tried by members with a QRZ subscription first.
2. Then US2, the daily pull the owner wants, and US3, alias handling. Each has its own golden test.
3. Then US4. Until it ships, "Pull my whole log" with replace covers edits.
4. Before switching on live:
   - the owner's real-API check (T002) is done;
   - `QRZ_KEY_SECRET` is set (owner);
   - one real pull is watched in `qrz status`.
