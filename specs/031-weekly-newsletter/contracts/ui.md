# UI contract: the newsletter on the Organiser page

## On the Organiser page

A section "Weekly newsletter" (a `card organiser-section`, like the others), after "Your email":

- No `EMAIL` binding: "Email isn't set up on this site, so the newsletter can't be sent." and a link
  to the setup guide.
- No list address: "No newsletter is sent until you set the mailing list's address." and a link to
  the newsletter page.
- Otherwise: the address (masked), "Next issue: Monday 8 March at 07:00 UTC" or the issue's state
  ("Held by G4XYZ: <reason>", "Sent Monday 1 March at 07:00 UTC", "Sending failed: <code>"), and a
  link "Preview and settings".

## The newsletter page (`/organiser/newsletter`, lazy-loaded)

1. **Mailing list address**: a field, a reason field, Save and Remove, and Send test. The test's
   result in a status line: "Delivered.", or "Cloudflare needs to verify this address first. See how
   to verify a mailing list without emailing every member." (link to the guide), or "Sending failed
   (E_…)."
2. **Quiet weeks**: two radio buttons, "Send nothing" (default) and "Send a short issue", with a
   reason and Save.
3. **Note for this week's issue**: a textarea (1,000 characters, a live count), a reason and Save.
   "It appears at the top of the next issue only."
4. **This week's issue**: its state and when it was gathered ("Gathered Sunday 7 March at 20:00 UTC.
   Uploads since then are added at 07:00 on Monday, before it's sent."), Hold or Release (with a
   reason), Send me a copy (to the organiser's own address), Send now (with a reason and a confirmation dialog), then the preview: the HTML in an
   `<iframe sandbox title="Preview of this week's newsletter">` 600 px wide (full width on phones),
   and a "Plain text" disclosure with the text in a `<pre>`.

Accessibility: every control labelled; status lines in `role="status"`; the confirmation dialog
focus-trapped like the site's others; usable at 320 px; axe passes. No inline styles in the page
itself (the preview's styles are inside its own document, research R10).
