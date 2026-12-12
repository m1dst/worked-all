# Tasks: Entrant Avatars

**Input**: Design documents from `specs/027-entrant-avatars/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
quickstart.md

**Tests**: test-first (constitution VIII). Each module's tests are written first and fail before the
code. Tests use synthetic callsigns (G0TST, M0ABC, EA8/M0ABC) and synthetic pictures only; no photo
of a real person is committed.

**Synthetic pictures** (T004): made by a committed generator script, so every fixture can be
rebuilt and reviewed: plain colour PNG/JPEG/WebP renditions at 256 and 64, a wide 1600 × 900 JPEG,
a JPEG carrying an EXIF block with camera, date and a GPS position (and orientation 6, "turned"),
and the unsafe set from quickstart.md §1.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US5)

## Phase 1: Setup

- [X] T001 ADR `docs/decisions/0028-entrant-avatars.md`: pictures in D1 as two browser-made
  renditions (R1, R2); the container walk in radio-kit refusing metadata by structure (R3); approval
  before showing (owner decision 2026-12-12); public once approved; versions joined into views and
  the existing per-contest cache bump (R7). Links research R1–R14.
- [X] T002 [P] radio-kit (`../radio-kit`, branch `feat/image`): add the `image` module skeleton
  `src/image/index.ts`, the export `"./image": "./src/image/index.ts"` in `package.json`, and `image`
  in the pure project of `vitest.config.ts`.
- [X] T003 [P] Avatar size constants in `apps/worker/src/avatars/limits.ts`: `LARGE = { size: 256,
  maxBytes: 48000 }`, `SMALL = { size: 64, maxBytes: 8000 }`, `MAX_BODY = 80000`,
  `SAVES_PER_DAY = 10`; and the web's copy in `apps/web/src/avatar/limits.ts` (plus
  `MAX_FILE_BYTES = 25 * 1024 * 1024`), with a test keeping the two equal, as
  `apps/web/src/upload/batch-size.ts` does for the upload batch limit.
- [X] T004 [P] Fixture generator `tests/fixtures/avatars/make-fixtures.mjs` (Node, no dependency:
  hand-built PNG chunks with zlib, JPEG and WebP from small committed seed files) and the generated
  fixtures in `tests/fixtures/avatars/`, with a README listing what each file is for.

## Phase 2: Foundational (blocks every story)

- [X] T005 radio-kit failing tests `../radio-kit/src/image/inspect.test.ts` for `inspectRaster(bytes)`:
  accepts canvas-style PNG (`IHDR IDAT IEND`, optionally `sRGB gAMA cHRM pHYs PLTE tRNS`), JPEG
  (`SOI APP0(JFIF) DQT SOF0|SOF1|SOF2 DHT DRI SOS … EOI`) and simple WebP (one `VP8 ` or `VP8L`
  chunk), returning type, width and height; refuses with a distinct reason: SVG, HTML, GIF, PDF;
  PNG `tEXt zTXt iTXt eXIf tIME acTL fcTL fdAT` and unknown chunks, bad lengths or CRC-less
  truncation, bytes after `IEND`; JPEG `APP1`–`APP15`, `COM`, truncated segments, bytes after
  `EOI`; WebP RIFF size mismatch, `VP8X`, `EXIF`, `XMP `, `ANIM`, more than one chunk. Include a
  64 KB random-bytes case that must return in bounded time.
- [X] T006 radio-kit `../radio-kit/src/image/inspect.ts`: implement `inspectRaster` to pass T005
  (a single forward walk, no recursion, every length checked against the remaining bytes), export
  from `index.ts`; README row "`@sdarc/radio-kit/image` | Checks a PNG, JPEG or WebP is a single
  still picture with no metadata"; `CHANGELOG.md` "## 0.5.0 — <date>"; `package.json` 0.5.0. Run
  `npm run release:check`. **Stop and ask the owner** before pushing, opening the PR, merging and
  tagging v0.5.0.
- [X] T007 Pin radio-kit v0.5.0 in `package.json` and `package-lock.json` (`npm run kit:switch`,
  with `npm_config_allow_git=all` on Node 26); `npm run check:kit-pin`.
- [X] T008 Failing migration test `apps/worker/test/migration-0015.test.ts`, then
  `migrations/0015_avatars.sql` exactly as data-model.md:
  - `avatars(id INTEGER PRIMARY KEY AUTOINCREMENT, player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, state TEXT NOT NULL CHECK (state IN ('waiting','approved')), type TEXT NOT NULL CHECK (type IN ('image/png','image/jpeg','image/webp')), large BLOB NOT NULL CHECK (length(large) BETWEEN 1 AND 48000), small BLOB NOT NULL CHECK (length(small) BETWEEN 1 AND 8000), sha256 TEXT NOT NULL, submitted_at INTEGER NOT NULL, approved_at INTEGER, approved_by TEXT, UNIQUE (player_id, state), CHECK ((state = 'waiting') = (approved_at IS NULL)))`
    and `CREATE INDEX avatars_waiting ON avatars (state, submitted_at)`;
  - `avatar_notices(player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('rejected','removed')), reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 300), at INTEGER NOT NULL)`.

  The test checks every CHECK, the uniqueness, and that ids are never reused after a delete. Add
  both tables to `TABLES` in `apps/worker/test/helpers.ts` and the expected list in
  `apps/worker/test/migration.test.ts`. Header comment: forward-only, rollback by restoring the
  backup or bookmark taken before applying it.
- [X] T009 [P] Audit actions `avatar.submit`, `avatar.withdraw`, `avatar.approve`, `avatar.reject`,
  `avatar.remove` in `apps/worker/src/refdata/audit.ts`; `LIMITS.avatar = { name: 'avatar', max: 10,
  windowSeconds: 86400 }` in `apps/worker/src/identity.ts`.
- [X] T010 Failing tests `apps/worker/test/avatars/check.test.ts`, then
  `apps/worker/src/avatars/check.ts` `checkAvatarBody(body)`: both fields are data URIs whose
  declared type matches the bytes and is the same for both; `inspectRaster` passes; large is exactly
  256 × 256 and ≤ 48,000 bytes, small exactly 64 × 64 and ≤ 8,000 bytes; returns
  `{ type, large, small, sha256 }` or a `VALIDATION_FAILED` with `field` and the reason. Uses the
  fixtures from T004.
- [X] T011 Failing tests `apps/worker/test/avatars/serve.test.ts`, then
  `apps/worker/src/avatars/serve.ts` `pictureResponse(row, size, { versioned, private })`: re-runs
  the check on the stored bytes (null → caller answers 404); headers `API_SECURITY_HEADERS`,
  `Content-Type`, `Content-Length`, `Content-Disposition: inline; filename="avatar.<ext>"`,
  `Cache-Control` per contracts/http.md (`no-store, private` for private); empty body for `HEAD`.

**Checkpoint**: the kit check, the table, the limits and the request/response helpers exist; no
route yet.

## Phase 3: User Story 1 - Every entrant has a callsign avatar (P1) 🎯 MVP

**Goal**: every entrant shows a badge with the last three characters of their base callsign.

**Independent test**: with no photos, the entrant page, a leaderboard and the signed-in header show
the right badge for G0TST, M0ABC and EA8/M0ABC/P, with AA contrast in both themes.

- [X] T012 [P] [US1] Failing tests `apps/web/src/avatar/badge.test.ts`, then
  `apps/web/src/avatar/badge.ts` `badgeOf(callsign)`: `baseCallsign` (radio-kit `ham`), last three
  characters upper-case, the whole base when shorter; colour index FNV-1a(base) mod 8; same input,
  same output.
- [X] T013 [P] [US1] Eight badge token pairs per theme in `apps/web/src/theme.css`
  (`--wa-avatar-N-bg`, `--wa-avatar-N-ink`, N = 0–7, light and dark) and eight pairs in
  `apps/web/src/contrast.test.ts` at ≥ 4.5:1.
- [X] T014 [US1] Failing tests `apps/web/src/avatar/avatar.test.tsx`, then
  `apps/web/src/avatar/Avatar.tsx` `<Avatar callsign size="large|small" version?>` and classes in
  `apps/web/src/styles.css` (`.avatar`, `.avatar--large` 96 px, `.avatar--small` 28 px,
  `.avatar--c0`…`.avatar--c7`, round, no inline styles): the badge when `version` is null; an
  `<img loading="lazy" width height alt="">` of `/api/v1/avatars/<encoded callsign>?v=&size=`
  otherwise, switching to the badge on `error`; `aria-hidden` whenever it sits beside the callsign.
- [X] T015 [US1] Show `<Avatar>` beside the callsign (never replacing it): the signed-in header in
  `apps/web/src/frame/Layout.tsx`, the entrant page in `apps/web/src/pages/Entrant.tsx`, leaderboard
  rows in `apps/web/src/pages/Leaderboard.tsx` and results rows in `apps/web/src/pages/Results.tsx`;
  update their tests (badge present, callsign text unchanged). Keep tables readable at 320 px.

**Checkpoint**: US1 works with no server change (every `version` is null until US2/US5).

## Phase 4: User Story 2 - Upload a photo with a preview (P1)

**Goal**: an entrant chooses a photo, previews it at both sizes, and saves it to wait for approval.

**Independent test**: as a synthetic entrant, save a fixture photo: the account page shows it
waiting, the public pages still show the badge; Cancel stores nothing; unsafe files are refused.

- [X] T016 [US2] Failing tests `apps/worker/test/avatars/me.test.ts` for `PUT /me/avatar`,
  `GET /me/avatar/waiting`, `DELETE /me/avatar/waiting` and `GET /me` `avatar` (contracts/http.md):
  201 and one waiting row; saving again replaces it (one row, new id); every unsafe fixture → 422
  with its message and no row or audit; body over 80,000 bytes → refused before parsing; no
  session → 401; cross-origin → refused; suspended → 403; the 11th save in a day → 429 with the
  message; the waiting picture is `no-store, private` and 404 for anyone else (another entrant's
  session gets their own, never this one); audit `avatar.submit`/`avatar.withdraw` with detail
  `{ id, type, bytes, sha256 }` and no picture.
- [X] T017 [US2] `apps/worker/src/avatars/store.ts` `saveAvatar`, `withdrawAvatar` (batches per
  data-model.md, deleting any notice on save) and `apps/worker/src/http/routes/avatars.ts` (`PUT
  /me/avatar` with `assertSameOrigin`, `requireSession`, `readJson(request, MAX_BODY)`,
  `consumeLimit(LIMITS.avatar)`; `GET`/`DELETE /me/avatar/waiting`), registered in the router; `/me`
  gains `avatar` in `apps/worker/src/entrants/account.ts`. Pass T016.
- [X] T018 [P] [US2] Failing tests `apps/web/src/avatar/encode.test.ts`, then
  `apps/web/src/avatar/encode.ts` `renditions(drawFn)`: draws 256 and 64 canvases, `toBlob('image/webp',
  q)` falling back to `image/jpeg` when the blob's type isn't WebP, stepping q from 0.85 to 0.5 until
  each fits its limit (error if not), returns two data URIs of the same type.
- [X] T019 [US2] "Your photo" section in `apps/web/src/pages/Account.tsx` (with
  `apps/web/src/pages/account.test.tsx`): current avatar, "Choose a photo" (`<input type="file"
  accept="image/png,image/jpeg,image/webp,image/*" capture="user">` with a visible label), files over
  25 MB or undecodable → plain message; the editor (T022) opens with both previews; Save (disabled
  while saving, with a status message) and Cancel; after saving, "Waiting for approval" with the
  waiting picture and a Withdraw button; server messages shown through `ErrorSummary`.
  *Done without `capture="user"`: on many Android phones it opens the camera with no way to pick
  an existing photo; without it phones offer both. The section is `apps/web/src/avatar/YourPhoto.tsx`;
  `AvatarEditor.tsx` starts with the centred frame and both previews, and T022 adds the controls.*

**Checkpoint**: photos can be saved and withdrawn; they wait (US5 makes them show).

## Phase 5: User Story 3 - Basic editing before saving (P1)

**Goal**: move, zoom, quarter turns and reset, with mouse, touch and keyboard; phone photos the
right way up; previews exactly what is saved.

**Independent test**: a wide fixture photo zoomed, moved and turned once saves the framed part the
right way up; the same using only the keyboard.

- [X] T020 [P] [US3] Failing tests `apps/web/src/avatar/frame.test.ts`, then
  `apps/web/src/avatar/frame.ts` (pure): `cover(w, h, rotation)` scale; `clamp(state)` so the
  picture always covers the square at any zoom 1–4 and rotation 0/90/180/270; `zoomAt`,
  `move(dx, dy)`, `rotate()`, `reset()`; `drawParams(state, outSize)` for `drawImage`.
- [X] T021 [P] [US3] Orientation: load with `createImageBitmap(file, { imageOrientation: 'from-image' })`
  in `apps/web/src/avatar/load.ts`, with a test that the EXIF orientation-6 fixture produces a
  portrait bitmap (skipped where the test environment can't decode; covered by T034).
- [X] T022 [US3] `apps/web/src/avatar/AvatarEditor.tsx` with `apps/web/src/avatar/editor.test.tsx`:
  a square viewport canvas with the round guide, pointer drag (mouse, pen, touch; `touch-action:
  none` by class), a labelled zoom slider, wheel and `+`/`-`, arrow keys to move, "Turn" and
  "Reset" buttons (and `R`), large and small preview canvases drawn from the same `drawParams`;
  every control labelled, visible focus, `aria-live` status for turns and zoom; saves through T018.

**Checkpoint**: US2 + US3 give the full entrant flow up to "waiting".

## Phase 6: User Story 5 - Organisers approve, reject or remove photos (P1)

**Goal**: organisers decide on waiting photos and remove approved ones; approved photos show
everywhere.

**Independent test**: reject with a reason (entrant sees it, badge stays), save again, approve (photo
shows on the entrant page, header and leaderboard), remove with a reason (badge returns); all
audited.

- [X] T023 [US5] Failing tests `apps/worker/test/avatars/organiser.test.ts` for
  `GET /organiser/avatars`, `GET /organiser/avatars/:id/image`, `POST …/:id/approve`,
  `POST …/:id/reject`, `POST /organiser/avatars/remove` (contracts/http.md): 404 for entrants and
  signed-out visitors; approve replaces the approved row with a new id, deletes the waiting row and
  bumps every contest the player is in; approve or reject of a replaced, withdrawn or decided id →
  409 and nothing changes (the whole batch guarded); reject and remove write the notice; reasons
  1–300 characters; each decision audited with the reason.
- [X] T024 [US5] `approveAvatar`, `rejectAvatar`, `removeAvatar` in `apps/worker/src/avatars/store.ts`
  (one guarded batch each, `bumpPlayerContestsStmt` on approve and remove) and the organiser routes
  in `apps/worker/src/http/routes/avatars.ts` via `requireOrganiser`/`organiserWrite`/`reasonOf`. Pass
  T023.
- [X] T025 [US5] Failing tests then `GET /avatars/:callsign` in `apps/worker/src/http/routes/avatars.ts`
  (`apps/worker/test/avatars/public.test.ts`): approved and active only; 404 for none, waiting only,
  suspended, deleted, or stored bytes that no longer pass; a year's cache only with the current `v`;
  `HEAD`; a callsign with `/` encoded; headers from T011.
- [X] T026 [US5] Avatar versions in views: `LEFT JOIN avatars a ON a.player_id = p.id AND a.state =
  'approved'` with `p.status = 'active'`, giving `avatar: a.id | null`, in
  `apps/worker/src/public/boards.ts`, `apps/worker/src/public/entrant.ts` and
  `apps/worker/src/public/results.ts` (joined at response time; the stored revision untouched), with
  tests in `apps/worker/test/public/avatars-views.test.ts`: the version appears after approval, the
  cached board JSON is rebuilt by the bump, and a 200-row board uses the same number of D1 queries
  as before (SC-006). Wire `version` into the web `<Avatar>` calls from T015.
- [X] T027 [US5] Attention: `avatarsWaiting` and the `avatars-waiting` item (link
  `/organiser#avatars`, command `npm run admin -- avatars pending`) in
  `apps/worker/src/organisers/attention.ts`, counted in `/me/roles`; tests in the existing attention
  test file.
