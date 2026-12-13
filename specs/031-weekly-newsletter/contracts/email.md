# Email contract: the weekly issue

## Envelope

- **To**: `newsletter.to` only (FR-002).
- **From**: `ORGANISER_EMAIL_FROM` with the display name "<club name> Worked All".
- **Subject**: "Worked All this week: 1–7 March" (the week's Monday to Sunday, en-GB, one month name
  when both days share it). The Year on the Air week: "Worked All this week: our 2026 on the air".
- **Body**: `html` and `text` together (multipart/alternative, research R1).

## HTML (FR-005, FR-005a, FR-005b, FR-005e)

One centred column, 600 px wide, fluid below that. From top to bottom, each part only when it has
something to say (FR-006):

1. **Header band** in the club's navy: the logo (PNG or JPEG only, `width`/`height`/`alt` = club name;
   the club name as text when there is no usable logo), "Worked All this week" and the date range.
2. **Year on the Air** (only in the week it is published): a card leading the issue with a button to
   the club's year.
3. **From the organiser**: the note, as text with line breaks kept.
4. **The week in numbers**: three stat tiles (contacts, members who uploaded, uploads), each a big
   figure with "▲ 12%" / "▼ 3%" / "same as last week" underneath.
5. 📈 **On the move**: per open scheme, the new leader if any, then up to 5 climbers
   ("G4XYZ up 4 to 3rd").
6. 🌍 **New on the board**: up to 5 lines "G4XYZ: Andorra · 6m".
7. 🎣 **Catch of the week**: one line, "M0ABC: Bhutan · 20m. Only 1 member has it."
8. 👋 **Welcome**: callsigns of first-time uploaders.
9. ✅ **Set complete!**: callsign and what was completed, with a full progress bar.
10. 🔜 **Nearly there**: callsign, target, "needs 2: Andorra, Monaco", with a progress bar.
11. 📅 **Coming up**: dated lines for the next 14 days.
12. 🏆 **Results**: per scheme finalised this week, the winners and fun awards, and a button to the
    results.
13. **Leaderboards**: a button per open scheme.
14. **Footer**: "Sent by <club name>'s Worked All site, <origin>. You get this because you're on the
    club's mailing list." No unsubscribe link: the list (Groups.io) adds its own footer.

Each section is a white card with a 4 px left edge in the club's blue, the emoji before its heading.
A list over 5 ends "and 12 more" linking to the site.

Rules (checked by tests on the rendered string):

- no `<svg`, `<script`, `<link`, `@import` or `url(` to another origin; every `<img>` has `src`
  starting with `newsletter.origin`, `width`, `height` and `alt`;
- every number in the facts appears as text;
- every link is absolute, to `newsletter.origin`;
- every value from the database is HTML-escaped;
- under 100 KB.

## Text

The same sections in the same order, as plain text: headings in capitals, lines starting "- ", links
on their own lines in angle brackets. No figure appears only in the HTML.

## Quiet weeks

With no uploads in the week: nothing is sent when `newsletter.quiet` is `skip` (the issue is
`skipped`); with `short`, the issue has the header, the note, Coming up, Results if any, the
leaderboards and the footer (US2 scenario 2).

## Test message

The header band, "This is a test from <club name>'s Worked All site. The newsletter goes out on
Mondays at 07:00 UTC.", and the footer.
