# UI contract: Organiser Activity

## Routes (a lazy chunk inside the organiser area)

| Path | Shows |
|---|---|
| `/organiser/activity` | the headline figures, the weekly chart, the scheme list and the Free plan card |
| `/organiser/activity/members` | the member list, with filters and Download |
| `/organiser/activity/schemes/:id` | one scheme: its figures, weekly chart and Nearly there |

The Organiser overview (`/organiser`) gains an "Activity" link. Anyone who isn't an organiser gets
the site's not-found page, as for the rest of the area.

## Overview

- **Headline figures** in a definition list, each with a sentence saying what it counts, for
  example "Members who uploaded in the last 7 days: 23. Counts members with a finished upload since
  Sunday 7 December." Week-on-week is in words with an arrow: "Up 12 on last week (40 → 52)"
  (FR-007, US1 scenario 2).
- **Season label**: "Open schemes: …", or "The most recent season, ended 30 November 2026" when
  none is open.
- **Weekly chart**: SVG bars of uploads per week, with a one-sentence summary, and the same figures
  as a table inside "Show as a table" (`<details>`).
- **Schemes table**: sortable column headers (buttons with `aria-sort`) for entrants, uploaded,
  uploads (30 days), contacts (30 days) and never uploaded. Each row has a sparkline (decorative,
  `aria-hidden`, with the numbers in a visually hidden cell) and links to the scheme page.
- **Free plan card**: "Today: 18,400 of 70,000 rows (26%) before uploads pause. Resets at 00:00 UTC."
  A 30-day bar chart marks paused days with a pattern and the word "paused", plus a table version.

## Members

- Filters: a status checkbox group (Active, Gone quiet, Entered never uploaded, Not registered)
  and a scheme select. The row count is announced in a polite live region ("42 members shown").
- Table columns: callsign (with aliases beneath), schemes, last upload (date and "41 days ago"),
  uploads and status. Status is shown in words, never by colour alone. It can be sorted by last
  upload.
- **Gone quiet after**: shows the current number of days, with Change, which opens a small form
  (number and reason).
- **Download** downloads a CSV of the rows shown (POST, contracts/http.md). The page says
  "Downloads are recorded in the audit log".

## Scheme page

- The same figures as its row, and a weekly chart of uploads, uploaders, contacts accepted and
  members whose score went up, as a grouped SVG with a table version.
- **Nearly there**: a list of "G4ABC needs 1 more for All counties: Rutland". When there are none,
  it says "Nothing to show for this scheme: it has no complete-the-set bonus or bingo card", or
  "No one is within 2 yet".

## Common

- Light theme only, colours as existing tokens; works at 320 px (tables scroll inside their own box,
  and the page doesn't scroll sideways); every control is keyboard-usable; axe has to pass.
