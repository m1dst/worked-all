# ADR-0032: Year on the Air motion in CSS, and music as installation data served from D1

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 033 · **Research:** 033 R1–R15

## Context

The owner likes Year on the Air (ADR-0030) and asked for three things (2026-12-13):

- livelier motion inside the cards;
- transitions between cards;
- background music, using a royalty-free Pixabay track the owner chose.

The music should start on the visitor's first tap, with a mute button that's always visible.

These constraints shape the choice:

- **The page's CSP:** `style-src 'self'`. Together with the project's rule against inline styles,
  per-element delays can't be written into the page.
- **Reduced motion:** it must mean no motion at all.
- **iOS:** an audio element's own volume is read-only there, so fades need another route.
- **Safari:** it won't play media from a server that ignores byte ranges.
- **Licence and portability:** the repository is public under MIT. Pixabay's licence forbids
  handing out a track "on a standalone basis", so the file can't be committed. Other clubs forking
  the site will want their own music or none (Principle II).
- **Cost and size:** the Free plan's per-request limits, and a main web chunk at 146 KB of its
  150 KB budget.

## Decision

- **Motion is CSS only.** It is written as keyframes under 029's `.wrap--animate` class, which the
  player sets only without reduced motion. Elements are staggered by `data-*` buckets in attribute
  selectors (`data-i`, `data-slice`, and `data-lon` in 24 west-to-east bands for the map). Only
  `transform`, `opacity`, `clip-path` and `stroke-dashoffset` are animated, and text moves but is
  never hidden. The summary and the club's members card get a finale once per visit (R1–R4).
- **Six transitions.** These are zoom, sweep, wipe, flip, rise and slide, each mirrored for going
  back. A table maps each card id to one of them, and an unknown id gets slide. The leaving card
  stays as an `inert`, `aria-hidden` ghost for at most 0.7 s. A further move replaces the ghost and
  shows the next card at once, so nothing blocks input or queues (R5).
- **Music.**
  - **Playback:** an `<audio>` element runs through `AudioContext → MediaElementAudioSourceNode →
    GainNode`, so fades work everywhere. The track streams rather than being decoded whole, which
    would take about 45 MB.
  - **Starting:** on the first activating event in the story (`pointerup`, `click` or `keydown`).
  - **The Music button:** a real button with "Music on/off" in words. The choice is kept in
    `localStorage`, never sent.
  - **Stopping:** the music fades out on leaving and on muting, and pauses while the tab is hidden
    (R6–R10). It plays on through the last card: the owner dropped the end fade on 2026-12-13.
- **The track is installation data in D1.**
  - **Storage:** chunks of 96 KiB in `soundtrack_chunks`, with its details (version, type, size,
    SHA-256, title, artist, licence) in the `wrapped.music` setting, so `config` and the Help credit
    cost no extra query.
  - **Upload:** the organiser uploads it with `npm run admin -- wrapped music set` (sniffed, at most
    2 MB, audited), in one batch.
  - **Serving:** `GET /api/v1/wrapped/music?v=<version>` serves it with single byte ranges and
    immutable caching, in at most 2 statements (R11–R14).
- **The share picture is unchanged.**

## Consequences

- A fork has no music and no Music button until its organiser uploads a track.
- Uploading to the live site is a live write and needs the owner's approval at the time.
- A whole fetch of the live track reads 16 rows. Visitors download it once per version.
- Byte ranges over chunked rows are used only here. If War Machines ever needs it, move it to
  radio-kit.

## Alternatives considered

- **Web Animations API or a motion library:** more JavaScript or a dependency, beside 029's CSS.
- **A static file in `public/`:** this would publish the track in the repository.
- **A gitignored file:** it wouldn't reach the GitHub deploy.
- **R2:** breaks Principle I.
- **Decoding the whole track with `decodeAudioData`:** about 45 MB on phones.
- **A `blob:` URL:** needs `media-src blob:` in the CSP.
- **Plain `<audio>` volume:** no fades on iOS.
- **Lighting the map in first-worked order:** needs new figures and a republish of 2026.
