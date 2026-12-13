# Implementation Plan: Year on the Air motion and music

**Branch**: `033-wrapped-motion-music` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/033-wrapped-motion-music/spec.md`

## Summary

This feature makes 029's story feel like an event, with richer motion and a soundtrack. Nothing
about the published figures or the share picture changes.

- **Motion inside the cards:** CSS keyframes only, switched on by 029's `.wrap--animate` class,
  so reduced motion turns them all off in one place. Elements are staggered with `data-*`
  buckets, never inline styles (CSP `style-src 'self'`). The world map lights up in 24
  west-to-east bands. The summary (and the club's members card) gets a once-a-visit finale (R1–R3).
- **Transitions between cards:** each card id maps to one of six transitions in a small table.
  The arriving card takes it at once. The leaving card stays behind as an `inert`, `aria-hidden`
  "ghost" for at most 0.7 s and is replaced by any later move, so input is never blocked and
  nothing queues. Going back uses mirrored keyframes (R4, R5).
- **Music:** an `<audio>` element runs through a Web Audio gain node, so fades work everywhere,
  including iOS, where an element's own volume is read-only. Loading starts only when a story
  opens, and only if the visitor hasn't muted it before. Playback starts on the first activating
  event in the story (`pointerup`, `click`, `keydown`). A "Music on/off" button sits on the
  player, and the choice is kept in `localStorage`. The music fades out on the last card, on
  leaving, and on muting, and pauses while the tab is hidden (R6–R10).
- **Where the track lives:** installation data in D1, not in the public repo. Pixabay's licence
  doesn't allow handing the file out on its own, and other clubs choose their own music.
  Migration 0019 stores the file in ≤ 96 KB chunks. The organiser uploads it with
  `wrapped music set` (audited). `GET /api/v1/wrapped/music?v=` serves it with byte ranges, as
  Safari needs. The title, artist, licence and version ride in the settings the site already
  loads, so the Help credit and the player cost no extra query (R11–R14).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: no new packages. The browser's `HTMLAudioElement` and Web Audio
(`AudioContext`, `MediaElementAudioSourceNode`, `GainNode`), radio-kit's existing `openD1`, router
and settings helpers.

**Storage**: D1 migration `0019_soundtrack.sql`: `soundtrack_chunks (seq, bytes)`. The track's
details are kept as the `wrapped.music` setting row. See [data-model.md](data-model.md).

**Testing**:

- Vitest `worker` (workerd + D1): the music endpoint (full, ranges, 416, versions, none set),
  statements and rows read per request, and `config` carrying the credit.
- Vitest `admin-node`: `wrapped music set | show | clear` (type sniffing, the 2 MB cap, chunking,
  audit, dry run).
- Vitest `web` (jsdom): the transition table covers every card id; the ghost is inert and
  replaced on a fast move; reduced motion renders no ghost or finale; the finale plays once. The
  sound controller is tested with fake `Audio` and `AudioContext`: no play before a gesture, mute
  kept, fades, hidden tab, last card, no button with no track, "unavailable" on error. Help shows
  the credit.
- Playwright e2e: on desktop and phone, reduced motion gives zero running animations on every
  card; the track isn't requested on the home page; the sound button works by keyboard and
  `data-sound` states change; axe and reflow pass on every card; and the share picture is
  unchanged.

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the
React web app.

**Project Type**: a web application (Worker API and React SPA) in the existing monorepo.

**Performance Goals**:

- transitions under 0.7 s and entrances under 3 s;
- only `transform`, `opacity`, `clip-path` and `stroke-dashoffset` are animated, which the
  compositor handles cheaply;
- the music endpoint stays under 1 ms CPU for a whole-file copy.

**Constraints**:

- **CSP:** unchanged. `default-src 'self'` covers media, and there are no inline styles.
- **Main chunk:** ≤ 150 KB (146.2 KB with 030). Only the `config` type and the Help credit touch
  it.
- **Story chunk:** grows by ≤ 15 KB gzipped (SC-005).
- **Music endpoint:** ≤ 2 statements and ≤ 21 rows read per request.
- **Uploading the track:** writes ≤ 25 rows.

**Scale/Scope**:

- one track per installation, ≤ 2,000,000 bytes (the live one is 1,519,000 bytes, 16 chunks);
- 20 member stories for 2026, with up to 16 cards each and 4 club cards.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | A full track fetch is 1 statement and 16 rows read, and the browser caches it as immutable, by version. Ranges read only the chunks they need. The upload writes ~18 rows. No new Cloudflare product. | Pass |
| II. Portable deployments | The track and its credit are installation data uploaded by the organiser. With none set, a fork has no music and no button. Nothing club-specific is in code. | Pass |
| III. Contests are data | No contest logic touched. | Pass |
| IV. Deterministic scoring | No scoring or figures touched. Motion is display only. | Pass |
| V. Published results frozen | Editions and figures are unchanged, and so is the share picture (FR-014). | Pass |
| VI. Shared foundations | Nothing generic enough for radio-kit: byte ranges over chunked rows are used once. Noted in R13, to move if War Machines ever needs it. | Pass |
| VII. Security and privacy | Upload only by the local admin command, with type sniffing, a size cap and an audit. The endpoint is read-only with bounded ranges. The mute choice stays on the device. No personal data. | Pass |
| VIII. Test-first | Failing tests come first for the endpoint, the command, the transition table and the sound controller. The e2e checks reduced motion on every card. | Pass |
| IX. Accessible, on-brand | Reduced motion means no motion. The text is there from the start. WCAG 1.4.2 audio control. Keyboard-usable button with its state in words. Colours are tokens. Nothing flashes more than 3 times a second (2.3.1). | Pass |
| Engineering constraints | No new dependency. One forward-only migration with a rollback note. An additive `/api/v1/` endpoint and config field. ADR-0032. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Steps that need the owner at the time:

- uploading the track to the live site (`wrapped music set --env remote`, a live write);
- merging, which deploys.

## Project Structure

### Documentation (this feature)

```text
specs/033-wrapped-motion-music/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R15
├── data-model.md        # Phase 1: migration, setting, audit actions, browser state
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # GET /wrapped/music, config.music
│   ├── cli.md           # wrapped music set / show / clear
│   └── ui.md            # transitions table, entrances, finale, sound button and states
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
migrations/0019_soundtrack.sql

