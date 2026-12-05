# UI contract

## Header

When `/me/roles` says organiser:
- **The link:** an "Organiser" link appears after "Account". When `waiting > 0`, the link includes
  a badge, and its accessible name is "Organiser, 3 waiting".
- **Refreshing:** the count is refreshed every 5 minutes while the page is visible.
- **Others** see no link.

## `/organiser` (PageBanner pill "Organisers", art `book`)

The page has these sections, each an `h2` with an anchor:
1. **Waiting:** the status items.
   - Items the site can act on link to their section.
   - Others show the command, in a copyable code block, with a tooltip saying why it is
     command-line only.
2. **Alias requests** (`#aliases`): a table with Approve and Reject on each row. Each opens a
   dialog that asks for a reason.
3. **Members syncs on hold** (`#members`): counts, with expandable lists of additions and
   removals. Confirm and Reject each open a dialog with a reason.
4. **Recovery code** (`#recovery`): a callsign and a reason, then Issue.
   - The code is shown once, in a highlighted box with Copy. Leaving the page clears it.
5. **Contests** (`#contests`): a list with status and next step, linking to
   `/organiser/contests/:id`. "New contest" goes to `/organiser/contests/new`.
6. **Organisers** (`#organisers`): a list (others' email masked).
   - "Make an organiser" takes a callsign, a reason, and the callsign typed again.
   - Remove uses the same typed confirmation. It is disabled with an explanation when only one
     organiser is left.
7. **Notices**: newest first.
8. **Your email** (`#email`): add, change, remove and send a test.
   - The status line says sent / waiting for verification / failed.
   - When email isn't set up for the site, the panel explains that instead.

## `/organiser/contests/new` and `/organiser/contests/:id`

- **Rules input:** a textarea, plus an upload (the dropzone style from Upload) for a `.json` file.
  "Check" runs in the browser at once and shows the issues: code, location and message, the
  playground's list.
- **Preview:** the rendered rules page, using the same components as `/contests/:id/rules`.
- **Actions** follow the status:
  - **New:** "Save as draft" (reason).
  - **Draft:** "Publish…" (typed confirmation of the id; the dialog names the title and dates).
  - **Published, open or closed:** "Amend…" shows the rules-page diff (added and removed lines,
    marked by text and not only colour). It needs a reason and the id typed. A note says the
    projected standings are available with `npm run admin -- contest amend`.
  - **Overdue step:** when the scheduled job hasn't made a due step, "Make the overdue step now: closed → judging…" (typed confirmation).
  - **Judging:**
    - an adjustments list and form (reason), with Undo;
    - a "Finalising" box listing the blockers, or "Ready to finalise", with the command `npm run
      results -- finalise <id> --env remote --reason "…"` and a tooltip (constitution I: done on a
      computer, not in the site).

## Shared rules

- **Dialogs:**
  - Every dialog is a `<dialog>` with a labelled heading.
  - Focus moves into it and returns to the trigger afterwards. Escape cancels.
  - A typed-confirmation field has a visible label naming what to type.
- **Messages:**
  - Refusals show the server's message in an alert region.
  - A success is a status message, and the list refreshes.
- **Accessibility:** all controls are at least 24 px. Tables wrap on phones as the league tables
  do. The site's tooltips (`InfoTip`) explain terms. The 019 checklist and axe run on
  `/organiser`, `/organiser/contests/new` and an existing contest.
