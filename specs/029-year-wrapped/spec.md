# Feature Specification: Year on the Air ("Wrapped")

**Feature Branch**: `029-year-wrapped`

**Created**: 2026-12-13 (from the owner's draft of 2026-12-12)

**Status**: Draft

**Input**: User description: "Like Spotify Wrapped: at the end of the year, give each member
statistics on what they managed to work. As data-rich as possible but within the limits, and
graphical, colourful and fun. People should be able to just send a link that includes their
callsign, so everybody can see their Wrapped. Animated, with graphics."

## Background

**The site only holds contacts that could count.** The upload page reads the member's log on their
own device and sends only contacts that could count in a scheme open to them (005;
docs/scoring.md); everything else never leaves the device. So the site sees a member's year
**in the club's schemes**, not their whole year on the air: with only Worked All Europe open, it
holds only European contacts, and a day with no stored contact may still have been a busy day on
air. Year on the Air MUST describe what the schemes collected and never suggest it is everything
the member did.

For the contacts it does hold, the site already knows a great deal:
for every contact the station and worked callsigns, time, band, mode and submode, locators,
propagation mode and satellite, POTA, SOTA, WWFF, IOTA and SIG references, power, and, through the
country file, each contact's country (DXCC entity), continent and CQ zone. Scheme results (007),
fun awards (026), certificates and avatars (027) are already there too.

Today members see that data scheme by scheme: leaderboards, progress grids and results. Nothing
looks back over **the member's whole year on the air**, across every scheme. Spotify's "Wrapped"
shows how well a personal, colourful, swipeable year in review gets shared and talked about. A
"Year on the Air" would give members a reason to upload all year, a talking point at the club's
Christmas dinner, and something to share in the club's group chats.

The site's principles apply: the Free plan only, no request to an outside service when a page
loads, the least personal data possible, accessible to everyone, and every change audited. Fun
awards already show the pattern for work that reads every contact: it **can't fit in a Free plan
request** (10 ms CPU), so it is worked out by an organiser's command in local Node and published
as a few small rows (026, research R6). Year on the Air follows the same pattern.

## Clarifications

### Session 2026-12-12

- Q: Who can see a member's Year on the Air? → A: Everyone, through a link that includes the
  member's callsign (e.g. `/wrapped/2026/M0ABC`), so members can just send the link. Callsigns,
  scores and contacts' countries are already public on the leaderboards. A member can make theirs
  private or opt out. The club card (US5) is public too.
- Q: How animated? → A: Very: every card has its own animation and graphics, and moving between
  cards is animated too, like a story app.

- Q: When does it come out? → A: In December, like Spotify Wrapped. The organiser publishes it in
  early December (draft: from 1 December), covering contacts dated from 1 January to a cut-off they
  choose (draft: 30 November, UTC). Contacts after the cut-off aren't in that year's edition. The
  organiser MAY republish in January to take in December, but doesn't have to.
- Q: Which contacts count? → A: The contacts the site holds, which are only contacts that could
  count in a scheme (see Background), dated in the period, under the member's registered callsign
  or an approved alias, after any judges' disallowances (007).

### Session 2026-12-13

- Q: Should the public link show the callsigns of stations the member worked (QSO buddy, furthest
  contact)? → A: Yes, to everyone, as drafted (FR-015b).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Swipe through my year (Priority: P1)

In early December, a signed-in member sees a bright banner on the home page: "Your 2026 on the air
is here". They open it and swipe (or tap, or press the arrow keys) through a story of full-screen,
colourful cards, each with one big number, a picture and a line or two of fun text, ending with a
summary card they can share.

**Why this priority**: This is the feature.

**Independent Test**: publish a Year on the Air for a rehearsal season (`npm run rehearse`), sign in
as a synthetic member, step through every card on a phone and a desktop, in light and dark themes,
with the keyboard and a screen reader, and check each figure against a hand-worked count of their
contacts.

**Acceptance Scenarios**:

1. **Given** a published year and a member with contacts in it, **When** they open it, **Then** they
   see the cards below in order, one at a time, with a progress bar along the top like a story.
2. **Given** a phone, **When** they tap the right or left half, or swipe, **Then** they move forward or
   back; on a computer, arrow keys and buttons do the same.
3. **Given** a card the member's contacts can't support (no locators, so no furthest contact; no
   POTA, so no outdoors card), **When** the story is built, **Then** that card is left out, not shown
   empty.
4. **Given** the browser asks for reduced motion, **When** the cards show, **Then** numbers appear
   without counting up and nothing slides or bounces.
5. **Given** a screen reader, **When** a card shows, **Then** its words and figures are read out in
   order, and every chart has a text version.
6. **Given** a member with fewer than a set number of contacts in the year (draft: 10), **When** they
   open it, **Then** they see a friendly short version ("A quiet year, but you were there: 7 contacts,
   3 countries") rather than cards full of tiny numbers.

---

### User Story 2 - The cards (Priority: P1)

The story is built from these cards, each shown only when the member's contacts support it. Each
has a headline figure, a graphic, and a playful line chosen from the figures.

| # | Card | What it shows | Graphic |
|---|---|---|---|
| 1 | **Hello** | Avatar, callsign, "Your 2026 in the club's schemes", and a line saying it covers their contacts in the club's schemes | Avatar over animated radio waves |
| 2 | **The big number** | Contacts in the club's schemes; change on last year; "more than N% of the club" | Number counting up |
| 3 | **Your rhythm** | Contacts in the club's schemes per month, and the month with the most; no "quietest month" (a month with none may just have had nothing that counted) | Colourful bar chart |
| 4 | **Bands** | Top band, how many bands, share per band, a band new to them this year | Donut chart in band colours |
| 5 | **Modes** | Top mode, CW, phone and digital split, modes new to them | Three stacked bars or a donut |
| 6 | **Around the world** | Countries worked, with flags for the top ones (028), continents (with a "worked all continents" badge), CQ zones | World map with worked countries lit up (the site's own map, 006) |
| 7 | **New for you** | Countries, zones and grid squares worked for the first time ever on the site | Map with the new ones sparkling |
| 8 | **Furthest contact** | Their longest contact in kilometres and miles, with whom and on which band; best kilometres per watt if power was logged | Great-circle arc on the map |
| 9 | **Rarest catch** | The country they worked that the fewest club members worked this year | Spotlight on one country, with its flag (028) |
| 10 | **Your QSO buddy** | The callsign they worked most often, and how many club members they worked | Two avatars or badges linked |
| 11 | **Grid squares** | 4-character squares worked | Grid of squares filling in |
| 12 | **Out and about** | POTA, SOTA, WWFF and IOTA references, satellite contacts | Hills, trees, islands and a satellite |
| 13 | **Your schemes** | Each scheme that ended in the year: their place, award, fun awards won, link to certificates | Podium and medals |
| 14 | **Your on-air personality** | One of a set of fun types, picked by fixed rules from their figures (e.g. The DX Hunter, The Ragchewer, The Band Hopper, The Collector, The Park Hunter, The All-Rounder) | A big illustrated badge |
| 15 | **Your year in one picture** | The six best figures on one card, ready to share | The share card (US3) |

**Why this priority**: The cards are what make it rich and fun.

**Acceptance Scenarios**:

1. **Given** a member's contacts, **When** each figure is shown, **Then** it matches the same count
   worked by hand from those contacts (golden tests per card).
2. **Given** a figure compared with last year or with "ever", **When** the member had no contacts in
   earlier years, **Then** the comparison is left out rather than shown as "new" for everything.
3. **Given** the club percentile, **When** it is shown, **Then** it compares only with members who
   had contacts in the year, and is rounded so it doesn't single anyone out (no "you're the only one").
4. **Given** the personality, **When** two members have the same figures, **Then** they get the same
   personality (fixed rules, no randomness), and every personality has a kind description.
5. **Given** the playful lines, **When** they are chosen, **Then** they depend only on the figures
   (for example "That's one contact every 9 hours"), never mock the member, and always make sense.

---

### User Story 3 - Share my year (Priority: P1)

On the last card, the member presses Share. On a phone the share sheet opens with a picture of
their summary card, ready for WhatsApp or Facebook; on a computer the picture downloads. They can
also share any single card.

**Why this priority**: Sharing is what made Wrapped spread.

**Acceptance Scenarios**:

1. **Given** the summary card, **When** the member presses Share, **Then** a PNG picture of it is
   made in their browser (phone story size, 1080 × 1920) and offered with the device's share sheet,
   or downloaded where there is none.
2. **Given** the picture, **When** it is made, **Then** it uses only the site's own fonts and
   pictures, includes the club's name and logo (021) and the site's address, and no request goes to
   any other service.
3. **Given** the last card, **When** the member presses "Copy my link", **Then** their link (US4) is
   copied, and on a phone the share sheet offers the link and the picture together.

---

### User Story 4 - Send a link with my callsign (Priority: P1)

Every member's Year on the Air has its own address with their callsign in it, such as
`https://<club site>/wrapped/2026/M0ABC`. They copy it from the last card and drop it in the club's
WhatsApp group, and anyone who taps it, signed in or not, gets the whole animated story. A member
who'd rather not can make theirs private.

**Why this priority**: The owner wants members to be able to just send a link, so everybody can see.

**Acceptance Scenarios**:

1. **Given** a published year, **When** anyone opens `/wrapped/2026/<callsign>`, **Then** they see that
   member's story, without signing in.
2. **Given** an alias, **When** someone opens the link with the alias instead of the registered
   callsign, **Then** they are sent to the member's own link.
3. **Given** the link pasted in WhatsApp, Facebook or a chat app, **When** it shows a preview, **Then**
   the preview reads "M0ABC's 2026 on the air" with the club's name and a ready-made picture for
   that year (one picture per year, made at publish, the same for everyone), so no picture is drawn
   per request.
4. **Given** a visitor watching someone else's story, **When** it ends, **Then** the last card invites
   them to see the club's year (US5) and, if they're a member, their own.
5. **Given** a member makes theirs private, **When** someone opens the link, **Then** they see a
   friendly "this one's private" page, not the figures, and the member can switch it back at any
   time.
6. **Given** a callsign with no Year on the Air (not a member, no contacts, opted out), **When**
   someone opens its link, **Then** they see the same "nothing to see here" page in every case, so
   the page doesn't reveal which.
7. **Given** a member who asks not to have one, **When** the organiser publishes the year, **Then**
   none is made for them, and they aren't counted in anyone else's "rarest catch" comparisons
   beyond the club totals.

---

### User Story 5 - The club's year (Priority: P2)

Anyone visiting the site in December sees the club's Year on the Air: total contacts by all members,
countries worked between them, the month with the most contacts, the bands and modes members used, a
map of everywhere the club reached, and how many members took part.

**Why this priority**: It celebrates the club as a whole and shows visitors what the club does.

**Acceptance Scenarios**:

1. **Given** a published year, **When** a visitor opens the club card, **Then** they see the club's
   figures and map, with no single member's figures shown except members who made theirs public.
2. **Given** fewer than a set number of members with contacts (draft: 3), **When** the year is
   published, **Then** the club card isn't shown, so no member can be worked out from it.

---

### User Story 6 - The organiser publishes it (Priority: P1)

The organiser runs `npm run admin -- wrapped 2026` to preview: which members get one, how many cards
each, and any figure that looks odd. They publish it with a reason, and can republish after late
uploads or correct it. Publishing turns on the home-page banner.

**Acceptance Scenarios**:

1. **Given** the preview, **When** the organiser runs it, **Then** it reads every contact in the
   year in local Node, writes nothing, and lists members, cards and totals.
2. **Given** publish, **When** it runs, **Then** it writes one small row per member and one for the
   club, records it in the audit log, and the banner shows.
3. **Given** a republish, **When** it runs, **Then** it replaces each member's row and the club's,
   and the audit log records both.
4. **Given** the organiser takes it down, **When** they run `wrapped 2026 off`, **Then** the banner
   and every page stop showing it, and the rows are deleted.

### Edge Cases

- A member who joined in the middle of the year: figures cover what they uploaded; "change on last
  year" is left out.
- A member with an approved alias: contacts logged under the alias count as theirs. Aliases have
  no dates on the site, so an alias approved late in the year still brings its earlier contacts in;
  a revoked alias's contacts don't count.
- Contacts the organiser imported for a member (025, such as the Scrabble 2026 re-run) count
  exactly like contacts the member uploaded.
- A deleted or suspended account: no Year on the Air, and their contacts still count in club totals
  only if account deletion (004) keeps them (it doesn't, so they don't).
- Contacts without locators: no furthest-contact or grid card; countries still come from callsigns.
- A country file change during the year: the figures use the country file in force at publish,
  recorded with the year.
- Ties for the top month, top band or QSO buddy: the earliest, or the first alphabetically, wins,
  so it's always the same.
- Very large logs (100,000 contacts): the preview and publish run in local Node with no CPU limit,
  and the published row stays small.

## Requirements *(mandatory)*

### Functional Requirements

**Working it out**

- **FR-001**: Each member's Year on the Air MUST be worked out from their contacts dated in the year
  (UTC), under their registered callsign and approved aliases, after judges' disallowances, using
  the country file in force at publish time.
- **FR-002**: The figures MUST be worked out only by an organiser's command running in local Node
  (`npm run admin -- wrapped <year>`), never in a Worker request or scheduled run, because reading a
  year of contacts doesn't fit the Free plan's CPU limit (as for fun awards, 026).
- **FR-002a**: Every card's wording MUST make clear it counts the member's contacts in the club's
  schemes (for example "contacts that counted", "in the club's schemes"), MUST NOT say the member
  sent them (an organiser may have imported them, 025), and MUST NOT claim or suggest
  figures about the member's whole time on air, such as days on air, streaks or quiet months.
- **FR-003**: The rules for every figure, playful line and personality MUST be fixed, documented and
  tested, so the same contacts always give the same Year on the Air.
- **FR-004**: Comparisons with the club (percentile, rarest catch) MUST use only members who had
  contacts in the year and didn't opt out, and MUST NOT reveal another member's figures.
- **FR-005**: "New for you" and "change on last year" MUST use the member's contacts from earlier years
  on the site; when there are none, those figures MUST be left out.

**Publishing and storage**

- **FR-006**: Publishing MUST write one row per member, holding only the figures the cards need
  (about 5 KB of JSON, never contacts), and one row for the club; the rows written MUST be counted
  in FREE_TIER_BUDGET.md.
- **FR-007**: Preview, publish, republish and take-down MUST be organiser commands with a reason,
  recorded in the audit log.
- **FR-008**: A member's page MUST load its figures in one request that reads one row and does no
  scoring, well within the Free plan's CPU limit.

**The cards**

- **FR-009**: Cards MUST be drawn by the site itself (SVG and CSS), with no chart library, map tiles,
  fonts or pictures from outside the site; the world map MUST reuse the site's own map (006).
- **FR-010**: The cards MUST be bright and colourful, each with its own bold colour scheme and
  gradient, while every word and figure meets WCAG AA contrast, in light and dark themes.
- **FR-011**: Every card MUST have its own animation and graphics: numbers counting up, charts
  growing, bands and modes spinning into a donut, the map lighting
  up country by country, the furthest-contact arc drawing itself, confetti for badges and awards.
  Moving between cards MUST be animated too. Animations MUST use CSS and SVG (no video and no
  animation library), keep to a smooth frame rate on a mid-range phone, and MUST NOT run when the
  browser asks for reduced motion (everything shows at once instead).
- **FR-012**: The story MUST work by touch, mouse and keyboard, MUST NOT advance on its own unless the
  member presses play, and MUST be usable with a screen reader, each chart having a text version.
- **FR-013**: A card MUST be left out when the member's contacts can't support it.

**Sharing and privacy**

- **FR-014**: The share picture MUST be made in the member's browser as a PNG, offered through the
  device's share sheet where there is one, and downloaded otherwise, with no outside service.
- **FR-015**: A member's Year on the Air MUST be public at `/wrapped/<year>/<callsign>`, which MUST work
  without signing in; the member MAY make it private at any time, or opt out before publish. A
  link with an approved alias MUST redirect to the registered callsign's link, and a callsign with
  nothing to show MUST give the same page whatever the reason.
- **FR-015b**: The public page MUST show the callsigns of the stations on the QSO buddy and
  furthest-contact cards, as the member sees them (owner, 2026-12-13). This is the only place the
  site shows anyone else a member's contacts, and a member who'd rather not can make theirs private.
- **FR-015a**: The page MUST give link previews (Open Graph title, description and picture) naming
  the member and the club, using one picture per year made at publish, not a picture per member
  or per request.
- **FR-016**: The club card MUST show only club totals and members who made theirs public, and MUST
  NOT be shown with fewer than a set number of members.

### Key Entities

- **Year on the Air**: year, the period covered (from, to), the country file version, published at,
  and whether it is showing.
- **Member year**: year, member, the figures for each card (JSON), and whether it's public (the
  default) or private.
- **Club year**: year, club totals and the club map's countries (JSON).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every figure on every card matches a hand-worked count for a set of golden test logs.
- **SC-002**: A member's Year on the Air opens and shows its first card in under 2 seconds on a
  mid-range phone, from one request to the site.
- **SC-003**: Publishing for a club of 100 members writes fewer than 200 rows and fits easily within
  the Free plan's daily allowance.
- **SC-004**: Every card passes the site's accessibility checks (019) in both themes, and the story is
  fully usable by keyboard and screen reader.
- **SC-005**: The share picture is made in under 3 seconds on a mid-range phone and needs no request
  to any other service.

## Assumptions

- The rehearsal season (`npm run rehearse`) gives enough synthetic contacts to test every card.
- The first edition is 2026. Its contacts are mostly the Scrabble 2026 re-run (025), which holds
  every member's 2026 Scrabble contacts, worldwide; Worked All Europe 2027 starts after it.
- Members' contacts from earlier years are on the site where they uploaded them; for a club's first
  year on the site, "new for you" and "change on last year" are left out.

## Out of scope

- Comparisons with other clubs.
- Video or music in the story.
- Emailing members (the site holds no email addresses); the home-page banner tells them.

## Dependencies

- 004 accounts and account deletion; 005 uploads (contacts held only where they could count);
  006 the progress map; 007 results and judges' disallowances; 021 the club's name and logo;
  025 contacts imported by the organiser; 026 fun awards (the local-Node pattern); 027 avatars;
  028 country flags.

