# UI contract: Year on the Air

## Routes (lazy chunk)

| Path | Shows |
|---|---|
| `/wrapped/:year/:callsign` | the member's story, "This one's private", or "Nothing to see here" |
| `/wrapped/:year` | the club card |

An alias link replaces the address with the registered callsign's (`history.replaceState`).

## The player

- Full-screen card area (`role="region"`, labelled "<callsign>'s <year> on the air"), a segmented
  progress bar (`aria-hidden`, with a visually hidden "Card 3 of 12").
- Controls: Back, Next, Play/Pause buttons (≥ 24 × 24 px targets, visible focus); left and right
  halves of the card act as Back and Next for pointer users; swipe; ArrowLeft/ArrowRight,
  Home/End, Space for Play/Pause.
- On each card change, focus moves to the card's heading; nothing is announced twice.
- No automatic advance until Play is pressed; Play advances every 6 s and stops at the end; any
  other control pauses it.
- `prefers-reduced-motion: reduce`: no slide between cards, no count-up, no confetti; final states
  shown at once.
- 033 adds each card's entrance, the transitions between cards, the finale, and the Music button
  above the cards: see [033's UI contract](../../033-wrapped-motion-music/contracts/ui.md).
- Each chart has a visually hidden text version (a list or table) next to it.
- Last card: Share (picture), Copy my link, and for visitors "See the club's year" and, when signed
  in, "See your own".

## Cards

As listed in spec US2, in that order, each left out when its block is missing (data-model.md). The
Hello card shows the avatar (`/api/v1/avatars/<callsign>?v=<version>&size=large`) or the site's
initials badge when there is none.

## Home banner

When `home.wrapped` is set: a bright banner at the top of the home page, "Your <year> on the air is
here" (signed in, with a story) or "<club>'s <year> on the air" (otherwise), linking to the story or
the club card. Dismissible for the visit.

## Account page

A "Year on the Air" section: three radio buttons (Public, Private, Don't make one) with a sentence
each, a Save button, and links to the member's published years.
