# Research: Year on the Air motion and music

Decisions for [plan.md](plan.md). Each gives the decision, why, and what else was considered.

## R1. How the motion is written

- **Decision**: CSS keyframes in `wrapped.css`, all under `.wrap--animate`, the class 029's player
  sets only when the browser hasn't asked for reduced motion. Elements are staggered with
  `data-i` buckets and attribute selectors, as 029 already does for squares and map dots. Only
  `transform`, `opacity`, `clip-path` and `stroke-dashoffset` are animated. The existing
  `@media (prefers-reduced-motion: reduce)` block stays as a second guard.
- **Rationale**:
  - The CSP is `style-src 'self'`, and the project rule is no `style` props, so per-element delays
    can't be written inline.
  - Buckets in attribute selectors need no JavaScript, and one class turns everything off.
  - These four properties run on the compositor, so phones stay smooth (SC-006).
- **Alternatives**:
  - The Web Animations API (`el.animate`): it is allowed by CSP, but it's JavaScript per element
    and a second motion system beside 029's CSS.
  - A motion library: a new dependency and bytes in the story chunk.

## R2. Entrances, card by card

- **Decision**: each card's figures and drawings animate in within 3 s. Text never starts hidden:
  the words animate only `transform`, and an element that starts at `opacity: 0` is always a
  decorative, `aria-hidden` one.

  | Card | Entrance |
  |---|---|
  | hello | the waves ripple (029), the avatar scales in with a small overshoot, then the lead line rises |
  | big | the count-up (029), and the figure lands with a bounce (scale 1.15 → 1) when it finishes |
  | rhythm | the month bars grow from the baseline one after another (12 buckets, 60 ms apart); the top month glows |
  | bands | the donut slices sweep in one by one (dash offset per slice), and the legend items follow |
  | modes | the split bars grow left to right, one after another |
  | world | the map's worked dots light up in 24 west-to-east bands (R3), and the top countries rise in |
  | newForYou | the new places pop on the map, and the facts drop in one by one |
  | furthest | the arc draws (029); the far end pops when the line arrives; the distance counts up |
  | rarest | the spotlight dot pulses twice (at most 2 a second), and the flag drops in |
  | buddy | the two callsigns slide in from either side, and the link between them draws |
  | grids | the squares pop in waves (029, 10 buckets) |
  | outdoors | the hills rise, and the satellite crosses the sky once |
  | schemes | confetti (029); the medals pop in one after another |
  | personality | the badge pops (029); the symbol draws itself |
  | short | the lead rises, and a gentle ripple plays |
  | summary | the finale (R4) |
  | club | the count-up and bounce |
  | clubWorld | the west-to-east map sweep |
  | clubBands | the donut sweep and the split bars |
  | members | the finale (R4), with the callsigns rising in |

- **Rationale**: these meet FR-001 and FR-002. They also keep the rule that nothing flashes more
  than 3 times a second (WCAG 2.3.1).
- **Alternatives**: a single generic entrance for every card. That isn't what the owner asked for.

## R3. The map sweep's order

- **Decision**: bucket each point by longitude, `floor((lon + 180) / 15)`, giving 0–23 as
  `data-lon`. 24 CSS rules give each bucket a delay 50 ms after the one before, so the sweep takes
  1.2 s.
- **Rationale**: the published `world.points` are sorted by prefix and carry no first-worked time.
  Adding one would mean changing the engine and republishing 2026. A west-to-east sweep reads
  well and needs no new data. The spec was amended to match.
- **Alternatives**:
  - Order by first contact: needs new figures and a republish.
  - Order by prefix: reads as random.

## R4. The finale

