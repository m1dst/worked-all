# UI contract (021)

## Tokens (`apps/web/src/theme.css`)

Every colour is a token: the existing `--wa-*` names are kept where their role is unchanged, and
new ones are added. These are the values research R4 proposes; contrast.test.ts is the arbiter
and may darken or lighten a value, with the change noted beside it.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--wa-page` | `#fafafa` | `#0b1220` | page background |
| `--wa-surface` | `#ffffff` | `#111a2b` | cards, header, tables |
| `--wa-ink` | `#262626` | `#e8edf5` | text |
| `--wa-muted` | `#525252` | `#a9b6c9` | secondary text |
| `--wa-line` | `#e5e5e5` | `#24324a` | decorative dividers |
| `--wa-control` | `#737373` | `#8193ad` | control borders (≥ 3:1) |
| `--wa-blue` | `#1474c4` | `#6aaef0` | links and text actions |
| `--wa-blue-hover` | `#0f5c9c` | `#9cc9f5` | hover |
| `--wa-button` / `--wa-on-button` | `#1474c4` / `#fff` | `#1474c4` / `#fff` | filled buttons, table header |
| `--wa-cta` / `--wa-cta-hover` / `--wa-on-cta` | `#d7372a` / `#b52c21` / `#fff` | the same | Register only |
| `--wa-navy` / `--wa-navy-2` / `--wa-on-navy` | `#0b2a4a` / `#123c66` / `#fff` | `#0b2a4a` / `#0f3357` / `#fff` | banner gradient |
| `--wa-pill` | `rgb(255 255 255 / 15%)` | the same | frosted pill on the banner |
| `--wa-footer` / `--wa-on-footer` / `--wa-on-footer-muted` | `#171717` / `#f5f5f5` / `#a3a3a3` | the same | footer |
| `--wa-zebra` | `#f8fafc` | `#0e1726` | alternate table rows |
| `--wa-plate` | `#ffffff` | `#ffffff` | the plate behind the logo |

The status, medal, focus, shadow and backdrop tokens stay, re-tuned to pass in both themes.

`--wa-font-heading: 'Roboto Variable', system-ui, …` and `--wa-font: 'Inter Variable', system-ui, …`.

## Components (`apps/web/src/frame/`)

| Component | Contract |
|---|---|
| `Header` | `<header>`, sticky. Holds the brand (`BrandLogo`, plus "Worked All"), the `<nav aria-label="Main">` (uppercase links, `aria-current="page"` on the current section) and the Register button (`.btn--cta`) when signed out. |
| `BrandLogo` | With `clubLogoUrl`: `<img alt={clubName}>` on `.brand__plate`, wrapped in `<a href={clubUrl} rel="noopener">` when `clubUrl` is set. Without a logo, or after `onError`: the club name as text. Height 40 px (32 px at ≤ 900 px), max width 200 px (120 px). |
| `MobileMenu` | At ≤ 900 px: `<button aria-expanded aria-controls="site-menu">Menu</button>`. The panel closes on Escape, on a link click and on a route change, and focus returns to the button. No motion under `prefers-reduced-motion`. |
| `PageBanner` | `<section class="banner">` holding `.banner__pill` (text), the `<h1 tabIndex={-1}>` (keeps the existing focus-on-navigate) and an optional `<p class="banner__sub">`. The pages that use it don't render their own h1. |
| `Winner` | An inline SVG cup (`aria-hidden`) plus visible text: "Overall winner", or the place as "1st", "2nd" or "3rd" with the medal token. |
| `QrzLink` | Props `{ callsign, label?, compact? }`. Renders nothing if `baseCallsign` is null. `href="https://www.qrz.com/db/{BASE}"`, `target="_blank"`, `rel="noopener noreferrer"`. Accessible name: "{BASE} on QRZ.com (opens in a new tab)". With `compact`, the visible text is "QRZ" and the accessible name is the same. |
| `Footer` | Dark, with three columns that stack on a phone. **Club**: the name (linked to `clubUrl`), and the invitation line when `clubInvite` is set. **Site**: Help, Hall of Fame and Rules playground (the colour switch was removed on 2026-12-05; the site follows the device). **About**: the open-source credit (linked to `sourceUrl`), "Times in UTC", and the version line (`Version {v} ({build sha}) · built {date} UTC`, with the sha linked to `{sourceUrl}/commit/{sha}` only when `sourceUrl` is set). If `/version` fails, the version line is left out. |

## Where things go

| Page | Banner | QRZ |
|---|---|---|
| Contest (overview, rules, leaderboards, results, activity, changelog) | the pill is the club name; the title; the subtitle gives the dates and state | — |
| Leaderboard | (the contest banner) | the callsign links to the entrant page, then `QrzLink compact` |
| Results, revisions, awards | (the contest banner) | the callsign is a `QrzLink` |
| Entrant | (the contest banner) | "View {BASE} on QRZ.com" under the heading |
| Hall of Fame | pill "Hall of Fame"; the title; the subtitle "{n} years of club competitions" | each winner is a `QrzLink` |
| Archive scheme | pill "Hall of Fame"; the scheme's title; the subtitle "{year} · shown as published at the time" | each callsign is a `QrzLink` |
| Home | a banner with the club name and "Worked All"; the subtitle gives the season | the top entrants link as on the leaderboard |
| Others (help, sign-in, register, account, upload, playground) | none; a plain h1 | — |

Certificates keep their print layout. The header and footer are hidden in `@media print`.

## League tables (owner, 2026-12-05)

Leaderboards and past-results tables use the club website's league style (`table--league`):

- **The grid:** a boxed grid, a grey heading row, and the place and callsign columns bold on a tint.
- **Top in category:** the top score in each numeric column (a category, such as a mode or power
  class) is yellow, outlined in red, with hidden words "(top in category)". The owner renamed it
  from "top in column".
- **The winner:** the overall winner's total is solid red. A cup and the hidden words "overall
  winner" go beside the callsign; for category tables, the words are "winner".
- **The key:** a legend above the table names both marks.
- **Both themes:** the table keeps its light colours in dark mode, as on the club's site, which has
  no dark theme.
- **The red:** `#d7372a`, not the club's `#e8311a`, which is 4.3:1 with white text, under the 4.5:1
  needed.

