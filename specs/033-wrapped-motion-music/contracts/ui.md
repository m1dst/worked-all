# UI contract: Year on the Air motion and music

This contract changes 029's [contracts/ui.md](../../029-year-wrapped/contracts/ui.md). Everything
not mentioned here stays as 029 has it:

- the routes, controls and keys;
- focus moving to the heading;
- Play advancing every 6 s;
- the text versions of the charts;
- the share picture.

## Motion switch

The player's root gets `wrap--animate` only when the browser hasn't asked for reduced motion (029).
Every keyframe added here is under that class. With reduced motion, there is:

- no `data-transition` and no ghost card;
- no finale class;
- no count-up;
- nothing animating at all (`document.getAnimations()` is empty).

## Transitions (research R5)

The arriving card gets `data-transition="<zoom|sweep|wipe|flip|rise|slide>"` and
`data-direction="forward|back"`, keyed by its card id in `motion.ts`. An unknown id gets `slide`.

The leaving card is rendered once more as the ghost:

- **Markup:** `<div class="wrap-card wrap-card--N wrap-ghost" aria-hidden="true" inert>`, with the
  card's content, but no `ref` and no heading focus.
- **Drawing:** behind the arriving card, with `pointer-events: none`.
- **Removal:** on its own `animationend`, or after 700 ms.
- **A move during a transition:** the ghost is replaced (the card just left), and the arriving card
  re-keys at once.

Durations: every transition is ≤ 600 ms, plus up to 100 ms of easing, so each is under 0.7 s
(FR-004).

## Entrances (research R2)

They are driven by classes and `data-*` hooks the cards render:

- `data-i` (0–11) on the month bars, legend items, split bars, figures and medals;
- `data-lon` (0–23) on the map's worked dots, replacing 029's `data-i % 8` twinkle bucket (the
  twinkle carries on after the sweep);
- `data-slice` on the donut slices.

Every entrance ends within 3 s. Text elements animate only `transform`, and start visible.
Decorative SVG may start at `opacity: 0`. Nothing flashes more than 3 times a second.

## Finale (research R4)

The first time in a visit that the `summary` or `members` card arrives, it gets
`wrap-card--finale`: a confetti burst from the centre, and the summary figures arriving 150 ms
apart. Later visits to that card in the same story mount show it settled.

## Sound button (research R10)

It is rendered only when `config.music` isn't null:

```html
<button type="button" class="wrap-sound" aria-pressed="true|false">Music on | Music off</button>
```

- **Placement:** in the player's top bar, next to the progress bar, on every card.
- **States:**
  - "Music loading…" (`aria-pressed` as chosen) while loading after a press;
  - "Music unavailable" with `aria-disabled="true"` after an error.
- **Pressing it:** toggles the choice, saves it in `localStorage['wa.wrapped.music']`, and plays
  (with a fade in) or fades out over 0.5 s.
- **Mirror:** the player's root carries `data-sound="<state>"` (data-model.md) for tests.
- **Space and Enter on the button:** they press the button and don't toggle Play.

## Music behaviour (research R6–R9)

- **When a story opens:** if `config.music` is set and the choice isn't `off`, an `Audio` element
  starts loading the track. The home page and every other page never request it.
- **The first gesture in the story** (`pointerup`, `click`, or a `keydown` other than Escape and
  modifiers) calls `AudioContext.resume()` and `play()`. The music then fades in over 2 s to 0.6.
- **On the last card:** nothing changes; the music plays on (amended 2026-12-13).
- **When the tab is hidden:** it pauses. When the tab is visible again, it resumes with a 0.5 s
  fade, if it was playing.
- **On leaving the story** (unmount): it fades out over 1 s, then the element and the context are
  released.
- **Looping:** the track loops.

## Help page

The Year on the Air section gains this, only when `config.music` is set:

> The stories play "<title>" by <artist> (<licence>). Turn the music off with the Music button;
> your choice is remembered on this device.
