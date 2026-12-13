# Tasks: Year on the Air motion and music

**Input**: Design documents from `specs/033-wrapped-motion-music/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and fail before the
code. Tests use synthetic callsigns (G4TST, M0TST) and 029's fixtures. Tests never use the real
track: they make a tiny silent WAV in code.

**Never commit the track.** The real MP3 stays on the owner's computer (research R11).

**Order**: US1 and US2 (motion, P1) need nothing on the server. US3 (music, P2) brings the
migration, the endpoint and the command. US4 (credit, P3) reads what US3 stores.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US4)

## Phase 1: Setup

- [X] T001 Rebase `033-wrapped-motion-music` onto `main` once 030 (PR #27) has merged. Then confirm
  that `migrations/0018_activity.sql` and `docs/decisions/0031-organiser-activity.md` exist, so this
  feature takes 0019 and 0032. If 030 hasn't merged yet, carry on and rebase before the PR.
- [X] T002 [P] ADR `docs/decisions/0032-year-on-the-air-motion-and-music.md` covering:
  - CSS-only motion under `.wrap--animate`, with `data-*` buckets and no inline styles (R1);
  - the six transitions and the inert ghost card (R5);
  - music through `<audio>` and a Web Audio gain node, started on the first activating event (R6,
    R7);
  - the track as installation data in D1, chunked and served with byte ranges, because the repo is
    public and Pixabay's licence forbids handing out the file on its own (R11–R13).

  Link research R1–R15.

## Phase 2: Foundational (blocks US1 and US2)

- [X] T003 [P] Test `apps/web/src/wrapped/motion.test.ts` (fails first):
  - `TRANSITION` gives a transition from `'zoom' | 'sweep' | 'wipe' | 'flip' | 'rise' | 'slide'`
    for every member card id (hello, big, rhythm, bands, modes, world, newForYou, furthest, rarest,
    buddy, grids, outdoors, schemes, personality, short, summary) and every club card id (club,
    clubWorld, clubBands, members), matching research R5's table;
  - `transitionFor('unknown')` is `'slide'`;
  - `FINALE` is exactly `summary` and `members`;
  - `lonBucket` gives 0 for −180, 23 for 180 (clamped), 12 for 0, and clamps out-of-range values.
- [X] T004 Implement `apps/web/src/wrapped/motion.ts` with `Transition`, `TRANSITION`,
  `transitionFor(id)`, `FINALE` and `lonBucket(lon)` (`floor((lon + 180) / 15)`, clamped 0–23), as
  in data-model.md "Card motion". Make T003 pass.

**Checkpoint**: the motion table exists, and both P1 stories can start.

## Phase 3: User Story 1 - The cards come alive (Priority: P1) 🎯 MVP

**Goal**: every card has its own entrance that settles within 3 s. The text is there from the
start, there is a once-a-visit finale, and reduced motion means nothing moves.

**Independent Test**: step through a member's and the club's story. Each card has an entrance that
settles in under 3 s, and the summary plays the finale only once. With reduced motion, nothing
moves.

### Tests for User Story 1

- [X] T005 [P] [US1] Test `apps/web/src/wrapped/cards.test.tsx` (extend; fails first), checking that
  the cards render the entrance hooks from contracts/ui.md:
  - **rhythm:** the month bars carry `data-i` 0–11.
  - **bands:** the legend items and donut slices carry `data-i` / `data-slice`.
  - **modes:** the split bars carry `data-i`.
  - **world:** the worked dots carry `data-lon` equal to `lonBucket(lon)`, instead of 029's
    `data-i % 8`.
  - **schemes:** the medals carry `data-i`.
  - **summary:** the figures (`dl > div`) carry `data-i`.
  - **buddy:** both callsigns and the link carry their side classes.
  - **Text visibility:** every text element is present in the DOM at first render, before any
    timers run.
- [X] T006 [P] [US1] Test `apps/web/src/wrapped/player-motion.test.tsx` (new; fails first), using a
  `matchMedia` stub:
  - with motion, the root has `wrap--animate`;
  - arriving at `summary` the first time gives `wrap-card--finale`, and going back and forward again
    doesn't;
  - the same holds for the club's `members` card;
  - with `prefers-reduced-motion: reduce`, there is no `wrap--animate`, no `wrap-card--finale`, and
    `CountUp` shows the final figure at once.

### Implementation for User Story 1

- [X] T007 [P] [US1] In `apps/web/src/wrapped/cards/charts.tsx`:
  - `WorldDots` puts `data-lon={lonBucket(lon)}` on each worked dot;
  - `Donut` puts `data-slice={i}` on each slice;
  - add a `Burst` component: decorative (`aria-hidden`), rendered only with motion, made of 029's
    confetti bits with a burst class;
  - `Arc` gets a far-end class for the arrival pop;
  - `Badge`'s symbol gets `pathLength={1}` for drawing.
- [X] T008 [US1] Add the entrance hooks in `apps/web/src/wrapped/cards.tsx` (rhythm bars `data-i`,
  summary figures `data-i`, hello avatar and lead classes, the short card ripple), in
  `apps/web/src/wrapped/cards/more.tsx` (legend, split bars, top countries, facts, flags, medals
  `data-i`; buddy sides and link; outdoors hills and satellite classes) and in
  `apps/web/src/wrapped/Club.tsx` (club split bars `data-i`, members list `data-i` capped at 11). The
  summary and members cards render `<Burst />`. Make T005 pass.
- [X] T009 [US1] In `apps/web/src/wrapped/Player.tsx`, add a `finaleShown` ref per mount. The
  arriving card gets `wrap-card--finale` when `FINALE.has(card.id)`, motion is on, and the ref
  hasn't been set; then set it. Make T006 pass.
- [X] T010 [US1] Write the entrance keyframes in `apps/web/src/wrapped/wrapped.css`, all under
  `.wrap--animate`, following research R2's table:
  - **Big figures:** a bounce after the count-up; the hello avatar overshoots.
  - **Rhythm bars:** grow with `transform: scaleY` from the baseline, 12 delay rules 60 ms apart; the
    top month glows.
  - **Donut slices:** sweep in one after another (stroke-dashoffset), with `data-slice` delays.
  - **Split bars:** grow with `scaleX`.
  - **Map sweep:** 24 `data-lon` delay rules, 50 ms apart; 029's twinkle carries on afterwards.
  - **Rarest:** the spotlight pulses twice, no faster than 2 a second.
  - **Dropping in:** flags, facts and medals drop in by `data-i`.
  - **Buddy:** the sides slide in, and the link draws.
  - **Outdoors:** the hills rise, and the satellite crosses once.
  - **Personality:** the badge symbol draws.
  - **Finale:** `.wrap-card--finale` bursts, and the figures arrive 150 ms apart.

  Rules for all of these:
  - animate only `transform`, `opacity`, `clip-path` and `stroke-dashoffset`;
  - text animates only `transform`;
  - every entrance ends ≤ 3 s;
  - nothing repeats faster than 3 a second;
  - the `@media (prefers-reduced-motion: reduce)` block also sets these to `animation: none`.

**Checkpoint**: US1 works on its own with 029's existing slide between cards.

## Phase 4: User Story 2 - Transitions between cards (Priority: P1)

**Goal**: each card arrives with its own transition, mirrored going back, in under 0.7 s. Input is
never blocked and nothing queues.

**Independent Test**: step forward through a whole story and back. Each move has a transition that
mirrors going back. Holding → shows every card in turn with focus on each heading.

### Tests for User Story 2

- [X] T011 [P] [US2] Test `apps/web/src/wrapped/player-transitions.test.tsx` (new; fails first):
  - **Forward:** moving forward sets `data-transition` to `transitionFor(id)` and
    `data-direction="forward"` on the arriving card. Back sets `data-direction="back"`.
  - **Ghost markup:** the leaving card is rendered as `.wrap-ghost` with `aria-hidden="true"` and
    `inert`, and has no heading that takes focus.
  - **Ghost removal:** it disappears on `animationend`, or after 700 ms of fake timers.
  - **Fast moves:** two quick moves leave exactly one ghost (the card just left), and the third card
    shows. No card is skipped or shown twice.
  - **Focus:** it is on the arriving card's heading after each move.
  - **Swipes:** a left swipe gives `forward`.
  - **Reduced motion:** there is no ghost and no `data-transition`.
  - **Play:** pressing Play still advances every `PLAY_MS` with forward transitions.

### Implementation for User Story 2

- [X] T012 [US2] In `apps/web/src/wrapped/Player.tsx`:
  - track the direction of the last move, and keep `ghost: { card, transition, direction } | null`
    state, set on every move when motion is on;
  - render the ghost before the arriving card as
    `<div className="wrap-card wrap-card--N wrap-ghost" aria-hidden="true" inert>` holding the
    card's title and body, with no ref;
  - clear the ghost on `onAnimationEnd` (its own target only) or after a 700 ms timeout, cleared on
    the next move;
  - the arriving card keeps `key={card.id}` and gets `data-transition` and `data-direction`.

  Make T011 pass.
- [X] T013 [US2] Write the transition keyframes in `apps/web/src/wrapped/wrapped.css`, under
  `.wrap--animate`, one pair (forward and back) for each of `zoom`, `sweep`, `wipe`, `flip`,
  `rise` and `slide`, following research R5:
  - `sweep` uses `clip-path: inset()` and `wipe` uses `clip-path: circle()`;
  - `flip` uses `perspective` and `rotateY`, with `backface-visibility: hidden`.

  Every transition lasts ≤ 600 ms. Replace 029's `wrap-in` on `.wrap-card` with these. The ghost
  layout: `.wrap-ghost` is `position: absolute; inset: 0; pointer-events: none; z-index` below the
  card, with a matching exit animation (fade or scale out, mirrored for back), and
  `.wrap-card`'s container becomes `position: relative`. Reduced motion sets `animation: none` and
  hides `.wrap-ghost`.
- [X] T014 [US2] Tests `tests/e2e/wrapped.spec.ts` (extend), on desktop and phone (320 px):
  - **Normal motion:** step through the member's story and the club's story. Each arriving card has
    `data-transition`. Every running animation has `getComputedTiming().endTime ≤ 3000`, and the
    ghost's ≤ 700. Holding → reaches the last card with focus on its heading.
  - **Reduced motion** (`page.emulateMedia({ reducedMotion: 'reduce' })`): on every card,
    `document.getAnimations().length === 0`.
  - **Checks on every card:** axe and reflow pass.

**Checkpoint**: US1 and US2 together are the whole motion upgrade, shippable without music.

## Phase 5: User Story 3 - A soundtrack (Priority: P2)

**Goal**:
- The organiser uploads a track. Stories play it from the first tap, with a fade in and a Music
  button that's always visible and remembered.
- It fades out at the end or on leaving, and pauses when the tab is hidden.
- Other pages never fetch it.

**Independent Test**: set a track with the command, open a story, press →, and the music fades in
(`data-sound="playing"`). Mute it, reload, and it stays off with nothing downloaded. The home page
never requests the track.

### Tests for User Story 3

- [X] T015 [P] [US3] Migration test `apps/worker/test/wrapped/migration-0019.test.ts` (fails
  first):
  - the `soundtrack_chunks` table exists;
  - `seq` rejects values outside `CHECK (seq BETWEEN 0 AND 20)`;
  - `bytes` rejects an empty blob and one over `CHECK (length(bytes) BETWEEN 1 AND 98304)`.
- [X] T016 [P] [US3] Worker test `apps/worker/test/wrapped/music.test.ts` (fails first), with a
  helper that stores a synthetic 250,000-byte `audio/wav` in 3 chunks plus the `wrapped.music`
  setting. Cases, following contracts/http.md:
  - `200` with the whole file, byte for byte, and the headers `Accept-Ranges: bytes`,
    `Content-Type`, `Content-Length`, `Cache-Control: public, max-age=31536000, immutable` and
    `X-Content-Type-Options: nosniff`;
  - `206` for `bytes=0-1`, `bytes=98300-98310` (across chunks), `bytes=200000-` and `bytes=-10`,
    each with the right `Content-Range` and bytes;
  - `200` with the whole file for multi-range and malformed headers;
  - `416` with `Content-Range: bytes */250000` for `bytes=250000-`;
  - `404` with no track set, no `v`, or a stale `v`;
  - `HEAD` reads no chunks;
  - ≤ 2 statements per request (`countingDb`), and a single range reads only the chunks it touches;
  - an invalid setting (for example, `size` not matching the chunks) gives `404`.
- [X] T017 [P] [US3] Worker test `apps/worker/test/wrapped/music-config.test.ts` (new; fails first):
  - `config.music` is `null` with no setting;
  - with the setting, it is
    `{ url: '/api/v1/wrapped/music?v=<version>', title, artist, licence }`;
  - no new statement is added to the config request.
- [X] T018 [P] [US3] Admin test `scripts/wrapped/music.test.ts` (fails first), following
  contracts/cli.md:
  - **Refusals (exit 2), each with a plain message:** a missing file, over 2,000,000 bytes, an
    unknown type (a PNG), and an empty or longer-than-120-character title, artist or licence.
  - **Sniffing:** `ID3`, an MP3 frame sync, `OggS`, `RIFF…WAVE` and `ftyp` each give the right
    type.
  - **Without `--reason`:** the preview text, with nothing written.
  - **With `--reason`:**
    - chunks of exactly 98,304 bytes except the last, with no gaps from `seq` 0;
    - the setting's `value_json` has `version`, `type`, `size`, `chunks`, `sha256` (64 lowercase
      hex), `title`, `artist` and `licence`;
    - a `wrapped.music_set` audit row with target `"<title> by <artist>"` and detail
      `{ size, type, sha256, chunks, reason }`;
    - the rows written are recorded.
  - **Setting again:** replaces every chunk, and the version is strictly greater.
  - **`show`:** prints `Check: OK`, and reports a mismatch after one chunk is tampered with.
  - **`clear --reason`:** deletes the chunks and the setting, and audits `wrapped.music_clear`.
  - **`clear` with nothing set:** exits 0.
  - **Budget:** it stops before writing when today's allowance wouldn't cover it (exit 4).
- [X] T019 [P] [US3] Web test `apps/web/src/wrapped/sound.test.ts` (new; fails first), for the
  controller with fake `Audio`, `AudioContext`, `GainNode`, `localStorage` and `document`
  visibility, following data-model.md "Sound states":
  - `none` when there's no music: nothing is created;
  - `off` when storage says `'off'`: no `Audio` is created until `toggle()`;
  - `idle` after load, then `playing` after `gesture()`: `resume()` and `play()` are called inside
    it, and the gain ramps to 0.6 over 2 s;
  - a second `gesture()` does nothing;
  - `toggle()` from `playing` fades to 0 over 0.5 s, sets `off` and stores `'off'`; `toggle()` again
    stores `'on'` and plays;
  - `lastCard()` fades out over 3 s, then pauses (`ended`), and `toggle()` from `ended` plays again;
  - hiding the tab pauses (`paused`), and showing it again resumes with a 0.5 s fade only if it was
    playing;
  - `play()` rejecting gives `blocked`, and `toggle()` retries;
  - a media `error` event gives `error`;
  - `dispose()` fades out over 1 s, then pauses and closes the context;
  - with storage throwing, the choice is kept in memory;
  - with no `AudioContext`, the element's `volume` is stepped instead.
- [X] T020 [P] [US3] Web test `apps/web/src/wrapped/player-sound.test.tsx` (new; fails first), with
  `useApp` config fakes:
  - with `config.music` null, there is no Music button and no `Audio`;
  - with music set, the button reads "Music on" with `aria-pressed="true"`, and it sits in the
    player's top bar on every card;
  - the first ArrowRight or click in the player starts playback; Escape doesn't;
  - Space and Enter on the button toggle the music, not Play;
  - the root mirrors `data-sound`;
  - reaching the last card calls `lastCard()`, and unmounting calls `dispose()`;
  - the error state shows "Music unavailable" with `aria-disabled="true"`, still focusable.

### Implementation for User Story 3

- [X] T021 [US3] Migration `migrations/0019_soundtrack.sql`, exactly as in data-model.md:
  - `soundtrack_chunks (seq INTEGER PRIMARY KEY CHECK (seq BETWEEN 0 AND 20), bytes BLOB NOT NULL CHECK (length(bytes) BETWEEN 1 AND 98304))`;
  - the header comment gives the rollback (restore the D1 backup; the table is harmless left in
    place) and references 033 and ADR-0032.

  Make T015 pass. Then check that `npm run check:migrations` passes.
- [X] T022 [US3] In `apps/worker/src/settings.ts`, add `MUSIC_KEY = 'wrapped.music'`, and parse and
  validate its value as data-model.md says:
  - `version` an integer;
  - `type` in `audio/mpeg | audio/ogg | audio/wav | audio/mp4`;
  - `size` 1–2,000,000;
  - `chunks` = `ceil(size / 98,304)`;
  - `sha256` 64 lowercase hex characters;
  - `title`, `artist` and `licence` each 1–120 characters, trimmed.

  An invalid value is treated as not set and logs `wrapped.music_invalid`. Expose
  `settings.music`, and add `music: { url, title, artist, licence } | null` in
  `apps/worker/src/http/routes/config.ts`, plus the matching type in the web app's config type
  (`apps/web/src/lib/`). Make T017 pass.
- [X] T023 [US3] `apps/worker/src/wrapped/music.ts`:
  - `parseRange(header, size)` returns whole, `{start, end}` or unsatisfiable (single ranges only;
    multi-range or malformed gives whole);
  - `readMusic(db, settings, v, range)` queries
    `SELECT seq, bytes FROM soundtrack_chunks WHERE seq BETWEEN ?1 AND ?2 ORDER BY seq` for the
    chunks covering the range, and slices them into one `Uint8Array`.

  Add `GET` and `HEAD` for `/wrapped/music` to `apps/worker/src/http/routes/wrapped.ts`, with the
  statuses and headers in contracts/http.md, registered before `/wrapped/:year` so it isn't taken
  for a year. Make T016 pass.
- [X] T024 [US3] `scripts/wrapped/music.ts` with `set`, `show` and `clear`, following
  contracts/cli.md:
  - **Sniffing:** from the first 12 bytes.
  - **Checks:** 1–2,000,000 bytes; text 1–120 characters, trimmed.
  - **Chunking:** 98,304-byte chunks; the SHA-256 via `node:crypto`.
  - **Writing:** one `db.batch` that deletes the chunks, inserts them, upserts the setting (the
    version is `max(now, previous + 1)`) and writes the audit row (`c.actor`), then records the
    rows written.
  - **Before writing:** the budget check (exit 4, as `activity backfill`), and the preview text
    without `--reason`.

  Wire it up:
  - `scripts/wrapped/commands.ts`: `wrapped music …` is routed before year parsing;
  - `scripts/admin/dispatch.ts`: `set` and `clear` write only with `--reason`;
  - `scripts/admin/help.ts`: the three lines from contracts/cli.md.

  Make T018 pass.
- [X] T025 [US3] `apps/web/src/wrapped/sound.ts`, a plain TypeScript controller
  (`createSound({ url } | null, storage, doc)`) with:
  - `state` and `subscribe(fn)`;
  - `gesture()`, `toggle()`, `lastCard()` and `dispose()`;
  - the behaviour in research R6–R9: `<audio loop preload="auto">`, then
    `AudioContext → MediaElementAudioSourceNode → GainNode` at 0.6;
  - `visibilitychange` handling;
  - `localStorage['wa.wrapped.music']` stored with a try/catch fallback to memory.

  Make T019 pass.
- [X] T026 [US3] `apps/web/src/wrapped/SoundButton.tsx`: a `<button type="button"
  className="wrap-sound" aria-pressed>` with its visible text:
  - "Music on" or "Music off";
  - "Music loading…" while loading after a press;
  - "Music unavailable" with `aria-disabled="true"` after an error.

  Then, in `apps/web/src/wrapped/Player.tsx`:
  - take an optional `music` prop, and create the controller in an effect, disposed on unmount;
  - add capture-phase `pointerup`, `click` and `keydown` listeners on the root and the document.
    Not Escape, and not modifier-only keys. They call `gesture()`;
  - call `lastCard()` when `index === last`;
  - render `<SoundButton>` in a new top bar beside `.wrap-progress`;
  - mirror `data-sound` on the root.

  Pass `music={config?.music ?? null}` from `apps/web/src/wrapped/Story.tsx` and
  `apps/web/src/wrapped/Club.tsx`. Make T020 pass.
- [X] T027 [US3] Styles in `apps/web/src/wrapped/wrapped.css`:
  - the top bar layout (progress and button) at 320 px and up;
  - `.wrap-sound`: at least 24 × 24 px, visible focus, and the aria-disabled look.

  Add `--wa-wrap-sound-*` tokens in `apps/web/src/theme.css`, and contrast pairs for the button over
  each of the 15 card gradients in `apps/web/src/contrast.test.ts` (AA: 4.5:1 for text).
- [X] T028 [US3] Tests `tests/e2e/wrapped.spec.ts` (extend). The setup makes a 1-second silent WAV
  in the test and uploads it with
  `wrapped music set <tmp>.wav --title "Test tune" --artist "Test band" --licence "Test licence"
  --reason e2e` on the e2e database. Checks:
  - the home page's requests include no `/api/v1/wrapped/music`;
  - on a story, `data-sound` is `idle` before any input and `playing` after ArrowRight;
  - the Music button works by keyboard and gives `off`;
  - a reload keeps `off`, and no `/wrapped/music` request is made;
  - a `206` is returned for the element's range request;
  - axe passes with the button on every card.

  Clear the music afterwards (`wrapped music clear --reason e2e`), so other specs are unaffected.

**Checkpoint**: stories have music when a track is set, and none (no button) when not.

Note on T027: the Music button sits above the card, on the page's own background, so it keeps the
site's button colours: no new tokens or contrast pairs were needed.

## Phase 6: User Story 4 - Credit for the music (Priority: P3)

**Goal**: the Help page credits the track's title, artist and licence when one is set.

**Independent Test**: with the music set, open Help: the Year on the Air section names the title,
artist and licence. With none set, there is no music sentence.

- [X] T029 [P] [US4] Web test `apps/web/src/pages/help.test.tsx` (extend; fails first):
  - with `config.music` set, the Year on the Air section says "The stories play "<title>" by
    <artist> (<licence>)." and mentions the Music button;
  - with null, there is no such sentence.
- [X] T030 [US4] In `apps/web/src/pages/Help.tsx`, add the sentence from contracts/ui.md "Help page"
  in the `#wrapped` section, from `config.music`. Make T029 pass. Check that the main chunk stays
  ≤ 150 KB (`npm run build && npx tsx scripts/check-bundle.ts`).