- [X] T028 [US5] Organiser page section "Avatars waiting" (id `avatars`) and "Remove a photo" form
  in `apps/web/src/pages/Organiser.tsx`, with `apps/web/src/organiser/organiser.test.tsx`: each
  waiting photo at the large size (from the organiser image route), callsign, time sent, Approve,
  Reject with a required reason (`ConfirmDialog`), the 409 message shown; remove by callsign with a
  reason.
- [X] T029 [US5] Account page notice in `apps/web/src/pages/Account.tsx`: "An organiser rejected /
  removed your photo: <reason>" with Dismiss (`POST /me/avatar/notice/dismiss`, route and test in
  `apps/worker/src/http/routes/avatars.ts` / `me.test.ts`).
- [X] T030 [P] [US5] Command line: `avatars pending | approve <id> | reject <id> | remove <CALL>` in
  `scripts/entrants/commands.ts` and the group in `scripts/admin/help.ts` (contracts/cli.md), calling
  the T024 services; tests in `scripts/entrants/avatars.test.ts`; `status` line in
  `scripts/admin/status.ts`.

**Checkpoint**: the full feature for P1: badge, upload, edit, approval, display.

## Phase 7: User Story 4 - Change or remove my photo (P2)

**Goal**: replace a photo (the approved one shows until the new one is approved), withdraw a waiting
one, or remove the approved one.