- **Decision**: on the member's `summary` and the club's `members` card, there is a burst of
  confetti from the centre (029's confetti bits, with burst keyframes), and the figures (`dl > div`)
  arrive one by one, 150 ms apart. The player remembers in a ref that the finale has played, and adds
  `wrap-card--finale` only the first time that card appears in the visit.
- **Rationale**: FR-003 and acceptance scenario US1-4 (plays once).
- **Alternatives**: a canvas particle system. More code, and not needed.

## R5. Transitions between cards

- **Decision**: there are six transitions, each with mirrored keyframes for going back. The
  player puts `data-transition` and `data-direction` on the arriving card.

  | Transition | Forward | Cards |
  |---|---|---|
  | `zoom` | scales from 0.85 with a fade | big, club, summary |
  | `sweep` | a band of the next card's colour sweeps across (`clip-path: inset`) | bands, modes, clubBands, schemes |
  | `wipe` | a circular reveal from the centre (`clip-path: circle`) | world, clubWorld, newForYou, rarest |
  | `flip` | a rotateY half-turn in | personality, buddy |
  | `rise` | slides up from below | rhythm, grids, outdoors, members |
  | `slide` | slides in from the side (029's motion, faster) | hello, furthest, short, and any unknown id |

  The leaving card stays in the DOM as a ghost for the transition's length (≤ 0.7 s). The ghost is
  `aria-hidden="true"`, `inert`, takes no pointer events, and is drawn behind the new card. A move
  during a transition replaces the ghost with the card just left, and the new card arrives at once.
  The ghost is removed on `animationend` or after a 700 ms timeout, whichever comes first.

  Focus moves to the new heading straight away, as in 029. With reduced motion, no ghost is made and
  `data-transition` is left off.
- **Rationale**:
  - FR-004 and FR-005: input is never blocked, and nothing queues or skips.
  - Every card id has a transition, and an unknown one falls back to `slide`, so SC-001 holds for
    cards added later.
- **Alternatives**:
  - The View Transitions API: not in every supported browser, and React's DOM updates must be
    wrapped. That is fine as a later enhancement.
  - Waiting for the leaving card to finish before mounting the next: that blocks input.

## R6. How the music plays

- **Decision**: one `HTMLAudioElement` (`src` set to the versioned music URL, `loop = true`,
  `preload = 'auto'`), routed through `AudioContext → MediaElementAudioSourceNode → GainNode →
  destination`. Fades use `gain.setTargetAtTime` / `linearRampToValueAtTime`:
  - in over 2 s, to a level of 0.6;
  - out over 3 s at the last card;
  - out over 0.5 s on mute;
  - out over 1 s on leaving.

  Where `AudioContext` is missing, the element's own `volume` is stepped instead.
- **Rationale**:
  - iOS ignores `HTMLMediaElement.volume`, but a `GainNode` works there.
  - The element streams, so there's no 45 MB decoded buffer (a 127 s stereo track at 44.1 kHz,
    as float32).
  - Same origin, so there's no CORS taint on the media element source.
- **Alternatives**:
  - `decodeAudioData` on the whole file: the memory cost above.
  - A plain `<audio>` element without Web Audio: no fades on iOS.

## R7. Starting on the first interaction

- **Decision**:
  - When a story opens, the controller loads the track, unless the visitor muted it before or the
    installation has none.
  - Capture-phase listeners for `pointerup`, `click` and `keydown` on the player's root and the
    document start playback, on the first event that browsers treat as user activation. That
    means not `pointerdown` with touch, and not `Escape`.
  - Inside that same handler, `AudioContext.resume()` and `audio.play()` are called. If the promise
    rejects (for example, an autoplay policy), the state becomes `blocked`, and the next press of
    the sound button tries again.
- **Rationale**:
  - These are the activation-triggering events in the HTML standard, so the music starts on the
    visitor's first "next" (FR-008).
  - Nothing plays before that (SC-004).
- **Alternatives**: start only from the sound button. The owner chose the first tap.

## R8. Remembering the choice

- **Decision**: `localStorage['wa.wrapped.music'] = 'off' | 'on'`. It is read when the controller
  is made, and written only when the visitor presses the button. If storage is unavailable
  (private mode, or blocked), the choice is kept in memory for the visit. The choice is never
  sent to the server (FR-010).
- **Rationale**: the choice is per device and costs nothing. A missing value means "on", as
  agreed.
- **Alternatives**: a cookie, which would be sent to the server for no reason.

## R9. Fading out, pausing and leaving

- **Decision**:
  - **Last card** (superseded 2026-12-13: the owner asked for no end fade, so the music plays on):
    reaching it fades out over 3 s and pauses. Going back doesn't restart the music
    by itself, but the button shows "Music off" and a press starts it again.
  - **Hidden tab:** `visibilitychange` to hidden pauses at once, without a fade (no one hears it).
    Visible again resumes with a short 0.5 s fade-in, if the music was playing.
  - **Leaving:** unmounting the player fades out over 1 s on the still-live context, then pauses,
    closes the context and drops the element. A new story makes a new controller.
- **Rationale**:
  - FR-011.
  - Two tabs never play over each other, because a hidden tab is always paused.
- **Alternatives**: keeping the music across stories (member to club). That needs a controller
  that lives across routes, which isn't worth it.

## R10. The sound button

- **Decision**: a real `<button>` in the player's top bar, beside the progress bar, so it's on
  screen on every card on a phone without scrolling.
  - It has visible text, "Music on" or "Music off", and `aria-pressed` to match. That text is its
    accessible name, so voice control can use the visible words (WCAG 2.5.3).
  - While loading after a press, it says "Music loading…". After an error, it says "Music
    unavailable" and stays focusable with `aria-disabled="true"`, so a screen reader still finds
    it.
  - With no soundtrack set, there is no button.
  - Space and Enter on it don't trigger the player's own Space-for-Play, because 029's key handler
    already skips buttons.
  - It's ≥ 24 × 24 px, with visible focus, and colours as tokens over each card gradient
    (contrast tests).
- **Rationale**: FR-009 and WCAG 1.4.2.
- **Alternatives**: an icon-only button. That needs an extra label and is less clear.

## R11. Where the track lives

- **Decision**: installation data in D1, uploaded by the organiser, never committed.
- **Rationale**:
  - The repo is public under MIT. Pixabay's Content Licence forbids distributing content "on a
    standalone basis", and a raw MP3 in a public repo is exactly that.
  - Other clubs that fork will want their own music, or none (Constitution II).
  - The deploy runs from GitHub, so a gitignored file in `public/` wouldn't reach it.
- **Alternatives**:
  - Commit it with a licence note: breaks the licence.
  - A separate storage product (R2): breaks Constitution I.
  - Fetching from Pixabay: breaks the CSP and "nothing from another site".

## R12. Storing it in D1

- **Decision**:
  - `soundtrack_chunks(seq INTEGER PRIMARY KEY, bytes BLOB)`, each chunk 98,304 bytes (96 KiB)
    except the last, so the live track is 16 rows.
  - The details go in the `settings` row `wrapped.music` as JSON: `{version, type, size, sha256,
    chunks, title, artist, licence}`.
  - The command writes the chunks and the setting in one batch, so a half-written track is never
    served.
- **Rationale**:
  - Chunks keep every value far below D1's 2 MB value limit, and let a byte range read only what
    it needs.
  - The details in `settings` mean the everyday settings read already carries them. `config` and
    Help cost no extra query, and the player knows the URL and version before any request.
- **Alternatives**:
  - One 1.5 MB BLOB: near the limit, and every range would read it all.
  - A details table of its own: an extra statement on `config`.

## R13. Serving it

- **Decision**: `GET /api/v1/wrapped/music?v=<version>` returns:
  - `200` with the whole file, or `206` with `Content-Range` for a single `bytes=a-b`, `a-` or `-n`
    range;
  - `416` for a range outside the file;
  - `404` when no track is set or the version is stale (the current URL is in config).

  Headers: `Accept-Ranges: bytes`, `Content-Type` from the stored type, `Cache-Control: public,
  max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, and the API's usual
  `Content-Security-Policy: default-src 'none'`.

  Cost: 1 statement for the setting and 1 for `SELECT bytes FROM soundtrack_chunks WHERE seq
  BETWEEN ?1 AND ?2`. The whole file is 16 rows read. Multi-range requests are answered with the
  whole file (`200`), which the standard allows.
- **Rationale**:
  - Safari needs ranges for media.
  - Versioned, immutable caching means a visitor downloads the track once.
  - Daily cost: 20 members × a few views × 16 rows is tiny next to 5 M.
- **Alternatives**:
  - The Cache API in the Worker: adds code for a negligible saving.
  - Putting the code in radio-kit: used once. Move it there if War Machines ever needs it.

## R14. The command

- **Decision**:
  - `wrapped music set <file> --title <t> --artist <a> --licence <l> --reason <r>`:
    - sniffs the type from the file's first bytes: MP3 (`ID3` or a frame sync), Ogg (`OggS`),
      WAV (`RIFF…WAVE`) or MP4/M4A (`ftyp`);
    - refuses anything over 2,000,000 bytes or of any other type;
    - shows the size, type, chunk count and rows it will write, and writes only with `--reason`;
    - title, artist and licence are each 1–120 characters.
  - `wrapped music show`: the details, or "No music set".
  - `wrapped music clear --reason`: deletes the chunks and the setting.
  - Both writes are audited (`wrapped.music_set`, `wrapped.music_clear`).
  - The version is the upload's unix time, and the same second is bumped by 1.
- **Rationale**: the same shape as `settings logo set` and 029's `wrapped` commands. A live upload
  is a live write, so it needs the owner's approval at the time.
- **Alternatives**: an organiser page to upload it. Not worth a web form for a once-a-year file.

## R15. Proving it

- **Decision**:
  - **Reduced motion** (SC-003): the e2e test emulates `reduced-motion: reduce`, steps through
    every card of a member's and the club's story, and expects
    `document.getAnimations().length === 0`.
  - **Normal motion:** the same walk expects each arriving card to carry `data-transition`, and
    every animation to have `effect.getComputedTiming().endTime ≤ 3000`. The ghost's animations
    must be ≤ 700.
  - **No track on other pages:** the home page's requests include no `/wrapped/music`.
  - **Sound:** the e2e keeps Chromium's default autoplay policy (a gesture is required), so it
    checks:
    - `data-sound` stays `idle` until a key press, then becomes `playing`;
    - the button toggles it;
    - a reload keeps `off`.

    A tiny silent WAV made in the test is uploaded with the command.
  - **Share picture:** `git diff main -- apps/web/src/wrapped/share.ts` is empty, and 029's share
    tests still pass.
- **Rationale**: these turn the success criteria into automatic checks. Smoothness (SC-006) is
  checked by eye on a phone, as in 029.