**Checkpoint**: all four stories work.

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T031 [P] Docs:
  - `docs/FREE_TIER_BUDGET.md` § 033: the music endpoint at ≤ 2 statements and ≤ 21 rows read, with
    the measured rows for a whole fetch and a range; the upload at ~18 rows written.
  - `docs/TRACEABILITY.md`: FR-001–FR-016, FR-012a and SC-001–SC-007 mapped to T003–T030.
  - `docs/OPERATIONS.md`: a "Year on the Air music" section covering set, show and clear, never
    committing the track, and that a live upload is a live write.
  - `README.md`: one line.
- [X] T032 [P] Size checks:
  - The story chunk grows ≤ 15 KB gzipped: compare `npm run build` output with `main`'s and record
    both in `docs/FREE_TIER_BUDGET.md`.
  - The main chunk stays ≤ 150 KB.
- [X] T033 Check SC-007: `git diff main -- apps/web/src/wrapped/share.ts` is empty, and 029's
  `share.test.ts` and `share-buttons.test.tsx` pass unchanged.
- [X] T034 Update 029's documents where 033 changes them: `specs/029-year-wrapped/contracts/ui.md`
  (the reduced-motion and player sections point to 033's contract). Mark the spec and checklist
  current.
- [X] T035 The full local run before any push:
  - `npm test`;
  - `npm run typecheck`, `npm run lint` and `npm run format:check`;
  - `npm run check:migrations` and the other `check:*` scripts;
  - `npm run build` with the bundle check;
  - the rehearsal (`npm run rehearse`);
  - the WHOLE e2e suite, with `WA_E2E_PORT=8790 npm run test:e2e`.

  Record the counts.
- [X] T036 Walk through quickstart.md §§ 1–3 on the local site with the real track (from outside
  the repo), on desktop and a phone-sized window. Check smoothness by eye (SC-006). Then
  `git status` and `git ls-files` must show no audio file.
- [ ] T037 STOP: ask the owner before:
  - pushing the branch and opening the PR (it needs a `## Rollback` section, since it touches
    `migrations/`);
  - merging (deploys live);
  - uploading the track to the live site with `wrapped music set … --env remote --reason …` (a live
    write). Show the preview first.

## Results (2026-12-13)

- `npm test`: 2,775 passed, 2 skipped. Typecheck, lint, format and every `check:*` pass;
  `check:rollback-note` waits for the PR's description.
- The rehearsal: 14 of 14 steps. The whole e2e suite: 107 passed, 3 skipped (the usual three).
- Bundle: the main chunk is 146.3 KB of 150; the story's chunks are about 3.8 KB bigger.
- The real track on the local site: MP3, 1,519,743 bytes, 16 chunks, `Check: OK`; no audio file
  is tracked by git.
- Left for the owner: SC-006, smoothness on a real phone, by eye.

## Dependencies & Execution Order

- **Setup (T001–T002)**: T001 depends on 030 merging, but can be deferred to before the PR.
- **Foundational (T003–T004)**: blocks US1 and US2.
- **US1 (T005–T010)** and **US2 (T011–T014)**: both edit `Player.tsx` and `wrapped.css`, so do them
  one after the other (US1 then US2), though their tests (T005, T006, T011) can be written in
  parallel. T014 (e2e) also covers US1.
- **US3 (T015–T028)**: the server part (T015–T018, T021–T024) is independent of US1 and US2. The
  web part (T019–T020, T025–T027) touches `Player.tsx`, so it comes after T012.
- **US4 (T029–T030)**: needs `config.music` from T022.
- **Polish (T031–T037)**: after the stories it covers. T037 is last.

## Parallel Opportunities

- T002 alongside T003.
- US1 tests T005 and T006, and US2 test T011, together.
- US3 tests T015, T016, T017, T018, T019 and T020 together. Then the server implementations T021 →
  T022 → T023 run while T024 (the admin command) runs alongside.
- T029 alongside any US3 web task.
- Docs T031 and the size check T032 together.

```text
# US3 server and admin in parallel once the migration exists:
T022 settings/config  →  T023 endpoint
T024 admin command (independent files)
T025 sound controller (web, independent of the server)
```

## Implementation Strategy

- **MVP**: Phase 2 and US1, so the cards come alive. It ships with no server change at all.
- **Then US2:** the transitions. Together with US1 that is the full motion upgrade.
- **Then US3 and US4:** music and the credit. These need the migration, the command, and the
  owner's live upload after deploying.
- **Stop at any checkpoint** to show the owner a local preview. Each one leaves the story working.
