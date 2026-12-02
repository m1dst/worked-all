# Contract: Pages (006)

All pages are in 004's frame (header, skip link, theme switch, footer) and use 004's theme tokens.
Each page has one `h1` that takes focus after navigation. Tables have captions and scoped headers
and scroll inside a wrapper at narrow widths.

| Route | Content |
|---|---|
| `/` | **Home.** Hero with the running contests: title, "N days left to upload", the top five, and a link. Published contests show "Opens 1 Jan 2027". Signed in: "Upload your log"; visitors: "Register" and "Sign in". Recent activity (10 lines) |
| `/contests/:id` | **Contest** with tabs Overview, Rules, Leaderboards, Activity and Changelog. The tabs are links with `aria-current`; each has its own URL (`/contests/:id/rules` …). 004's entry page stays at `/contests/:id/enter` |
| `/contests/:id/leaderboards/:board` | **Leaderboard.** A board switcher (a select labelled "Leaderboard"), a callsign search (live filter with a polite count: "3 of 41 entrants"), and a table with rank, movement, callsign (linking to the entrant page), club, total and breakdown columns. Column headers sort (`aria-sort`). Movement shows "▲ 2" with text "up 2 since last week". Medal colours appear only next to "1st/2nd/3rd" text (FR-024) |
| `/contests/:id/entrants/:callsign` | **Entrant.** Score card per board (rank, total, breakdown). Progress grid: entities × the board's other dimensions, ✓ worked and · needed, each cell with a text alternative ("Germany, 20m: worked"). The map (SVG with a title and "N of M worked") for geographic contests. Signed in as this entrant: "What you need next" (up to 20) and "Your contacts" (005) |
| `/hall-of-fame` | **Hall of Fame.** Years, newest first. Each scheme shows its winners; this site's contests show "In progress" or "Results pending" |
| `/hall-of-fame/:id` | **Archived scheme.** Title, year, note, "Shown as published at the time; not re-scored", a link to the original, and every table as published |
| `/help` | **Help.** Sections: exporting ADIF (Log4OM, N1MM Logger+, Logger32, MacLoggerDX, WSJT-X/JTDX, HRD Logbook, QRZ.com logbook), station and operator rules, aliases, replace, custom values, FAQs. A table of contents with in-page links |

**Navigation**: the header gains "Hall of Fame" and "Help". "Contests" (home) stays first.

**Empty states**:
- "No scores yet", when a board has no rows;
- "No callsign matches …", when a search finds nothing;
- "Not entered in this contest", for an unknown entrant page.

**Accessibility**: axe in both themes at desktop and 360 px; nothing scrolls sideways at 320 px;
keyboard journeys from home to a leaderboard, a search, an entrant page and the Hall of Fame.
