# Feature Specification: Unofficial Fun Awards and Certificates

**Feature Branch**: `026-fun-awards`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Unofficial fun awards and certificates for a finished contest (first use: SDARC Scrabble 2026). Alongside the official results and certificates, issue unofficial "fun" award certificates computed from entrants' stored contacts, each clearly marked unofficial. The 17 awards: The Grinder (most QSOs); The Sniper (fewest QSOs per scoring month, among entrants who scored); The Long Hauler (longest single-contact distance); The Globetrotter (most countries worked); Never Off Air (most different days with a QSO); Lucky Charm (highest share of QSOs on a bonus); Night Owl (most QSOs 00:00–05:00 UTC); The Marathon (most QSOs in one UTC day); Iron Streak (longest run of consecutive days on air); Band Hopper (most bands); Mode Master (most modes); Zone Ranger (most CQ zones); Grid Collector (most 4-character grid squares); Island Hopper (most IOTA references); Miles per Watt (best distance divided by transmit power, contacts with a logged power only); Club Spirit (most QSOs with club members); Wordsmith (best single-QSO Scrabble letter score). Each award card shows the award name, the winner's callsign and a one-line figure (e.g. "18,534 QSOs", "11 scoring months from just 114 QSOs", "19,159 km to New Zealand", "240 countries worked", "QSOs on 304 different days", "35% of QSOs on a bonus"). Reference 2026 winners computed from the club's QSO export: Grinder M0IEP 18,534; Sniper G0EPC 114 QSOs in 11 months; Long Hauler G4ZAM 19,159 km; Globetrotter M0KYB 240; Never Off Air G4ZAM 304 days; Lucky Charm M0ACM 35%; Night Owl M1DST 234; Marathon M0KYB 1,007; Iron Streak G4ZAM 57 days; Band Hopper M0PBZ 14; Mode Master M9VGP and M0PBZ tied on 7; Zone Ranger 2E0LMI 41; Grid Collector G4ZAM 1,024; Island Hopper M0KYB 164; Miles per Watt 2E0LMI 1,844 km/W; Club Spirit M0PBZ 25; Wordsmith M0IEP 135. Awards whose data a contest's contacts don't carry (e.g. Scrabble score outside a Scrabble contest, IOTA when no contacts carry it) are not given. Open questions for the owner: ties (both get it, or a tie-break); whether awards apply to every contest or only Scrabble; whether awards appear on the public results page as well as certificates; whether the stored contacts already carry distance, CQ zone and IOTA or these must be derived."

## Background

The club hands out certificates for each contest's official awards at its Christmas dinner (007).
For Scrabble 2026, re-run on the site from members' logs (025), the owner also wants light-hearted,
unofficial awards that celebrate how people played rather than who scored most: the member with the
most contacts, the longest contact, the most days on air, and so on. The owner supplied six such
awards with a design (dark green cards with a gold label, the winner's callsign and one line of
figures); eleven more were proposed from what the logs record and accepted on 2026-12-11.

All seventeen were computed from the club's 2026 QSO export (41,153 contacts, 21 members) to check
they pick out a clear winner; the figures are listed in the Input above and in the table under
FR-004. They are a sanity check, not an acceptance target: the site computes each award from what it
stores and its own reference data, so some figures may differ slightly (see SC-002).

What the site stores for each contact already includes the worked callsign, time, band, mode, both
locators, IOTA reference and transmit power. It doesn't store country, CQ zone or distance; those
follow from the worked callsign through the country reference data the contest already uses (003,
020) and from the locators.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Preview the fun awards for a contest (Priority: P1)

Before the results are finalised, an organiser asks the site who would win each fun award. For each
award they see the winner (or joint winners), the figure the card would show, the runner-up, and,
where an award can't be given, the reason ("no contacts carry an IOTA reference"). Nothing is
written.

**Why this priority**: The organiser needs to check the awards are sensible before anything goes on a
certificate. It is also the whole computation, so it is the first thing to build and test.

**Independent Test**: In a local installation with the Scrabble 2026 re-run (025) in judging, run
the preview. Check that it lists all seventeen awards with a winner, figure and runner-up each, and
that the database is unchanged.

**Acceptance Scenarios**:

1. **Given** a contest in judging with stored contacts, **When** the organiser previews the fun
   awards, **Then** each of the seventeen awards shows its winner or joint winners, the card's
   figure and the runner-up, and nothing on the site changes.
