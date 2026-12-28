# UI contract: organiser accounts

The 024 shared rules apply: organiser pages show "not available" to anyone else; every change goes
through `ConfirmDialog`; refusals from the server show inside the dialog; constitution IX (axe
clean, 44 px targets, no overflow at 320 px, light and dark themes, state in text not only
colour).

## Organiser overview (`/organiser`)

A half-width card, "Accounts", beside the Activity card: one line ("Everyone who has registered,
and suspending or deleting an account.") and a link button, "Open accounts". There are no counts,
so `/organiser`'s request is unchanged.

## Accounts list (`/organiser/accounts`)

- Title "Accounts". A "Back to organisers" link.
- A search form: a labelled field "Callsign or alias", plus a Search button. A status filter: a
  group of links "All (217)", "Active (212)", "Suspended (1)", "Deleted (4)", with the current one
  marked `aria-current`. Both write `?q=&status=&page=` into the address. A link to the address
  reproduces the view, and Back returns to it.
- A table with a caption naming the filter and search ("Suspended accounts matching G4"). Columns:
  - Callsign: links to the account; an alias match adds "(alias G4ABD)".
  - Status: words, not only a colour.
  - Organiser: "Organiser" or empty.
  - Registered: date.
  - Last seen: date, or "not known".
- Below the table, "Showing 51–100 of 217", with Previous and Next links where there is a page
  before or after.
- No match: "No accounts match G4ZZZ." with a link to clear the search.
- Loading: a `role="status"` line. A failed load: the site's usual error summary with Retry.

## One account (`/organiser/accounts/:callsign`)

- Title: the callsign, with its status in words and "Organiser" where it applies. A "Back to
  accounts" link that keeps the list's address.
- Sections, each a card with an `h2`:
  1. **Sign-in**: registered; devices signed in now; last seen (or "not known").
  2. **Aliases**: approved and revoked aliases; alias requests with status and dates.
  3. **Entries**: contest title (linked to the public contest page), group, declarations, status.
  4. **Uploads**: a table of when, source, received, accepted, duplicates, rejected, removed.
  5. **History**: each action in words ("Suspended by M0XYZ", "Deleted by the member", "Recovery
     code issued from the command line"), with date and reason.
  6. **Actions**: see below.
- Empty sections say so ("No uploads.").

### Actions section

| Account | Shown |
|---|---|
| active, not an organiser | **Suspend** (reason) and **Delete account** (danger) |
| suspended, not an organiser | **Restore** (reason) and **Delete account** (danger) |
| deleted | "Deleted on <date> by <who>: <reason>. The callsign stays reserved." with a link to the organiser page's recovery section ("Issue a recovery code to restore it") |
| your own | "This is your account. To delete it, use your account page." with a link to `/account`. No buttons. |
| another organiser | "G4ABC is an organiser. Remove the organiser role first, on the organiser page." with a link to `/organiser#organisers`. No buttons. |

Refused actions are explained in text instead of shown as disabled buttons.

### Suspend dialog

Title "Suspend G4ABC?". Text: "They'll be signed out everywhere and can't sign in, recover their
account or upload until it's restored. Their standings don't change." A reason field. Button
"Suspend".

### Restore dialog

Title "Restore G4ABC?". Text: "They can sign in again with their existing key." A reason field.
Button "Restore".

### Delete dialog (danger)

Title "Delete G4ABC's account?". Text, from `deletion`:

- "This removes their sign-in, uploaded contacts, photos, Bingo cards, Year on the Air, QRZ links and records, activity summary,
  aliases and alias requests, and any organiser role." (Keep in step with `deletion.ts`; research
  R7.)
- "Their entries in these contests are withdrawn and the contests rescored without them:
  <titles>." Omitted when there are none. Entries in draft contests are listed as "withdrawn".
- "Final results stay as published: <titles>." Omitted when there are none.
- "The callsign stays reserved. Only a recovery code can restore it."

Then "Type G4ABC to confirm" and a reason field. Button "Delete account". On success the page
reloads the account, now shown as deleted, and the site announces "G4ABC's account is deleted."
through a live region.

## Routing and loading

`/organiser/accounts` and `/organiser/accounts/:callsign` are lazy routes in `App.tsx`, each a
chunk of its own like Newsletter's, with titles "Accounts" and "<callsign>, Accounts". The main
chunk must not grow by more than 1 KB (the build's bundle check).
