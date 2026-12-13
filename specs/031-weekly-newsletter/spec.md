# Feature Specification: Weekly Club Newsletter

**Feature Branch**: `031-weekly-newsletter`

**Created**: 2026-12-12 (owner's draft); brought up to date 2026-12-13

**Status**: Draft

**Input**: User description: "A weekly update email to our mailing list with fun information about
things that have happened during the week. The list address should be a setting: we use
Groups.io, but other clubs will use other mailing lists. It isn't an email to a member, it's one
configured address, like the organiser email." Owner's draft of 2026-12-12, with its clarifications answered, brought up to
date on 2026-12-13 now that 030 (organiser dashboard) and 029 (Year on the Air) are live and 033
(Year on the Air motion and music) is merged.

## Background

The club talks on WhatsApp, which a website can't post to for free (Meta's Business API charges
per message and messages individuals, and unofficial routes risk the number being banned). The
club's mailing list is the free way to reach every member. The site holds no entrants' email
addresses, and this feature doesn't change that: it sends **one email a week to one configured
address**, the club's mailing list, like posting to the list by hand.

The site already sends email for organisers (024): an optional Cloudflare `send_email` binding, no
outside service, a daily digest to each organiser of what's waiting (alias requests, photos to
approve, held members syncs). On the Free plan Cloudflare delivers only to addresses verified in
the account, and those sends don't count against its sending quota (FREE_TIER_BUDGET.md).

Everything a newsletter needs is already recorded on the live site:
- leaderboard movement against the weekly snapshot taken each Monday at 00:00 UTC (006);
- recent activity: up to 10 new credits per upload, as labels like "Andorra · 6m · Voice" (006);
- entries and first uploads (004, 005);
- weekly activity rows, one per scheme per ISO week (uploads, members who uploaded, contacts
  accepted and removed), kept up to date as each upload finishes (030, live since 2026-12-13);
- "Nearly there": members within two of finishing a set, a completion bonus or an award level, from
  the standings and progress the site already keeps (030 US5, live);
- results, awards and fun awards when a scheme is finalised (007, 026), as Scrabble 2026 was on
  2026-12-13;
- Year on the Air, the member's and the club's story of the year (029, live, with 2026 published),
  now with motion and music (033).

## Clarifications

### Session 2026-12-12

- Q: Who receives it? → A: One address set by the organiser (for SDARC, its Groups.io posting
  address). Other clubs set their own list's address. The organiser email digest (024) carries on
  as it is.
- Q: What's in it? → A: Fun things from the week, built from what the site already records (see
  User Story 2).
- Q: Is it sent automatically? → A: Yes. It is prepared on Sunday evening, organisers can preview it
  on the Organiser page, and it is sent automatically on Monday morning (07:00 UTC, after the
  weekly snapshot) unless an organiser holds it.
- Q: Which sections? → A: All of those in User Story 2, plus an optional note from the organiser at
  the top, shown only in a week when an organiser has written one. Nothing else is written by hand:
  the newsletter is fully automated.
- Q: HTML or plain text? → A: An HTML email (with a plain-text version alongside), carrying the club
  logo. No SVG: Gmail and Outlook strip or block it. Pictures are PNGs from the site's own address.
  Charts (pie charts and the like) are left for a later feature; see Out of scope.
- Q: Can a member ask not to be named? → A: Not for now. Callsigns already appear on the public
  leaderboards and activity list, and the newsletter shows nothing more. Revisit if members ask.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The organiser sets the list address (Priority: P1)

An organiser opens the Organiser page, enters the club's mailing list address (for example
`sdarc@groups.io`), and presses Send test. The page says whether it was delivered or whether the
address still needs verifying in Cloudflare, with the steps.

**Why this priority**: Nothing can be sent without it, and every club's list is different.

**Acceptance Scenarios**:

1. **Given** an organiser, **When** they set the list address with a reason, **Then** it is stored as
   a site setting and the audit log records that it was set or changed (never the address itself, as
   for organiser email, 024).
2. **Given** email isn't set up on the installation (no `send_email` binding), **When** the organiser
   opens the newsletter settings, **Then** the page says so and links to the setup guide.
3. **Given** an address Cloudflare hasn't verified, **When** a test is sent, **Then** the page says it
   needs verifying, and explains (see Assumptions) how to verify a mailing list address without the
   verification email going out to every member.
4. **Given** the list address is removed, **Then** no newsletter is sent, and the Organiser page says
   so.

---

### User Story 2 - A fun weekly round-up (Priority: P1)

On Monday morning, members find an email from the club in their inbox: "Worked All this week". It
has a cheerful headline and short sections, each shown only when there's something to say:

