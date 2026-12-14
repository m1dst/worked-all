# Contract: pages

## Upload page: "Pull from QRZ" panel

The panel is lazy-loaded with the page. It sits next to "Choose a file", as a choice of two tabs or
two buttons.

- **No links**: the page explains in a short note:
  - where the key is found on QRZ.com (Logbook → Settings → API key);
  - that QRZ's key can also change the logbook, but the site only reads with it;
  - that a QRZ subscription is needed.

  Fields: the callsign (a select of the member's callsigns without a link), the key (a password
  field with a show/hide toggle), and where it is kept: two radio buttons, **Keep on this device
  only** and **Keep on the site and pull every day**, each with a description. The second is hidden
  when `siteKeys` is false. Then an **Add** button.
- **Device links**, one row each: the callsign, `…3F9A` (from the browser's copy; nothing when this
  device has no copy), and the last pull. The buttons are:
  - **Pull**;
  - **Pull my whole log**;
  - **Check for deletions**;
  - **Remove**.

  If the key isn't stored on this device, the row shows a key field and the note "This browser
  won't remember it".
- **Site links**: a note links to the Account page instead.
- **Pulling**: a progress line ("Page 3, 612 records"), announced in a polite live region, and a
  **Stop** button.
- **The result**: the existing upload preview, with one extra line when there are changes ("2
  contacts changed, 1 removed") and a "not one of your callsigns" count. **Send** and **replace**
  work as for a file.
- **Errors** are shown as plain sentences per `QRZ_*` code.

  As built (T044): the preview's line reads "N contacts changed on QRZ since the last pull.".
  Deletions come from **Check for deletions**, which has no records to preview. It asks first:
  "N contacts were deleted on QRZ. They will be removed from the contests still open for
  uploads.", with **Remove from my contests** and **Not now**. A check that finds nothing is
  recorded at once ("Nothing was deleted on QRZ.").

## Account page: "QRZ logbooks" section

It sits after "Your other callsigns". Each link has:

- the callsign, where the key is kept, `…3F9A`;
- the last pull: its time, contacts added or changed, and its outcome in words;
- for site links, the next pull;
- a paused message with the action to take: re-enter the key, or move to another callsign;
- the buttons **Pull now** (site links), **Change where it's kept**, **Remove**.

Below that, "Recent pulls" lists up to 10 rows.

As built (T035): "Change where it's kept" is a button that says where the key goes: **Keep the key
on my device instead** or **Keep the key on the site instead** (the latter asks for the key). The
section loads as its own chunk, because the Account page is in the main bundle.

Accessibility: everything is keyboard-operable, and status is never shown by colour alone.