apps/worker/src/wrapped/music.ts          # read the track: metadata, ranges over chunks
apps/worker/src/http/routes/wrapped.ts    # GET /wrapped/music
apps/worker/src/settings.ts               # the 'wrapped.music' setting → config.music
apps/worker/src/http/routes/config.ts
apps/worker/test/wrapped/music.test.ts

scripts/wrapped/music.ts                  # set / show / clear, sniffing, chunking, audit
scripts/wrapped/commands.ts, scripts/admin/help.ts, scripts/admin/dispatch.ts
scripts/wrapped/music.test.ts

apps/web/src/wrapped/
├── Player.tsx           # transitions, ghost, finale-once, sound button, gesture start
├── motion.ts            # card id → transition; west-to-east bucket helper
├── sound.ts             # the sound controller (no React): load, gesture, fades, visibility
├── SoundButton.tsx
├── cards.tsx, cards/more.tsx, cards/charts.tsx, Club.tsx   # data-* hooks for entrances
├── wrapped.css          # entrances, transitions, finale, sound button
└── *.test.tsx           # motion, sound, player
apps/web/src/pages/Help.tsx              # the credit, from config.music
apps/web/src/theme.css, contrast.test.ts # tokens for the sound button over each gradient

tests/e2e/wrapped.spec.ts                # reduced motion, no track on home, sound button
docs/decisions/0032-year-on-the-air-motion-and-music.md
docs/FREE_TIER_BUDGET.md, docs/TRACEABILITY.md, docs/OPERATIONS.md, README.md
```

**Structure Decision**: the existing layout. Serving the track sits next to 029's wrapped routes,
the command next to 029's `wrapped` commands, and all browser work in the lazy story chunk. The
sound controller is plain TypeScript, so it can be tested without React.

**Dependency on 030**: 030 (PR #27) takes migration 0018 and ADR-0031, so this feature uses 0019
and 0032. Rebase onto main after 030 merges.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| A table and an endpoint for one audio file | The track can't be committed to a public MIT repo (licence), and each club picks its own | A static file in `public/` would publish the track in the repository; a gitignored file wouldn't reach the GitHub deploy |
| Byte ranges in the endpoint | Safari won't play media from a server that ignores `Range` | Fetching into a `blob:` URL needs `media-src blob:` in the CSP, and decoding the whole track in Web Audio holds ~45 MB in memory on phones |
