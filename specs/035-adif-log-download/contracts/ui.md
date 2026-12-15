# UI contract: contact downloads

## Account page, "Your data" section

Below "Download my data", a sub-section **Your contacts (ADIF)**:

- Note: "This file holds your contacts as Worked All holds them, not your original log. It leaves
  out signal reports, frequency, name, QTH, comments and anything else the site doesn't keep."
- Button **Download my contacts (ADIF)**.
- While running, a live region (`aria-live="polite"`, updated at most once a second) shows "12,000
  contacts so far · up to March 2024", a `<progress>` over the date span, and a **Stop** button.
- When finished, the file is saved as `<CALLSIGN>-worked-all-<YYYY-MM-DD>.adi` and the message reads
  "Saved 48,213 contacts."
- When there are no contacts: "You have no contacts to download yet." No file is saved.
- **Switched off** (`contactDownloads: "off"`): no button. "Contact downloads are switched off for
  now."
- **Failures** (nothing is saved):
  - lost connection: "The download didn't finish, so nothing was saved. Please try again."
  - switched off mid-way: "Contact downloads were switched off, so nothing was saved."
  - hourly limit: "You've downloaded your contacts 3 times this hour. Try again after 11:00."
  - daily allowance: "Downloads have used today's share of the club's free allowance. Try again
    after 00:00 UTC."

## Organiser page, section "Contact downloads"

- State: **On** or **Off**, and when it last changed.
- Today: "4 downloads · 12,345 of 1,000,000 rows read".
- Button "Switch off" or "Switch on". It opens the existing `ConfirmDialog` with a required reason,
  which goes into the audit log.

Both use existing tokens and classes, with no inline styles (CSP). They are checked at 320 px with axe.
