# UI (037)

## Home page, Contests list

When `config.notice` is set, the first item of `ul.cards` is the notice card:

```html
<li class="card card--notice">
  <h3>War Machines 2027</h3>
  <p class="tag" id="home-notice-where">On another site</p>
  <p>The club's 2027 contest runs on its own site.</p>
  <a class="btn" href="https://warmachines.sdarc.net" rel="noopener noreferrer"
     aria-describedby="home-notice-where">Go to War Machines</a>
</li>
```

- The heading is the same level (`h3`) as the contest cards' titles, and not a link, so the card
  does not lift on hover (only cards whose heading is a link do).
- No Enter button, top five, leaderboard link or entrant count.
- The link opens in the same tab. Its accessible description is "On another site".
- `card--notice` exists only as a hook for tests and for a later style; this feature adds no CSS
  unless the 320 px check shows long text overflowing (then `overflow-wrap: anywhere` on the card's
  text, using no new colours).
- The contest cards follow in their current order.

## Empty-list line

The line now sits after `ul.cards` (it used to come before it), so it follows the notice card.

| Notice shown | Worked All contests | Line under the cards |
|---|---|---|
| no | none | There are no contests to enter at the moment. (unchanged) |
| yes | none | There are no Worked All contests to enter at the moment. |
| either | some | no line (unchanged) |

## Before config loads

The card is not shown until `config` has loaded, so it never flashes in and out. The "Loading
contests…" line is unchanged.

## Nowhere else

No other page reads `config.notice`.