2. **Given** a contest none of whose contacts carry the data an award needs (for example no IOTA
   references, or a contest that isn't scored on Scrabble letter values), **When** the organiser
   previews, **Then** that award is listed as not given with the reason.
3. **Given** two entrants equal on an award's measure, **When** the organiser previews, **Then**
   both are shown as joint winners.
4. **Given** the club's 2026 reference figures, **When** the organiser previews the Scrabble 2026
   awards, **Then** each award's winner and figure match the reference, or the preview's difference
   is explained by a documented difference in data (for example a country the reference data places
   differently).

---

### User Story 2 - Fun awards are fixed when the results are finalised (Priority: P1)

When the organiser finalises a contest that has fun awards switched on, the fun awards are worked out
from the final contacts (after judges' adjustments) and kept with the results revision, so they never
change by themselves. A results correction recomputes them in the new revision, and the earlier
revision's fun awards stay viewable.

**Why this priority**: Certificates must say the same thing every time they are opened, as the
official ones do (007).

**Independent Test**: Finalise a contest with fun awards on; change the country reference data and
rebuild; check the fun awards are unchanged. Publish a correction that disallows the winning contact
of the Long Hauler; check the new revision has a new Long Hauler and the earlier revision still shows
the old one.

**Acceptance Scenarios**:

1. **Given** a contest in judging with fun awards on, **When** the organiser finalises, **Then** the
   fun awards are stored with the final revision and match the preview made just before.
2. **Given** a contact disallowed by a judge's adjustment, **When** the fun awards are worked out,
   **Then** that contact counts towards no fun award.
3. **Given** a final contest, **When** reference data changes or the contest is rebuilt, **Then** its
   fun awards don't change.
4. **Given** a published correction, **When** it is finalised, **Then** the fun awards are worked
   out again for the new revision, and the earlier revision's fun awards are still viewable.
5. **Given** a contest with fun awards off, **When** it is finalised, **Then** no fun awards are
   worked out.

---

### User Story 3 - Print an unofficial certificate (Priority: P1)

Each fun award winner can print a certificate on A4 landscape in the style of the owner's design: the
award's name, the winner's callsign, the figure line, the contest and the date of the results. It is
clearly marked "Unofficial" so nobody mistakes it for an official award, and it carries a reference
that anyone can look up on the site's verification page, as official certificates do. The organiser
can print all of a contest's fun certificates in one go for the dinner.

**Why this priority**: Certificates are what the owner asked for.

**Independent Test**: Finalise a contest with fun awards; open a winner's fun certificate and
print-preview it as A4 landscape; look up its reference; print all fun certificates together.

**Acceptance Scenarios**:

1. **Given** a final contest with fun awards, **When** anyone opens a fun award winner's
   certificate, **Then** it shows the award's name, callsign, figure line, contest, results date,
   the word "Unofficial" and a reference, and prints on one A4 landscape page.
2. **Given** a fun certificate's reference, **When** someone enters it on the verification page,
   **Then** it shows what the certificate states and that it is an unofficial award.
3. **Given** joint winners, **When** the certificates are produced, **Then** each joint winner gets
   their own certificate, saying "joint".
4. **Given** an entrant who wins several fun awards (for example G4ZAM in 2026), **When** the
   certificates are produced, **Then** they get one certificate per award.
5. **Given** a correction that changed a fun award's winner, **When** someone looks up the earlier
   certificate's reference, **Then** it says the certificate belongs to an earlier revision.
6. **Given** a final contest, **When** the organiser asks for all its fun certificates, **Then**
   they get every fun certificate of the current revision as one printable document, one per page.

---

### User Story 4 - See the fun awards on the results page (Priority: P2)

On a final contest's Results tab, after the official podiums, a "Fun awards" section shows a card for
each fun award given, in the owner's design: the award's label, the winner's callsign and the figure
line. It says plainly that these are unofficial and don't affect the results.

**Why this priority**: Members enjoy seeing them; the certificates matter first.

**Independent Test**: Open a final contest with fun awards on a phone and a desktop; check the cards,
the unofficial note, the light and dark schemes, and an accessibility check.

**Acceptance Scenarios**:

1. **Given** a final contest with fun awards, **When** a visitor opens Results, **Then** a "Fun
   awards" section shows one card per award given, after the official results, with a note that
   they are unofficial.
2. **Given** a contest that isn't final, **When** a visitor opens Results, **Then** no fun awards
   are shown.
3. **Given** a final contest with fun awards off, **When** a visitor opens Results, **Then** there
   is no "Fun awards" section.
4. **Given** a 320-pixel-wide screen, **When** a visitor views the section, **Then** the cards
   stack in one column without scrolling sideways.

---

### User Story 5 - Choose which fun awards a contest gives (Priority: P3)

An organiser switches fun awards on for a contest and may leave some out (for example Night Owl), with
a reason, before finalising. The choice is recorded in the audit log.

**Why this priority**: The defaults (all seventeen, where the data allows) suit Scrabble 2026; choice
matters for later contests.

**Independent Test**: Switch fun awards on for a contest with two awards left out; preview and
finalise; check those two aren't given and the choice is in the audit log.

**Acceptance Scenarios**:

1. **Given** a contest not yet final, **When** the organiser switches fun awards on with a reason,
   **Then** the preview and finalisation include them, and the audit log records who, when and why.
2. **Given** an award the organiser left out, **When** the contest is finalised, **Then** that award
   isn't given and isn't shown.
3. **Given** a final contest, **When** the organiser tries to change its fun award choice, **Then**
   it is refused; a change needs a results correction (007).

---

### User Story 6 - Certificates that match the contest's theme (Priority: P2)

Every certificate for a contest, official, participation or fun, is drawn in a design that suits
the kind of game. A Scrabble contest's certificates spell the callsign in letter tiles, each showing
its value, with a tile-rack border. A bingo contest's certificates have a bingo-card motif. A parks
and peaks contest's have hills and trees, and a distance contest's have a great-circle arc. Other
contests keep the club's classic design. The owner asked for this on 2026-12-11 and left the
designs to the developer.

**Why this priority**: The certificates are handed out at the dinner, so they should look the part.
The certificates themselves (US3) matter first.

**Independent Test**: Finalise a Scrabble-style contest, a bingo contest and a contest with neither.
Open an award certificate, a participation certificate and a fun certificate of each, and
print-preview them. Each shows its theme, still fits one A4 landscape page and passes the
accessibility check.

**Acceptance Scenarios**:

1. **Given** a contest with a board scored by letter values, **When** anyone opens one of its
   certificates, **Then** the callsign is shown as letter tiles with their values from that
   contest's table, the plain callsign is still readable by a screen reader, and the page has the
   tile theme.
2. **Given** a bingo contest, a contest scored on parks or summits references, or a contest scored
   on distance, **When** anyone opens one of its certificates, **Then** it has that kind's theme.
3. **Given** a contest that matches none of the themes, **When** anyone opens one of its
   certificates, **Then** it has the classic design.
4. **Given** any theme, **When** the certificate is printed, **Then** it fits one A4 landscape page,
   the text keeps the site's contrast in print, and "Unofficial" stays prominent on fun
   certificates.

---

### Edge Cases

- **No eligible entrant**: an award nobody can win (every entrant's measure is zero, or no contact
  carries the data) isn't given. It isn't shown as "not awarded".
- **Ratio awards with tiny logs**: Lucky Charm counts only entrants with at least 20 contacts, so a
  single lucky contact can't win it. Miles per Watt counts only contacts with a logged transmit power
  above zero.
- **Unknown country**: a contact whose worked callsign the reference data can't place counts towards
  no country or zone award, and still counts towards the rest.
- **Missing locators**: a contact without both locators has no distance; it counts towards neither
  the Long Hauler nor Miles per Watt.
- **Club Spirit**: "club members" means callsigns on the contest's members list (004); a contact
  with oneself never counts. A contest with no members list doesn't give Club Spirit.
- **Disqualified entrants** win no fun award; their contacts don't count.
- **Contests without periods**: the Sniper needs a contest with scoring periods (such as monthly
  boards); other contests don't give it.
- **Contests not scored on letter values**: Wordsmith is given only where a board scores contacts on
  Scrabble letter values (023).
- **Contests without bonuses**: Lucky Charm is given only where some contacts can earn a bonus
  multiplier.
- **Time zone**: days, nights and streaks are counted in UTC, as the contest rules are.
- **Re-runs (025)**: fun awards for a re-run contest are worked out exactly as for any other contest.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An organiser MUST be able to switch fun awards on or off for a contest that isn't
  final, and to leave out named awards, with a reason; each change MUST be audited.
- **FR-002**: An organiser MUST be able to preview a contest's fun awards at any time before it is
  final, writing nothing. The preview MUST list each award with its winner or joint winners, figure
  line and runner-up, or the reason it isn't given.
- **FR-003**: Fun awards MUST be worked out only from the contest's stored contacts that count after
  judges' adjustments, of entrants with a final score who aren't disqualified, using the reference
  data versions frozen for the contest.
- **FR-004**: The site MUST offer these seventeen awards, measured as follows (the 2026 reference
  winner is from the club's export):

  | Award | Measure (highest wins unless stated) | Figure line | 2026 reference |
  |---|---|---|---|
  | The Grinder | contacts | "18,534 QSOs" | M0IEP |
  | The Sniper | among entrants who scored in the most periods, the fewest contacts | "11 scoring months from just 114 QSOs" | G0EPC |
  | The Long Hauler | the longest single contact's distance | "19,159 km to New Zealand" | G4ZAM |
  | The Globetrotter | different countries worked | "240 countries worked" | M0KYB |
  | Never Off Air | different UTC days with a contact | "QSOs on 304 different days" | G4ZAM |
  | Lucky Charm | share of contacts that earned a bonus (at least 20 contacts) | "35% of QSOs on a bonus" | M0ACM |
  | Night Owl | contacts between 00:00 and 04:59 UTC | "234 QSOs between midnight and 5 am" | M1DST |
  | The Marathon | most contacts in one UTC day | "1,007 QSOs on 28 March" | M0KYB |
  | Iron Streak | longest run of consecutive UTC days with a contact | "57 days on air in a row" | G4ZAM |
  | Band Hopper | different bands | "14 bands" | M0PBZ |
  | Mode Master | different modes | "7 modes" | M9VGP and M0PBZ, joint |
  | Zone Ranger | different CQ zones | "41 CQ zones" | 2E0LMI |
  | Grid Collector | different 4-character grid squares worked | "1,024 grid squares" | G4ZAM |
  | Island Hopper | different IOTA references | "164 islands" | M0KYB |
  | Miles per Watt | the best single contact's distance per watt | "1,844 km per watt" | 2E0LMI |
  | Club Spirit | contacts with club members | "25 QSOs with club members" | M0PBZ |
  | Wordsmith | the best single contact's letter score | "135 points from one QSO" | M0IEP |

  The figures and dates in the "Figure line" column are examples of the format; the actual figures
  come from the contest.
- **FR-005**: Equal measures MUST make joint winners; there MUST be no tie-break. Runners-up in the
  preview follow the same rule.
- **FR-006**: An award whose data the contest's contacts don't carry, or that no entrant can win,
  MUST NOT be given (see Edge Cases).
- **FR-007**: The same entrant MAY win any number of fun awards. Fun awards MUST NOT affect official
  awards, places, scores or the "one award per entrant" policy (007).
- **FR-008**: Finalising a contest with fun awards on MUST store its fun awards with the results
  revision; they MUST NOT change afterwards except through a results correction, which works them
  out again for the new revision and keeps the earlier revision's.
- **FR-009**: Each fun award winner MUST have a printable A4 landscape certificate showing the award
  name, callsign, figure line, contest, results date, "Unofficial", "joint" where shared, and a
  verification reference; the verification page MUST show it as an unofficial award and say when it
  belongs to an earlier revision.
- **FR-010**: An organiser MUST be able to get all of a contest's current fun certificates as one
  printable document, one certificate per page.
- **FR-011**: A final contest's Results tab MUST show a "Fun awards" section with one card per award
  given, after the official results, with a note that they are unofficial; nothing about fun awards
  may show before the contest is final.
- **FR-012**: The preview and the choice MUST be available through the organisers' existing front
  doors (the admin command line, and the organiser pages where 024 provides them), and both MUST
  record a reason where they change anything.
- **FR-013**: Country, CQ zone and continent MUST come from the contest's frozen country reference
  data; distance MUST be the great-circle distance between the two contacts' locators (each at the
  centre of its most precise square), in kilometres rounded to the nearest whole number.
- **FR-014**: Fun awards MUST be worked out the same way every time from the same contacts,
  adjustments and reference data (deterministic and rebuildable).
- **FR-015**: The cards and certificates MUST meet the site's accessibility and responsive rules
  (WCAG 2.2 AA, light and dark schemes, 320 pixels wide) and use the club's look (021).
- **FR-016**: Working out fun awards MUST fit the Free plan: previewing writes nothing, and
  finalising a contest the size of Scrabble 2026 writes at most a few hundred rows for them.

- **FR-017**: Every certificate (award, participation and fun) MUST be drawn in a theme chosen from
  the contest's own rules, in this order:
  1. "tiles" when any board scores contacts by letter values (023);
  2. "bingo" for a bingo contest (011);
  3. "outdoors" when the contest scores parks, summits or WWFF references (016);
  4. "distance" when any board scores contacts by distance;
  5. otherwise "classic".

  The theme MUST follow from the rules alone: no contest is named in code.
- **FR-018**: The "tiles" theme MUST show the callsign as letter tiles, each with its value from that
  contest's letter table, the same as the leaderboards; the plain callsign MUST still be available
  to assistive technology.
- **FR-019**: Every theme MUST print on one A4 landscape page, meet WCAG 2.2 AA contrast, and keep
  the club's name and look (021). The design MUST NOT reuse any game's trademarked logo or
  wordmark.

### Key Entities

- **Fun award kind**: one of the seventeen awards: its label, how it is measured, the data it needs,
  and how its figure line reads.
- **Fun award choice** (per contest): on or off, the kinds left out, who chose and why.
- **Fun award result** (per results revision): for each kind given, the winner or joint winners, the
  measure and the figure line; kept permanently with the revision, like official awards.
- **Certificate theme**: one of classic, tiles, bingo, outdoors or distance, worked out from the
  contest's rules when a certificate is shown; it isn't stored.
- **Fun certificate**: a certificate for one winner of one fun award in one revision, with its own
  verification reference, marked unofficial.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For Scrabble 2026, the preview and the final results give all seventeen awards.
- **SC-002**: For Scrabble 2026, at least 15 of the 17 winners match the club's reference winners,
  and every difference in winner or figure is explained in writing before the live finalisation.
- **SC-003**: An organiser can preview a contest's fun awards and print all its fun certificates in
  under five minutes.
- **SC-004**: Every fun certificate prints on exactly one A4 landscape page and says "Unofficial".
- **SC-005**: Rebuilding a final contest or changing reference data changes none of its fun awards
  (0 differences).
- **SC-006**: The Results tab's fun awards section passes the site's automated accessibility check
  in both colour schemes and doesn't scroll sideways at 320 pixels.

## Assumptions

- **Opt-in per contest**: fun awards are off unless an organiser switches them on; switching them on
  gives all seventeen (where the data allows) unless some are left out.
- **Not part of the rules**: fun awards are unofficial, aren't in the contest's rules document and
  don't change its scoring. This lets them be given for a contest whose rules are already frozen,
  such as Scrabble 2026. Owner decision 2026-12-11 (Q1 = A): fun awards are an organiser's
  per-contest choice outside the rules document. Constitution principle III says awards derive from
  the rules document, so the constitution gains a clarification that unofficial awards, which never
  change scores, places or official awards, may be chosen per contest outside it (a PATCH
  amendment, made with the plan).
- **Public**: fun awards appear on the public results page and certificates are public, like
  official ones, including the awards that say when people were on air (Night Owl, The Marathon,
  Iron Streak). Owner decision 2026-12-11 (Q2 = A): these are published like the others; members
  can't decline a fun award.
- **Ties are shared**: joint winners each get a certificate, as the 2026 Mode Master shows; there is
  no tie-break.
- **Thresholds**: Lucky Charm needs at least 20 contacts; the Sniper compares only entrants with the
  most scoring periods. These are fixed for this feature, not per contest.
- **Figure lines** are in English, with thousands separators, as in the owner's examples.
- **Reference figures** come from the club's 2026 export, which the old service enriched with its own
  country, zone and distance data; the site's figures come from its own reference data and locators,
  so small differences are expected and explained (SC-002).
- **Scrabble 2026 order**: the re-run (025) is done and the contest is in judging before fun awards
  are switched on and previewed, then the contest is finalised once with both official and fun
  awards.
- **Themes** apply to official and participation certificates too, not just fun ones, since "the
  certificate designs" means all of a contest's certificates. A contest matching several themes
  takes the first in FR-017's order.
- **Out of scope**: organiser-defined new award kinds, awards across several contests (for example a
  lifetime Grinder), and changes to the official awards.