| Section | What it says |
|---|---|
| **From the organiser** | An optional short note an organiser typed for this week; left out when there isn't one |
| **The week in numbers** | Contacts added, members who uploaded, countries and squares newly credited across the club, compared with the week before |
| **On the move** | The biggest climbers on each open scheme's main leaderboard since last Monday, and any new leader |
| **New on the board** | A few of the week's newly credited countries, squares or references, with who worked them ("G4XYZ: Andorra on 6m") |
| **Catch of the week** | The newly credited entity the fewest club members have, and who worked it |
| **Welcome** | Members who uploaded for the first time |
| **Set complete!** | Members who finished a set, earned a completion bonus or reached an award level |
| **Nearly there** | Members one or two short of finishing something, and what they need (030 US5) |
| **Coming up** | Upload deadlines, schemes opening or closing, secret bonus times about to be revealed, in the next two weeks |
| **Results** | When a scheme's results were published that week: winners, awards and fun awards, with a link |
| **Leaderboards** | A link to each open scheme's leaderboard |

**Why this priority**: This is the feature.

**Independent Test**: on a rehearsal installation (`npm run rehearse`), let a week of synthetic
uploads happen, prepare the newsletter, and check every line against the site's own pages.

**Acceptance Scenarios**:

1. **Given** a week with uploads, **When** the newsletter is prepared, **Then** each section with
   something to say appears, and each figure matches the site.
2. **Given** a quiet week with no uploads, **When** it is prepared, **Then** it is either a short
   "quiet week" issue with Coming up and the leaderboards, or not sent, as the organiser chooses in
   settings (draft default: not sent).
3. **Given** the email, **When** it is read, **Then** it holds callsigns, counts, and the labels the
   site already shows publicly; never contact times, the worked station's callsign beyond what the
   public activity list shows, or anything private.
4. **Given** December, **When** Year on the Air (029) is published, **Then** that week's issue leads
   with it and links to the club's year.

---

### User Story 3 - Preview and hold (Priority: P1)

On Sunday evening the issue is prepared. Organisers see it on the Organiser page exactly as it will
arrive, and can hold it (with a reason) or send it straight away. Unless held, it sends on Monday
morning.

**Acceptance Scenarios**:

1. **Given** a prepared issue, **When** an organiser opens the preview, **Then** they see the HTML and
   plain-text versions as members will receive them.
2. **Given** an organiser holds it, **When** Monday comes, **Then** it isn't sent, and the audit log
   records who held it and why.
3. **Given** an organiser presses Send now, **Then** it sends once; it can't be sent twice for the same
   week.
4. **Given** sending fails (Cloudflare refuses or the address isn't verified), **Then** the failure is
   recorded as an organiser notice and appears in the daily organiser digest (024), and the site
   doesn't retry more than once.

---

### Edge Cases

- A scheme that opened or closed during the week: shown in Coming up or Results, and in On the move
  only if it has a snapshot from last Monday.
- Corrections or disallowances during the week: figures come from the current standings and
  snapshots, so a member whose score went down isn't shown as a climber.
- The weekly snapshot hasn't run (the job stopped): On the move is left out, and the organiser
  digest already reports the stopped job (015).
- Two organisers press Send now at once: one issue is sent.
- A very large club: each section lists at most a set number of members (draft: 5) and says "and 12
  more", with a link to the site.

## Requirements *(mandatory)*

### Functional Requirements

**Settings**

- **FR-001**: Organisers MUST be able to set, change, test and remove one newsletter address, with a
  reason, recorded in the audit log without the address.
- **FR-002**: The newsletter MUST be sent only to that one address; the site MUST NOT store or send to
  any entrant's email address.
- **FR-003**: Organisers MUST be able to choose whether a quiet week sends a short issue or nothing.

**Content**

- **FR-004**: Each issue MUST be built only from data the site already records: weekly snapshots,
  activity lines, entries, uploads, weekly summaries (030), standings, progress, results and
  awards. It MUST NOT read the contacts table.
- **FR-005**: Each issue MUST be an HTML email with a plain-text version alongside. The HTML MUST
  use table-based layout and inline styles only (no external style sheets, scripts or web fonts),
  carry the club's name, logo and colours (021), and read well on a phone and in dark mode.
- **FR-005e**: The email MUST look beautiful, consistently, in every client in FR-005c, using only
  techniques those clients support:
  - one centred column, 600 px wide, that shrinks to the screen on phones (fluid tables, with a
    media query as an extra where it's supported);
  - a header band in the club's colour with the logo and "Worked All this week" and the date range;
  - "stat tiles" for The week in numbers: big bold figures in coloured table cells, with the change
    on last week underneath ("▲ 12%");
  - each section as a white card with a coloured left edge and an emoji marker (📈 On the move,
    🌍 New on the board, 🏆 Results), since emoji show in every client without pictures;
  - progress bars for Nearly there and Set complete, drawn as table cells with percentage widths,
    which work everywhere, including Outlook on Windows;
  - "bulletproof" buttons (padded table cells, with VML for Outlook on Windows) linking to the
    leaderboards;
  - system fonts only (no web fonts), and colours chosen to stay readable when clients turn dark
    mode on by themselves.
- **FR-005a**: The HTML MUST NOT use SVG. Any picture, including the club logo, MUST be a PNG served
  from the site's own address (the logo converted to PNG when it is set, if it isn't one), with
  alt text and a fixed width and height, so the email still makes sense when pictures are hidden.
- **FR-005b**: Every figure MUST be real text, not part of a picture.
- **FR-005c**: Before release, the HTML MUST be checked in Gmail (web and phone app), Outlook
  (Outlook.com, which also serves Hotmail, and Windows desktop), Yahoo Mail and Apple Mail, in light
  and dark mode, and the results recorded in the feature's quickstart.
- **FR-005d**: Organisers MUST be able to write an optional note (plain text, up to a set length,
  draft 1,000 characters) for the next issue on the Organiser page. It appears at the top of that
  issue only, is cleared once the issue is sent, and is recorded in the audit log. Writing or
  changing it after the issue is prepared MUST update the prepared issue.
- **FR-006**: Each section MUST be left out when it has nothing to say, and MUST list at most a set
  number of members, with a link for the rest.
- **FR-007**: An issue MUST name members only by callsign, and only with information the site
  already shows publicly (leaderboards, activity, results).
- **FR-008**: Each issue MUST link to the site's leaderboards, and, at the bottom, say it is sent by
  the club's Worked All site.

**Preparing and sending**

- **FR-009**: The issue for each week MUST be prepared by the existing five-minute scheduled job on
  Sunday evening, in steps within the Free plan's CPU limit, and stored as one row (the issue's
  HTML and text) until it's sent or the next week's issue replaces it.