**Independent test**: with an approved photo, save another (old still shows), approve (new shows,
old deleted); remove (badge shows, photo deleted).

- [X] T031 [US4] Failing tests then `DELETE /me/avatar` (`removeAvatar` by the entrant, bump,
  audit actor `entrant:<id>`) in `apps/worker/src/http/routes/avatars.ts`, extending
  `apps/worker/test/avatars/me.test.ts`: replacing keeps the approved row until approval; old rows
  are gone after replace, withdraw and remove (FR-017).
- [X] T032 [US4] Account page: "Change photo", "Remove photo" (confirm) and "Withdraw" in
  `apps/web/src/pages/Account.tsx`, with tests; after any change the header avatar updates from `/me`.

## Phase 8: Polish and cross-cutting

- [X] T033 [P] Account states: `deleteAccount` deletes `avatars` and `avatar_notices` in
  `apps/worker/src/entrants/deletion.ts`; suspension and restore bump the player's contests if they
  don't already; `exportFor` in `apps/worker/src/entrants/export.ts` gains `avatar: { approved,
  waiting }` as data URIs with dates; tests in the existing deletion, suspension and export tests.
- [X] T034 End-to-end `tests/e2e/avatars.spec.ts` (desktop and phone projects) following
  quickstart.md §2, including the orientation fixture opening portrait, axe on the account and
  organiser pages, keyboard-only editing, and 320 px; add the account editor to
  `tests/e2e/a11y.spec.ts`'s page list.
  *Done: the editor's axe and target-size check runs in `avatars.spec.ts` (it needs a photo chosen
  first); `/account` itself, with "Your photo", is already in `a11y.spec.ts`. Public pages are checked
  as a new visitor, since a browser may reuse them for 30 seconds.*
- [X] T035 [P] Docs: `docs/FREE_TIER_BUDGET.md` "Avatars" line (research R14); requirement rows
  FR-001–FR-025 in `docs/TRACEABILITY.md`; the help page section on photos in
  `apps/web/src/pages/Help.tsx`; README feature list.
- [X] T036 [P] Screenshots: retake any README screenshot that now shows avatars (header,
  leaderboard, entrant page) from a local rehearsal with synthetic badges only.
  (Entrant and leaderboard retaken; home, results and phone results came out identical, because
  their visible parts show no avatars. Taken with the rehearsal's 2027 test clock.)
- [X] T037 Full checks: `npm test`, typecheck, lint, format, build within the bundle budget (the
  editor lazy-loaded with the account page if needed), `check:no-duplicates`, `check:kit-pin`,
  e2e; then `/speckit-converge`. The PR carries a `## Rollback` section (migration 0015); ask the
  owner before pushing and before merging (merging deploys).
  (2,366 unit tests and every check passed; largest chunk 149.0 KB of 150 KB. Only the avatars e2e
  ran locally at first; CI's full e2e then caught two failures: the photo chooser overflowed
  /account at 320 px (file inputs now `min-width: 0`), and organiser.spec's "Waiting" heading
  also matched "Photos waiting" (now exact). Full e2e rerun locally before merging. Converge not
  run. The owner approved push and merge once tests pass.)

