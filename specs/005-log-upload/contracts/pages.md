# Contract: Upload and contacts pages (005)

These pages sit in 004's frame and theme and follow its accessibility rules (constitution IX).

## `/upload`

Signed-in only; signed-out visitors are sent to sign in and back.

1. **Choose:** a file input and a drop zone (keyboard: Enter or Space opens the picker). Only
   `.adi`/`.adif` files up to 50 MB are accepted. Reading shows a progress bar
   (`role="progressbar"`, values announced at least every 10%).
2. **Preview:** one card per open contest with:
   - the new credits (count and up to 10 examples), and the score now and after;
   - contacts not counted, by reason (a table with counts);
   - the declaration choices needed (radio groups, as on the entry page);
   - custom values needed (a table of contacts with a combobox limited to the contest's list,
     with suggestions).

   Overall, the page shows contacts read, sent and not sent (with reasons). The mode is a radio
   group: "Add to what I've uploaded" (merge, the default) or "Replace my earlier contacts for …"
   (choose contests: the picker starts with every previewed contest ticked, spec FR-008); replace shows "N contacts from earlier uploads will be removed from <contest>".
3. **Send:** "Upload N contacts". Progress shows batches and contacts sent, in a live region. After
   a dropped connection, "Try again" resumes.
4. **Result:** the confirmed new credits and score per contest, which match the preview, and links
   to "My contacts". While a replace rebuild runs, it shows "Updating your score… N of M contacts".

Without JavaScript, the `<noscript>` notice applies (004).

## `/contests/:id/my-contacts`

A paged table: callsign, date and time (UTC), band, mode, and the result ("Counted: new country DL
on 20m CW" or "Not counted: duplicate of 4 Mar 14:02"). It can be filtered to Counted or Not
counted. Rows needing a custom value have an inline "Add county" field.

## `/contacts/new`

The single-contact form: callsign, UTC date and time, band (a select from the radio-kit band
table), mode, the contest's custom values, then submit. Errors are shown next to their field, and
the result is the same as an upload's.

## Account page (004) additions

An "Uploads" section lists the last 25 uploads: time, mode, contacts received, accepted, already
held, refused and removed.
