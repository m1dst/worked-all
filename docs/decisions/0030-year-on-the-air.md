# ADR-0030: Year on the Air: figures worked out offline, one small row per member, a public story with its own link

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 029 · **Research:** 029 R1–R15

## Context

The owner wants a "Wrapped" for members: each December, a colourful, animated, swipeable year in
review of what they worked in the club's schemes, with a link that includes their callsign so they
can just send it (owner, 2026-12-12). It must be as data-rich as the limits allow.

The site's principles shape the choice:
- the Free plan's 10 ms of CPU per request, which a year of contacts can't fit;
- no request to another site when a page loads, and the CSP `img-src 'self' data:`;
- deterministic, tested figures (Principles IV and VIII);
- the least personal data possible, but the owner chose public by default, including the callsigns
  on the QSO buddy and furthest-contact cards (owner, 2026-12-13);
- generic radio code in radio-kit (Principle VI);
- the main web chunk at 149.7 KB of its 150 KB budget.

## Decision

- **Worked out offline.** A pure module in the rules engine (`packages/rules-engine/src/wrapped/`)
  works out every figure from a member's contacts, their earlier contacts and the club's summaries.
  An organiser's command, `npm run admin -- wrapped <year> [publish|off|preview-picture]`, reads D1
  in local Node, previews, and publishes, as fun awards do (ADR-0027). Nothing runs in a Worker
  request or a scheduled run (R1).
- **Which contacts.** Stored contacts in the edition's period that lie in some contest's period and
  weren't excluded from it or disallowed, for active members, under their callsign or an approved
  alias, whoever uploaded them (R2).
- **Stored small.** One `wrapped_years` row per edition, one `wrapped_members` row per member
  (figures JSON, at most 8 KB, no contacts) and one `wrapped_club` row; migration 0017 (R6).
- **Public by default.** `players.wrapped_choice`: public, private, or none (don't make one). Every
  case with nothing to show gives the same page and response (R13).
- **The page.** One request of at most 2 statements and no scoring; `Cache-Control: no-cache` with
  an ETag, so a switch to private takes effect at once (R15).
- **A lazy story.** A route chunk with the story player and SVG/CSS cards; no chart, animation or map
  library; colours as theme tokens with contrast tests; reduced motion respected (R9, R10).
- **Link previews.** `run_worker_first` covers `/wrapped/*`; the Worker adds Open Graph tags to the
  SPA's `index.html` with `HTMLRewriter` (one statement). One picture per edition, drawn at publish
  in local Node with Playwright's Chromium (already a dev dependency), stored in D1 (R11).
- **Share picture.** Drawn in the member's browser with Canvas 2D (1080 × 1920), shared through the
  share sheet or downloaded; no SVG-to-canvas, so no tainting and no CSP change (R12).
- **Mode groups.** `modeGroup` in radio-kit v0.7.0 (R5).

## Consequences

- An edition is a snapshot: late uploads appear only after a republish, which the organiser may run
  in January.
- Every `/wrapped/*` page view costs a Worker request and one D1 read for its preview tags.
- The callsigns of stations a member worked appear on public pages for the first time; members can
  make theirs private.
- Clubs with fewer than 3 members taking part get no club card.

## Alternatives considered

- Working figures out in a Worker request or cron: can't read a year of contacts in 10 ms.
- Working them out in the member's browser: club comparisons need everyone's figures, and the link
  must show the same story to everyone.
- `@resvg/resvg-js` for the preview picture: a new native dependency that can't read the site's
  woff2 fonts.
- SVG drawn into a canvas for the share picture: taints the canvas in Safari and needs fonts inlined.
