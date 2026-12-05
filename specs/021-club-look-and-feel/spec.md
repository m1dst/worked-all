# Feature Specification: Club look and feel

**Feature Branch**: `021-club-look-and-feel`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Feature 021: Club look and feel (owner request 2026-12-05: "The styling of the site is not very nice. It should look modern and cool, like our new.sdarc.net website. We should also be able to have a club logo supplied like we did with War Machines. War Machines has a number of features in the footer we should adopt." and "When showing results, link callsigns to QRZ page."). Reviews done 2026-12-05 of War Machines and the club site source (live at new.sdarc.net). (1) Visual refresh of the whole site to match new.sdarc.net's style … (2) Club logo like War Machines … (3) Footer adopting War Machines' features … (4) QRZ links … Constraints: no new external services or third-party requests at page load; free-tier budget unchanged; no change to scoring or data; snapshots never edited by hand; synthetic data in tests; deploy only with the owner's go-ahead (main auto-deploys)."

## Context

Worked All went live on 2026-12-05 at workedall.sdarc.net. The owner finds its look plain next to
the club's new website (new.sdarc.net) and its sister site War Machines, and wants the three to
feel like one club.

Two reviews on 2026-12-05 set the direction:

- **new.sdarc.net** (the club website): a confident blue and white look. It has a white sticky
  menu bar with uppercase links, a red "Join" button, navy gradient banners at the top of each page
  with a small frosted label above the title, rounded bordered cards that lift slightly on hover,
  tables with a blue header row, Roboto headings over Inter text, and a dark footer. It has no dark
  theme.
- **War Machines**: the organiser can give the club's logo, which appears in the header and links
  to the club's website. Its footer carries an open-source credit, "Times in UTC", the rules and
  privacy links, an invitation for other clubs, and a version line.

Worked All already follows the constitution's "clean blue and white" identity (principle IX),
with every colour as a token, a light and a dark theme, and automated contrast and accessibility
checks (features 004 and 019). This feature restyles within those rules: new tokens and
components, the same pages and content.

Callsigns in results are plain text today, except on leaderboards, where each one links to its
entrant page. Radio amateurs look each other up on QRZ.com, and the owner wants results to link
there.

## Clarifications

### Session 2026-12-05

- Q: Where do the logo and website-address checks live? → A: in radio-kit; the owner approved
  releasing kit v0.2.0 (tag and push) once its tests pass.
- Q: SDARC's branding? → A: the same as War Machines: the new.sdarc.net logo PNG (50,606 bytes) and
  https://www.sdarc.net, set on the live site after deployment.
- Q: The footer's invitation for other clubs? → A: the owner's email address, as War Machines'
  footer shows it; held only in the installation's settings, not in the repository.
- Q: Leaderboard style? → A: like the club website's league tables (owner, after the first
  deploy): a boxed grid, yellow-and-red top scores, a solid red winner's total with a cup.
- Q: The colour switch? → A: removed (owner): the site follows the device's light or dark setting.
  This changes FR-010's "the visitor's light / dark / device choice".
- Q: Dark mode at all? → A: no (owner, later the same day): dark mode is removed entirely; the site is
  light only on every device. This replaces FR-010.
- Q: Should the source links appear while the repository is private? → A: yes, link to
  https://github.com/m1dst/worked-all anyway (the owner's choice); only people with access can
  open it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A visitor sees a modern site that looks like the club's (Priority: P1)

A member opens workedall.sdarc.net after visiting new.sdarc.net. The header, fonts, colours,
page banners, cards, tables and footer feel like the same club: modern, clean and consistent, on
a phone and on a desktop, in light or dark colours.

**Why this priority**: the owner's main request; every page and every visitor benefits.

**Independent Test**: open each public page (home, contest overview, rules, leaderboard,
results, entrant, Hall of Fame and an archive page, help, sign-in, register) at phone and desktop
widths in both themes, and compare with new.sdarc.net's header, banner, card, table and footer
styles. Run the contrast test and the accessibility checks.

**Acceptance Scenarios**:

1. **Given** any page, **When** it loads, **Then** the header is white (in light colours), stays
   at the top while scrolling, shows the club's logo or name, and lists the main sections in
   uppercase with the current page marked both visually and to assistive technology.
2. **Given** a phone-width screen, **When** the visitor opens the menu button, **Then** the
   sections drop down in a panel that can be used and closed by keyboard, and choosing a section
   closes it.
3. **Given** a contest, Hall of Fame or past-results page, **When** it loads, **Then** a navy
   banner shows a small label, the title and a subtitle (for a contest, its dates; for a past
   competition, its year and "as published").
4. **Given** a table of results, **When** it is shown, **Then** it has a blue header row, small
   uppercase headings and alternating row shading, scrolls sideways on a narrow screen without
   the page scrolling sideways, and marks winners with a symbol and words as well as colour.