## Dependencies

- **Setup → Foundational**: T002 → T005 → T006 → (owner approves the kit release) → T007.
  T008, T009, T010 (after T007), T011 (after T010).
- **US1** (T012–T015) needs nothing from the server and can start right after Setup.
- **US2** needs Phase 2. **US3** needs T018 and T019's page shell; T020/T021 can start any time.
- **US5** needs US2's store (T017). Its display part (T025, T026) is what makes photos visible.
- **US4** needs US5 (approval) for its replace scenario.
- **Polish** last; T034 needs every story.

```text
Setup ─▶ Foundational ─┬─▶ US2 ─▶ US3
   │                   └─▶ US5 (after US2's store) ─▶ US4 ─▶ Polish
   └─▶ US1 (web only) ──────────────────────────────────────▶
```

## Parallel opportunities

- Setup: T002, T003, T004 together.
- Foundational: T009 alongside T008; T010 and T011 after the kit pin.
- US1: T012 and T013 together, then T014, then T015.
- US2/US3: T018, T020 and T021 (pure web modules) alongside the Worker work in T016–T017.
- US5: T030 (command line) alongside T028 (organiser page) once T024 is done.
- Polish: T033, T035, T036 together.

## Implementation strategy

1. **MVP = US1** (badges everywhere): visible value with no stored data and no security surface.
2. **Kit release**: T005–T006, then ask the owner to approve radio-kit v0.5.0.
3. **US2 + US3 + US5 together** form the first release of photos: none of them is useful alone,
   because a saved photo only shows once approved. Ship them in one PR after the e2e run (T034).
4. **US4** can follow in the same PR or the next.
5. Every push, merge and the kit tag waits for the owner's go-ahead; merging deploys the live site.
