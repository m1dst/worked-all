# Tasks: Download my log as ADIF

**Input**: Design documents from `specs/035-adif-log-download/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/kit.md,
contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Tests use synthetic callsigns (G4TST, M0TST, DL1TST) and small fixtures.

**Two repositories**:

- radio-kit lives at `../radio-kit` (sibling folder). Its tasks are marked **(kit)**, and its paths
  are relative to that folder.
- Ask the owner before each kit push, merge or tag (memory: radio-kit releases). The kit has no CI,
  so run its tests locally.
- Until the kit is tagged, Worked All uses the kit through a local link (T004). The pin moves in
  T040.

**Order**:

- Phase 2 (migration, constants, the download module skeleton) blocks every story.
- US1 (download, P1) needs the kit writer (T006–T009).
- US2 (switch, P1) needs only Phase 2. It can be built alongside US1, but its "stops mid-download"
  test needs US1's page route.
- US3 (limits, P2) adds guards to US1's start and page routes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US3)

## Phase 1: Setup

- [X] T001 Create branch `035-adif-log-download` from `main` in Worked All. Commit
  `specs/035-adif-log-download/` (spec, checklist, plan, research, data-model, contracts, quickstart,
  tasks). Run `ls migrations docs/decisions` to confirm that the next free migration is `0023` and
  the next ADR is `0037`. If another spec took them, renumber every reference in this folder.
- [X] T002 (kit) In `../radio-kit`, check `git status` is clean on `main` and the CHANGELOG's top
  entry is the untagged `0.10.0` (`git tag` ends at `v0.9.0`). Create branch `feat/adif-writer`. If
  `v0.10.0` has been tagged meanwhile, plan for `0.11.0` and use that number wherever these tasks
  say "next version".
- [X] T003 [P] Write ADR `docs/decisions/0037-contact-downloads.md`. It covers:
  - the browser builds the file, with the measured costs (R3);
  - keyset pages frozen by `as_of` (R4);
  - progress by date rather than a total (R5);
  - the `contact_downloads` table and the hourly limit (R6);
  - the `download_rows` daily guard of 1,000,000 (R7);
  - the `downloads.contacts` switch, where missing means on (R8);
  - `APP_WORKEDALL_` custom fields and the round trip (R9);
  - the owner's 2026-12-15 decisions: whole log only, a switch to turn it off, the writer in
    radio-kit.
- [X] T004 Link the local kit for development: `npm install ../radio-kit --no-save` (or
  `npm link`), then check `node_modules/@sdarc/radio-kit` resolves to the sibling folder. Do **not**
  commit a `package.json` change here. The pin moves only in T040.

## Phase 2: Foundational (blocks all stories)

- [X] T005 Write migration `migrations/0023_contact_downloads.sql` exactly as in data-model.md:
  - table `contact_downloads`:
    - `id TEXT PRIMARY KEY`
    - `player_id INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE`
    - `as_of INTEGER NOT NULL`
    - `started_at INTEGER NOT NULL`
    - `expires_at INTEGER NOT NULL`
    - `pages INTEGER NOT NULL DEFAULT 0`
    - `rows_sent INTEGER NOT NULL DEFAULT 0`
    - `finished_at INTEGER`
  - index `contact_downloads_started ON contact_downloads (started_at)`;
  - `ALTER TABLE usage_daily ADD COLUMN download_rows INTEGER NOT NULL DEFAULT 0`;
  - a header comment with the rollback note: drop the table, keep the column.

  Then apply it locally with the project's migration command and confirm the Worker test setup picks
  it up.
- [X] T006 [P] Add these constants:
  - in `apps/worker/src/scoring/limits.ts`: `DOWNLOAD_PAGE_ROWS = 1000` and
    `DOWNLOAD_ROWS_PER_DAY = 1_000_000`, with doc comments citing 035 research R4 and R7;
  - in `apps/worker/src/identity.ts`, inside `LIMITS`:
    `contactDownload: { name: 'contact-download', max: 3, windowSeconds: 3600 }`.
- [X] T007 [P] Create `apps/worker/src/downloads/contacts.ts`, exporting only types and constants for
  now:
  - `CONTACT_DOWNLOADS_KEY = 'downloads.contacts'`;
  - `DOWNLOAD_LIFETIME = 1800`;
  - `DOWNLOAD_COLUMNS`: the 25 column names, in the order listed in contracts/http.md;
  - `type DownloadRow`.

  The stories fill in the functions.
- [X] T008 [P] Create `apps/worker/src/http/routes/downloads.ts` with an empty
  `registerDownloadRoutes(router)`, and register it in the router wherever the other `register*Routes`
  are called.

**Checkpoint**: the migration is applied, the constants exist, and the routes module is wired. No
behaviour yet.

## Phase 3: User Story 1 - Download my contacts as ADIF (Priority: P1) 🎯 MVP

**Goal**: a signed-in entrant downloads every stored contact as one ADIF file built in the browser,
with progress, and nothing is saved on failure.

**Independent Test**: as an entrant with contacts from an upload, a hand entry and a QRZ sync, check
that:

- the downloaded file parses to exactly one record per stored contact, oldest first, with every
  stored detail;
- re-uploading it in merge mode adds or changes nothing.

### radio-kit writer (kit)

- [X] T009 [P] [US1] (kit) Write the failing tests in `src/adif/write.test.ts`:
  - `adifField`:
    - `''` for null, undefined and `''`;
    - `<CALL:5>DL1AA `;
    - UTF-8 byte length for `ÄÖÜ` (6) and an emoji (4);
    - `RangeError` for the names `''`, `A B`, `A:B`, `A,B`, `A<B`, `A{B`;
  - `adifHeader`:
    - includes `<ADIF_VER:5>3.1.4`, `PROGRAMID`, optional `PROGRAMVERSION`, and
      `CREATED_TIMESTAMP` as `YYYYMMDD HHMMSS` UTC;
    - ends `<EOH>\n`;
  - `qsoToAdif`:
    - writes QSO_DATE/TIME_ON from `qsoAt` with seconds;
    - writes fields in a fixed order;
    - leaves out empty values;
    - writes `extra` fields last;
    - ends `<EOR>\n`;
    - is deterministic;
  - round trip: for every record in `test/fixtures/adif/edge-cases.adi` and the War Machines
    characterisation fixture, build an `AdifQso` from `recordToQsoInput(r, { extended: true })`, write
    it, parse it back, and get identical `recordToQsoInput` output. Include values containing `<`,
    `>`, and non-ASCII.

  Run `npm test` and see the new tests fail.
- [X] T010 [US1] (kit) Implement `src/adif/write.ts` to contracts/kit.md:
  - `adifField`, with an ASCII fast path that skips `TextEncoder` when every char code is < 0x80;
  - `adifHeader`;
  - `qsoToAdif`, with the `AdifQso` interface and extended keys matching the `EXTENDED` table in
    `parse.ts`; reuse the kit's UTC time helpers in `src/ham/time.ts` where they fit.

  Export everything from `src/adif/index.ts`. Keep it pure: no DOM, no Node built-ins. Make T009
  pass. Then run `npm run typecheck` and `npm run lint`.
- [X] T011 [P] [US1] (kit) Add a bench case `bench/adif-write.bench.ts` for 100,000 `qsoToAdif`
  calls plus a join. Run `npm run bench` and note the result in the kit's bench notes. It should be
  well under 1 s.
- [X] T012 [US1] (kit) Add a CHANGELOG entry under the next version, in "Added": "`./adif`:
  `adifField`, `adifHeader` and `qsoToAdif` write ADIF 3.1.4, byte-counted lengths, round-trip tested
  against `parseAdif`. For Worked All's ADIF log download (spec 035)." If the version is still
  0.10.0, add the line to the existing 0.10.0 section and add "and Worked All's ADIF log download
  (spec 035)" to its "For …" line. Commit on `feat/adif-writer`. **Ask the owner before pushing or
  opening the kit PR.**

### Worker

- [X] T013 [P] [US1] Write the failing Worker tests in `apps/worker/test/downloads/contacts.test.ts`:
  - **start**, `POST /api/v1/me/contacts/download`:
    - 201 with `id`, `asOf`, `expiresAt`, `first`, `last` and `callsign`;
    - a `contact_downloads` row is written;
    - an audit row `entrant.contacts_download` is written, with target the callsign and detail
      `{ id, asOf }`;
    - 401 when not signed in;
    - a cross-origin request is refused;
    - a suspended entrant is allowed;
    - with no contacts, `first` and `last` are `null`, and no row, audit entry or limit is spent.
  - **pages**, `GET …/:id?after=`:
    - 2,500 contacts give pages of 1,000, 1,000 and 500, with `next` null on the last;
    - the shape is `columns` + `rows` as arrays;
    - contacts are ordered by `(qso_at, fingerprint)`;
    - 5 contacts with an identical `qso_at` across a page boundary are neither repeated nor dropped;
    - a contact inserted after the start (`created_at > as_of`) is excluded;
    - a contact re-sent after the start (its `created_at` unchanged) appears exactly once;
    - another entrant's id → 404;
    - an expired id (`now > expires_at`) → 404;
    - a malformed cursor → 400 `VALIDATION_FAILED`;
    - the last page sets `finished_at`, and `pages` and `rows_sent` add up.
- [X] T014 [US1] Implement, in `apps/worker/src/downloads/contacts.ts`:
  - `startDownload(db, playerId, now)`: `first` and `last` via `MIN(qso_at)` / `MAX(qso_at)` on
    `contacts_player_time`; a 128-bit random base64url id; the row insert and the audit insert in one
    batch.
  - `pageOf(db, download, cursor)`: the keyset query from research R4, with `LIMIT 1001` and `.raw()`;
    returns rows, `next` and `rowsRead` from `meta.rows_read`.
  - `encodeCursor` / `decodeCursor`: base64url of `qso_at|fingerprint`, validated.
  - `markPageStmts`: updates `pages`, `rows_sent` and `finished_at`.

  Wire `POST /me/contacts/download` and `GET /me/contacts/download/:id` in
  `apps/worker/src/http/routes/downloads.ts`:
  - use `auth.requireSession(c, { allowSuspended: true })` and the same-origin check the other `/me`
    POSTs use;
  - set `Cache-Control: no-store`.

  Make T013 pass.
- [X] T015 [P] [US1] Add `contact_downloads` to the weekly prune in
  `apps/worker/src/refdata/prune.ts`: delete rows with `started_at < now - 30 days`, batched like the
  `rate_limits` prune. Extend the prune's existing test.

### Web

- [X] T016 [P] [US1] Write failing tests in `apps/web/src/download/run.test.ts` for `runDownload`
  (mocked fetch):
  - pages are turned into ADIF with `qsoToAdif`, with the header from `adifHeader({ programId:
    'WorkedAll', programVersion, createdAt })`;
  - custom values become `APP_WORKEDALL_<CONTEST>_<FIELD>`, upper-cased;
  - progress callbacks report the count so far and the date reached;
  - `first: null` → the result is `{ empty: true }` and no page is fetched;
  - a failed page, a 403 or a 503 mid-way → a rejected result, and no Blob is created;
  - `stop()` aborts, and no Blob is created;
  - on success, one Blob is saved as `<CALLSIGN>-worked-all-<YYYY-MM-DD>.adi`.
- [X] T017 [US1] Implement `apps/web/src/download/run.ts`:
  - `runDownload({ onProgress, signal })` starts, then fetches pages sequentially, maps each row to an
    `AdifQso` via the data-model.md mapping table, appends text parts, and at the end calls
    `URL.createObjectURL(new Blob(parts, { type: 'text/plain' }))` and clicks a temporary
    `<a download>` (no inline script or style).
  - Map errors to the kinds `lost`, `off`, `limit` (with `retryAt`) and `quota` (with `retryAt`).

  Make T016 pass.
- [X] T018 [US1] Write `apps/web/src/download/ContactDownload.tsx`, a "Your contacts (ADIF)"
  sub-section with the note, button, live region, `<progress>`, Stop button and messages, worded
  exactly as in contracts/ui.md. It imports `run.ts` only by `await import('./run.js')` on click.
  Mount it in `apps/web/src/pages/Account.tsx` inside the "Your data" section, after "Download my
  data". Add component tests beside it: button → progress → "Saved N contacts."; empty; each failure
  message.
- [X] T019 [US1] Run `npm run build`. Check that the main bundle is still under 150 KB and that
  `qsoToAdif` is only in a lazy chunk (search the built main chunk for `EOR`). Record the sizes for
  T037.

### End to end

- [X] T020 [US1] Write `tests/e2e/contact-download.spec.ts`, download part:
  - sign in as a fixture entrant with an uploaded log (use `apps/worker/test/fixtures/logs/m1dst-300.adi`
    or similar), plus one hand-entered contact and one with a custom value;
  - download and capture the file; parse it with `parseAdif`; assert one record per stored contact,
    oldest first, with the POTA reference, satellite name and `APP_WORKEDALL_` value present (SC-002);
  - upload the file back in merge mode, and assert the import reports 0 added and that contact
    details and custom values are unchanged (SC-003, FR-006).
- [X] T021 [US1] Write `apps/worker/bench/contact-download.bench-test.ts`:
  - a cold and a warm 1,000-row page, CPU ≤ 8 ms (SC-004);
  - a full 100,000-contact download, page count and total rows read.

  If the cold page goes over 8 ms, lower `DOWNLOAD_PAGE_ROWS` to 500 and re-run.

**Checkpoint**: US1 is complete. A member can download their whole log, and it round-trips.

## Phase 4: User Story 2 - Turn downloads off and on (Priority: P1)

**Goal**: organisers switch contact downloads off and on with a reason. While off, nothing can be
downloaded and the account page says so.

**Independent Test**: switch downloads off, check that a start → 403 and the account page shows the
off message, and that a running download stops at its next page with nothing saved. Switch back on,
check downloads work, and check both audit rows.

- [X] T022 [P] [US2] Write failing Worker tests, adding to
  `apps/worker/test/downloads/contacts.test.ts`:
  - `POST /api/v1/organiser/downloads/contacts` `{ enabled: false, reason }`:
    - writes the setting `downloads.contacts` = `false`;
    - writes the audit row `settings.contact_downloads` with target `off` and the reason;
    - a missing reason → 400;
    - a non-organiser → 404, as the other organiser routes do;
  - while off:
    - a start → 403 `DOWNLOADS_OFF`;
    - the page after an earlier page of a running download → 403 `DOWNLOADS_OFF`;
  - with the setting missing or holding junk JSON → on (FR-015);
  - `GET /api/v1/me` returns `contactDownloads: 'on' | 'off'`;
  - `GET /api/v1/organiser` returns `contactDownloads: { state, changedAt, today: { downloads,
    rowsRead, stopAt: 1000000 } }`.
- [X] T023 [US2] Implement, in `apps/worker/src/downloads/contacts.ts`:
  - `contactDownloadsStmt(db)`, read in the same batch as the start checks and the page query;
  - `contactDownloadsOf(valueJson)`, where missing or invalid means on;
  - `setContactDownloadsStmts(db, enabled, { actor, reason, now })`: `setRawSettingStmt` plus the
    audit insert, following `setQuietDaysStmts` in `apps/worker/src/activity/settings.ts`.

  Wire the organiser route in `apps/worker/src/http/routes/downloads.ts` through `organiserWrite` and
  `reasonOf`. Add the switch check to start and page. Add `contactDownloads` to `accountView` in
  `apps/worker/src/entrants/account.ts` (one statement in its existing batch) and to the organiser
  overview in `apps/worker/src/http/routes/organiser.ts`. Make T022 pass, and check the existing
  `/me` and organiser tests still pass, updating their snapshots for the added field.
- [X] T024 [P] [US2] Write `apps/web/src/organiser/ContactDownloadsSection.tsx`:
  - shows the state, when it last changed, and today's "N downloads · X of 1,000,000 rows read";
  - a Switch off / Switch on button opens the existing `ConfirmDialog` with a required reason.

  Mount it in `apps/web/src/pages/Organiser.tsx`. Add tests to `apps/web/src/organiser/organiser.test.tsx`.
- [X] T025 [US2] In `ContactDownload.tsx`, when `me.contactDownloads === 'off'`, show "Contact
  downloads are switched off for now." instead of the button. Show the mid-download `off` message
  from T017. Add component tests.
- [X] T026 [US2] Extend `tests/e2e/contact-download.spec.ts`:
  - an organiser switches off with a reason: the member's account page shows the off message;
  - a download started just before is stopped by the next page and saves nothing (intercept to pause
    between pages);
  - switching on restores it;
  - both audit rows appear on the organiser audit view.

**Checkpoint**: US2 is complete. Downloads can be switched off without a deploy.

## Phase 5: User Story 3 - Stop one entrant from draining the allowance (Priority: P2)

**Goal**: at most 3 starts per entrant per hour window, and downloads stop for the day at 1,000,000
rows read.

**Independent Test**: start 3 downloads as one entrant and check the 4th → 429 with `retryAt`, while
another entrant still downloads. With `usage_daily.download_rows` set to 1,000,000, check a start and
a page → 503 with `retryAt` at the next 00:00 UTC.

- [X] T027 [P] [US3] Write failing Worker tests, adding to
  `apps/worker/test/downloads/contacts.test.ts`:
  - the 4th start in the window → 429 `RATE_LIMITED` with `retryAt`, and no row or audit entry is
    written;
  - another entrant is unaffected;
  - an abandoned start still counts;
  - each page adds its rows read to `usage_daily.download_rows` for today;
  - at `download_rows >= 1_000_000`:
    - a start → 503 `QUOTA_EXCEEDED`, with `retryAt` the next 00:00 UTC;
    - a page → 503 `QUOTA_EXCEEDED`;
  - the guard resets on the next UTC day.
- [X] T028 [US3] Implement the guards in `apps/worker/src/downloads/contacts.ts` and
  `apps/worker/src/http/routes/downloads.ts`:
  - a start checks, in order: session, same origin, switch, daily guard, no-contacts short-circuit,
    `consumeLimit(LIMITS.contactDownload)`, then insert;
  - each page checks the switch and the guard in its first batch;
  - add `recordDownloadRowsStmt(db, rows, now)`: an upsert of
    `usage_daily (day, download_rows)` in the style of `recordWritesStmt` in
    `apps/worker/src/scoring/usage.ts`, put in the same batch as `markPageStmts`.

  Make T027 pass.
- [X] T029 [US3] Add the web messages for `limit` ("You've downloaded your contacts 3 times this
  hour. Try again after HH:MM.", in local time) and `quota` ("Downloads have used today's share of the
  club's free allowance. Try again after 00:00 UTC.") to `ContactDownload.tsx`, with component tests.

**Checkpoint**: all three stories are complete.

## Phase 6: Polish & Cross-Cutting

- [X] T030 [P] Add a "035 ADIF log download" section to `docs/FREE_TIER_BUDGET.md`:
  - the page CPU and the 100k download from T021;
  - the daily cap of 1 M rows (20%);
  - about 101 requests per 100k download;
  - one `usage_daily` write per page.
- [X] T031 [P] Add to `docs/OPERATIONS.md`: how to switch contact downloads off and on, what members
  see, and how to read today's downloads and rows read.
- [X] T032 [P] Map FR-001–FR-020 and SC-001–SC-007 to tests in `docs/TRACEABILITY.md`.
- [X] T033 [P] Bring `specs/035-adif-log-download/contracts/http.md` into line with the shipped
  routes, status codes, error codes and field names. Each spec keeps its own API record (as in
  `specs/005-log-upload/contracts/http-api.md`), and there is no site-wide one.
- [X] T034 Add axe checks at 320 px and desktop to `tests/e2e/contact-download.spec.ts` for the
  account sub-section (idle, running, off) and the organiser section. Add them to
  `tests/e2e/a11y-checklist.ts` if new pages or states are listed there.
- [X] T035 Run the full local checks: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run test:e2e`, `npm run bench` and `npm run build` (bundle under 150 KB). In the kit: `npm test`,
  `npm run typecheck`, `npm run lint`.
- [X] T036 (Steps 1–4 done by T035's runs. 2026-12-16: the owner downloaded their live log and it validates.) Walk through `specs/035-adif-log-download/quickstart.md` locally, and open a downloaded
  file in a logging program to check it reads.
- [X] T037 Record the T019 bundle sizes and the T021 bench figures in plan.md's Performance Goals as
  measured values.

## Phase 7: Release (owner approval at each step)

- [X] T038 (kit) (PR #11 merged 2026-12-16 as 997d702.) **Ask the owner** to review and merge the kit PR `feat/adif-writer`.
- [X] T039 (kit) (v0.10.0 already existed, so the release is v0.11.0: PR #12, tag on 8c65889.) **Ask the owner** before tagging. Run `npm run release:check`, then tag the next
  version (`v0.10.0` or `v0.11.0`) and push the tag.
- [X] T040 (Pinned v0.11.1: v0.11.0's `modeGroupMembers` ran at import and put the main bundle at 150.1 KB.) Move the pin in `package.json` from `github:m1dst/radio-kit#v0.9.0` to the new tag. Remove
  the local link, run `npm install`, then `npm run check:kit-pin` and `npm run check:no-duplicates`.
  Re-run T035's Worked All checks against the pinned kit.
- [X] T041 (PR #49, merged 2026-12-16 as 4866878 on the owner's go-ahead, and deployed.) Open the Worked All PR for `035-adif-log-download`, after `npm run build`. **Ask the owner**
  before merging, since merging deploys and applies migration 0023 to the live database.

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → stories.** T004 (local kit link) is needed before T016–T020.
- **US1**: kit T009 → T010 → T011/T012. Worker T013 → T014. Web T016 → T017 → T018 → T019. Then
  T020 and T021 need the Worker and web parts.
- **US2**:
  - T022/T023 need only Phase 2 for the organiser route and the setting;
  - the 403-mid-download test needs T014;
  - T025 needs T018;
  - T026 needs T020.
- **US3**: T027/T028 need T014. T029 needs T018.
- **Polish** after the stories. **Release** last: T040 needs T039, and T041 needs T040.

## Parallel Opportunities

- Phase 1: T003 alongside T002/T004.
- Phase 2: T006, T007 and T008 together, after T005.
- US1: the kit (T009–T012), the Worker (T013–T015) and the web tests (T016) run in parallel, since
  they are in different repos and files.
- US2 alongside US1's web work: T022/T023 (Worker) and T024 (organiser UI).
- Polish: T030–T033 together.

```text
# US1 example: three tracks at once
Track A (kit):    T009 → T010 → T011, T012
Track B (worker): T013 → T014, T015
Track C (web):    T016 → T017 → T018   (needs T010 for the real writer; mock until then)
Join:             T019, T020, T021
```

## Implementation Strategy

- **MVP = Phase 1, Phase 2, US1 and US2.** The owner made the switch a condition of the feature, so
  US1 doesn't ship without US2. US3 is small and should ship in the same PR, because the daily guard
  is what protects the free allowance.
- **Do the kit first**, so the owner can review the writer while the Worker and web work goes on
  against the local link.
- **One Worked All PR** after the kit tag. The pin change goes in the same PR.