- **FR-010**: Unless an organiser holds it, the issue MUST be sent once, on Monday morning after the
  weekly snapshot; an organiser MAY send it sooner. Each week's issue MUST be sent at most once.
- **FR-011**: Every issue sent, held or failed MUST be recorded in the audit log; failures MUST become
  an organiser notice included in the daily organiser digest (024).
- **FR-012**: Sending MUST use the installation's own `send_email` binding (024), with the same From
  address as organiser email, and no outside mail service.

### Key Entities

- **Newsletter settings**: the list address, whether quiet weeks send, and whether email is set up.
- **Newsletter issue**: ISO week, prepared at, the organiser's note if any, HTML, text, state (prepared, held, sent, failed), who
  held or sent it and why.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the list address set, members receive one issue each week with no organiser
  action, unless an organiser holds it.
- **SC-002**: Every figure and name in an issue matches the site's own pages for that week (tested on
  a rehearsal installation).
- **SC-003**: Preparing an issue uses no step over the Free plan's CPU limit and fewer than 10,000
  rows read for a club of 300 members (measured and added to FREE_TIER_BUDGET.md).
- **SC-004**: No entrant email address is stored anywhere on the site (tested).

## Assumptions

- **Verifying a mailing list address.** On the Free plan, Cloudflare only delivers to addresses
  verified in the account, by sending a confirmation link to the address. Sent to a list's posting
  address, that confirmation would go to every member, unless the list holds it for a moderator. The
  setup guide MUST explain how to verify safely, for example by turning on moderation for new
  posts on the list (Groups.io can moderate a sender or the whole group), verifying, and approving
  only the real newsletters. This needs checking with Groups.io before building.
- **Posting rights.** Most lists, Groups.io included, accept posts only from subscribed addresses, so
  the site's From address must be subscribed to the list with permission to post. The setup guide
  MUST say so.
- The weekly activity rows and "Nearly there" from the organiser dashboard (030) are live and are
  reused as they are; this feature adds no second way of counting them.
- The club's logo (021) is stored as the organiser gave it. SDARC's is already a PNG; another club's
  SVG logo needs a PNG version for the email (FR-005a), or the email shows the club's name instead.
- Year on the Air (029) is published by an organiser once a year. The issue in the week it's
  published leads with it (US2 scenario 4); 033's motion and music stay on the site and nothing
  from them goes into the email.
- Email is optional per installation (024): with no `send_email` binding, the newsletter settings
  say so and nothing is prepared or sent.

## Out of scope

- Emails to individual members, or collecting their addresses.
- A member setting to not be named in the newsletter (not for now; see Clarifications).
- WhatsApp: no free, official way for a site to post to a group.
- Discord or Telegram posts (possible later: both allow free posts to a group from a site).
- **Charts in the email** (pie charts, bar charts, trend lines). A later feature: a weekly GitHub
  Action could draw them as PNGs from the issue's figures and publish them for the email to link
  to. HTML tables can only fake simple bar charts, and SVG is blocked by Gmail and Outlook.
- Managing the mailing list's subscribers: that stays with the list (Groups.io or similar).
