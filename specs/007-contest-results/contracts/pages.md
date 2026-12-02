# Contract: Pages (007)

All pages are in 004's frame and theme, like 006's pages:
- one `h1` that takes focus after navigation;
- captioned tables with scoped headers;
- at narrow widths, tables scroll inside a focusable, labelled region.

| Route | Content |
|---|---|
| `/contests/:id/results` | **Results**, a tab added to 006's contest tabs after Leaderboards. Before final it shows "Uploads close on …" or "Results are being prepared", and no awards. When final it shows, in order: the revision line; a podium per award; per-segment winners; a board switcher and the selected board's final table; and the adjustments. Details are below the table |
| `/contests/:id/results/revisions/:n` | An earlier revision, with the notice "This is revision N; the current results are …" |
| `/certificates/:ref` | **Certificate**, laid out for A4 landscape, with a Print button that calls the browser's print and the hint "To keep a copy, choose Save as PDF in the print dialog". Contents are below the table |
| `/verify` and `/verify/:ref` | **Verify a certificate.** A labelled field for the reference and a result panel (`role="status"`). It says the certificate is valid, with what it states; or superseded, with the current result; or "No certificate has this reference" |

**Results page, when final:**
- **Revision line:** "Results published 20 Dec 2027". After a correction: "Revision 2, corrected
  22 Dec 2027: <note>", with links to earlier revisions.
- **Podiums:** 1st, 2nd and 3rd as text, with 006's medal marks. Shared places read "1st (shared)";
  empty places read "Not awarded". Each winner links to their certificate.
- **Board table:** rank, callsign, club, total, adjustment and breakdown.
- **Adjustments:** entrant, board, effect, reason and revision.

**Certificate contents:**
- the club name;
- "Certificate of achievement" or "Certificate of participation";
- the contest title;
- the callsign, as the largest text;
- the award and place, or each board with its rank;
- the score, "Results published <date>" and the revision;
- "Verify at <site>/verify/<ref>".

**Changes to earlier pages:**
- **Account (004):** a final contest adds "Your certificates" (from
  `/contests/:id/certificates/mine`).
- **Entrant page (006):** a final contest shows "Final results", with the recorded rank and total,
  and a disqualification notice with its public reason where one applies.
- **Home (006):** a contest finalised in the last 30 days shows its winners ("Winners announced").
- **Hall of Fame (006):** final site contests list their award winners, like archived schemes.

**Print stylesheet** (FR-028):
- `@page { size: A4 landscape; margin: 12mm }`.
- Header, footer, navigation and the Print button are hidden.
- Only the system font stack is used.
- Black text on white with a border, so it works in black and white.
- The certificate must fit on one page; an e2e test measures it at A4 landscape.

**Accessibility**:
- axe in both themes at desktop and 360 px;
- nothing scrolls sideways at 320 px;
- keyboard journeys: home → contest → Results → a winner's certificate → Print, and verifying a
  reference.