5. **Given** the visitor chose dark colours, or their device prefers them, **When** any page
   loads, **Then** every element uses the dark palette with the same contrast guarantees.
6. **Given** a visitor who asks their device to reduce motion, **When** they hover or open
   menus, **Then** nothing slides, lifts or animates.
7. **Given** the main call to action for someone not signed in (register), **When** it is shown,
   **Then** it stands out in the club's red, as the "Join" button does on new.sdarc.net.

---

### User Story 2 - The organiser gives the club's logo and website (Priority: P1)

The organiser runs one command with the club's logo file, and another with the club's website
address. From then on the header shows the logo, which links to the club's website, and the
footer names the club with the same link.

**Why this priority**: the owner asked for it by name, and it is what makes each installation
look like its own club (constitution II: club-owned deployments).

**Independent Test**: on a local installation, set a synthetic logo and a website address with
the organiser commands, reload the site and check the header and footer; then clear the logo and
check the club name returns.

**Acceptance Scenarios**:

1. **Given** a PNG, JPEG or WebP file of at most 60,000 bytes, **When** the organiser sets it as
   the logo, **Then** it is stored, the audit trail records who set it and when, and the header
   shows it within about a minute.
2. **Given** an SVG, a file whose content isn't really an image of an allowed type (whatever its
   name says), or a file over 60,000 bytes, **When** the organiser tries to set it, **Then**
   nothing is stored and the message says why.
3. **Given** a logo is set, **When** the organiser clears it, **Then** the header shows the club
   name in text again and the audit trail records the change.
4. **Given** a website address starting http:// or https://, of at most 200 characters and with
   no user name or password in it, **When** the organiser sets it, **Then** the logo and the
   footer's club name link to it; any other address is refused with the reason.
5. **Given** no logo is set, or the logo fails to load, **When** a page is shown, **Then** the
   club name appears in its place, so the header is never empty or broken.
6. **Given** a logo drawn for a white background, **When** the dark theme is on, **Then** it sits
   on a light plate so it stays legible.
7. **Given** a visitor's browser has the logo already, **When** they open more pages, **Then** it
   isn't fetched again until the organiser changes it.

---

### User Story 3 - Results link each callsign to QRZ.com (Priority: P2)

A visitor reading a leaderboard, the final results, an entrant's page or a past competition
wants to know who a station is. They follow the callsign's QRZ.com link and the profile opens in
a new tab.

**Why this priority**: asked for by the owner; small, and useful on every results page.

**Independent Test**: on each results view, check each callsign offers a QRZ.com link to
`https://www.qrz.com/db/<callsign>`, that a portable call links to its home call, that it opens in
a new tab, and that a screen reader announces where it goes.

**Acceptance Scenarios**:

1. **Given** a past-results (archive) table or a final results table, **When** it is shown,
   **Then** each callsign links to its QRZ.com page.
2. **Given** a leaderboard, where each callsign already links to the entrant's page on this
   site, **When** it is shown, **Then** that link stays and a separate small QRZ.com link sits
   beside it.
3. **Given** an entrant's page, **When** it is shown, **Then** the callsign heading is followed by
   a link to that callsign's QRZ.com page.
4. **Given** a callsign with a portable or prefix part (for example `G0ZKK/P` or `EA8/G0ZKK`),
   **When** its QRZ.com link is made, **Then** it points at the home callsign (`G0ZKK`).
5. **Given** any QRZ.com link, **When** a screen reader reaches it, **Then** its name says it opens
   that callsign on QRZ.com in a new tab, and the link passes no information about this site
   (no referrer, no opener).
6. **Given** any page, **When** it loads, **Then** the site makes no request to QRZ.com or any
   other outside service; QRZ.com is contacted only when a visitor follows a link.

---

### User Story 4 - The footer carries the useful extras (Priority: P2)

At the bottom of every page a visitor finds who made the software, that times are in UTC, links
to the rules, help and privacy information and the rules playground, the club's name and website,
an invitation for other clubs when the organiser gives one, and which version is running.

**Why this priority**: adopts War Machines' footer as asked; helps visitors and helps the
organiser check what is deployed.

**Independent Test**: check the footer on any page in both themes and at phone width; set and
unset the invitation contact and the source link on a local installation and check the footer
follows.

**Acceptance Scenarios**:

1. **Given** any page, **When** the footer is shown, **Then** it says that times are in UTC,
   credits the software as open source, and links to help (rules and privacy) and the rules
   playground.
2. **Given** the club's website is set, **When** the footer is shown, **Then** the club's name
   links to it; without it, the name shows as text.
3. **Given** the organiser has given an invitation contact (an email address or web address),
   **When** the footer is shown, **Then** it reads "Would your club like to run Worked All?" with
   that contact; without one, the line is left out.
4. **Given** the site is deployed, **When** the footer is shown, **Then** a version line gives the
   version, the build and when it was built; the build links to its source change only when a
   public source address is configured.
5. **Given** the version can't be fetched, **When** the footer is shown, **Then** the rest of the
   footer still appears and nothing shows an error.

---

### Edge Cases

- **A very wide or very tall logo**: it is scaled to fit the header (no taller than the header's
  text line allows, no wider than about a third of a phone screen) without stretching.
- **A stored logo later found invalid** (for example after a manual database edit): the site
  ignores it and shows the club name.
- **A club name that is long**: it wraps or shortens with an ellipsis in the header without
  pushing the menu off screen at 320 px.
- **A callsign the QRZ.com link can't be made for** (not a valid callsign, such as a club group
  name in an old table): it shows as plain text with no link.
- **A past competition table with many columns** (up to 10 extra): it scrolls sideways inside its
  own frame; the page doesn't.
- **Printing a certificate**: certificates keep their own print layout; the new header and footer
  aren't printed on them.
- **Fonts not yet loaded or blocked**: text shows at once in a similar system font and swaps when
  the font arrives; nothing is invisible while waiting.
- **The repository is private** (as SDARC's is today): without a public source address, the
  credit and the version line show no links that would lead visitors to a page they can't open.

## Requirements *(mandatory)*

### Functional Requirements

**Look and feel**

- **FR-001**: The site MUST use the club's palette as design tokens only: brand blue (#1474c4) for
  links and actions, red (#d7372a) for the main call to action, navy (#0b2a4a) for banners, with
  neutral greys for text and surfaces. Each colour MAY be darkened or lightened where needed to
  meet contrast, and that adjustment is recorded beside the token.
- **FR-002**: Headings MUST use Roboto and body text Inter, served by the site itself with their
  licences included; no font comes from another service.
- **FR-003**: The header MUST be white in light colours, stay at the top while the page scrolls,
  show the club logo (or name) and the site's name, and list the main sections in uppercase with
  an underline that grows on hover; the current section MUST be marked visually and announced as
  current.
- **FR-004**: At narrow widths the sections MUST move behind a menu button that says whether it
  is open, opens a panel below the header, closes with Escape or by choosing a section, and keeps
  keyboard focus in a sensible order.
- **FR-005**: Contest pages, the Hall of Fame and past-results pages MUST open with a navy
  gradient banner holding a small frosted label, the title and a subtitle (contest dates; for a
  past competition, its year and that it is shown as published).
- **FR-006**: Cards (contest lists, summaries) MUST be rounded and bordered, and MAY lift slightly
  on hover; tables MUST have a brand-blue header row, small uppercase headings and alternating row
  shading.
- **FR-007**: Winners and podium places MUST be shown with a symbol and words (for example a cup
  and "Overall winner", or "1st"), never by colour alone.
- **FR-008**: The register call to action MUST use the red accent; every other button keeps the
  blue and white identity (constitution IX).
- **FR-009**: The footer MUST be dark in both themes, with light text meeting the contrast rules.
- **FR-010**: A dark theme MUST cover every element in the same spirit (navy and slate surfaces,
  lightened blue for links), and the visitor's light / dark / device choice MUST keep working.
- **FR-011**: All motion (hover lift, underline growth, menu opening) MUST stop when the visitor's
  device asks for reduced motion.
- **FR-012**: Every view MUST keep meeting the existing checks: WCAG 2.2 AA contrast for every
  colour pair in both themes, visible focus, keyboard use, labelled controls, no sideways page
  scrolling from 320 px, and the 019 automated accessibility checklist.
- **FR-013**: Page content, wording, routes and behaviour MUST stay as they are, apart from the
  additions in this feature.

**Club logo and website**

- **FR-014**: The organiser MUST be able to set the club logo from a file with an organiser
  command, clear it with another, and see whether one is set (its type and size).
- **FR-015**: A logo MUST be PNG, JPEG or WebP, judged by the file's content rather than its name,
  and at most 60,000 bytes; SVG and anything else MUST be refused with the reason.
- **FR-016**: The organiser MUST be able to set and clear the club's website address; it MUST
  start with http:// or https://, be at most 200 characters and contain no user name or password.
- **FR-017**: The first-time setup MUST accept the logo file and the website address as options,
  so a new installation can be branded in one run.
- **FR-018**: Setting or clearing the logo or website MUST be recorded in the audit trail with the
  organiser's name.
- **FR-019**: The site MUST serve the logo from its own address, so visitors' browsers keep it
  until it changes and then fetch the new one.
- **FR-020**: The header MUST show the logo (with the club's name as its text alternative) linking
  to the club's website when set; with no logo, or when it fails to load, it MUST show the club's
  name.
- **FR-021**: A stored logo that no longer passes the checks MUST be ignored, as if none were set.

**QRZ.com links**

- **FR-022**: Wherever the site shows a callsign as part of results (leaderboards, final results
  and award tables, entrant pages, Hall of Fame winners and past-results tables), it MUST offer a
  link to `https://www.qrz.com/db/<home callsign>`.
- **FR-023**: The home callsign MUST drop portable and prefix parts (`/P`, `/M`, `/MM`, `/QRP`,
  `EA8/…`, call-area digits) the way the scoring's callsign rules already do; a value that isn't a
  valid callsign MUST get no link.
- **FR-024**: Where the callsign already links within the site (to the entrant's page), that link
  MUST stay and the QRZ.com link MUST be a separate small link beside it.
- **FR-025**: QRZ.com links MUST open in a new tab, MUST NOT pass referrer or opener information,
  and MUST have an accessible name saying they open that callsign on QRZ.com in a new tab.
- **FR-026**: The site MUST NOT contact QRZ.com or any other outside service itself.

**Footer**

- **FR-027**: Every page's footer MUST show: an open-source credit, "Times in UTC", links to help
  (rules and privacy) and the rules playground, the club's name (linking to its website when set),
  and a version line (version, build, build time).
- **FR-028**: The organiser MUST be able to set and clear an invitation contact (an email or web
  address); when set, the footer MUST show "Would your club like to run Worked All?" with it.
- **FR-029**: The organiser MUST be able to set and clear a public source address (http or
  https); when set, the open-source credit and the build in the version line MUST link to it (the
  build to its exact change); when not set, neither shows a link.
- **FR-030**: If the version can't be fetched, the footer MUST still show everything else without
  an error.

**Limits**

- **FR-031**: Page loads MUST make no request to any outside service (fonts, logos and icons all
  come from the site).
- **FR-032**: The feature MUST NOT change scoring, stored results or any contest data.
- **FR-033**: Visual and accessibility test baselines MUST be recaptured by the tools, never
  edited by hand; tests use synthetic logos and callsigns.

### Key Entities

- **Club branding settings**: the club's logo (an image of an allowed type, with its size and when
  it last changed), website address, invitation contact and public source address. Each is
  optional and set by the organiser; each change is audited.
- **Site version**: the running version, build and build time, already published by the site.
- **QRZ.com link**: derived from a shown callsign (its home callsign); nothing is stored.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The owner, comparing Worked All with new.sdarc.net side by side, agrees they look
  like the same club (header, banner, cards, tables, footer, fonts and colours).
- **SC-002**: 100% of colour pairs used pass WCAG 2.2 AA contrast in both themes, and the 019
  accessibility checklist reports no new failures at every checked width.
- **SC-003**: No page scrolls sideways at any width from 320 px to desktop, in either theme.
- **SC-004**: An organiser brands a fresh installation (logo and website) in under 2 minutes with
  two commands, and the logo appears on the live site within 1 minute.
- **SC-005**: 100% of callsigns shown in results views offer a working QRZ.com link (home
  callsign), and 0 requests go to outside services when any page loads.
- **SC-006**: After the first visit, the logo is not downloaded again until it changes, and the
  site's requests and processing per visit stay within the free-tier budget recorded in
  FREE_TIER_BUDGET.md (no more than one extra small request on the first visit).
- **SC-007**: All existing tests keep passing, with only intended visual baselines recaptured.

## Assumptions

- The red call to action is an accent within the constitution's blue and white identity
  (principle IX), as on the club website; it is used for the register button only.
- new.sdarc.net has no dark theme, so the dark palette is designed here in the same spirit and
  shown to the owner with the light one.
- Roboto (Apache 2.0) and Inter (SIL OFL 1.1) can be bundled under licences compatible with the
  MIT licence (constitution IX).
- The logo rules match War Machines' (PNG, JPEG or WebP, at most 60,000 bytes, judged by content,
  no SVG) so one logo file works for both sites. War Machines' own code stays as it is; whether
  the logo checks move into radio-kit (constitution VI, one copy) is decided in planning.
- The club's website for SDARC is https://www.sdarc.net, as War Machines already uses; the owner
  sets it with the new command after deployment.
- SDARC's repository is private, but the owner chose to set the source address anyway
  (clarification 2026-12-05); other installations decide for themselves.
- QRZ.com profile addresses follow `https://www.qrz.com/db/<callsign>`. Visitors who aren't
  signed in to QRZ.com may see less detail; that is QRZ.com's choice.
- Certificates keep their own print design; this feature restyles the site around them, not the
  certificate itself.
- Merging to `main` deploys the live site automatically, so this feature is deployed only when
  the owner says so.
