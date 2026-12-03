# Contract: the playground page (010)

Route `/playground`, in the site's frame (004), linked from Help and from the footer ("Rules
playground"). It is loaded as its own chunk. The layout is three regions, stacked on a phone and
side by side from tablet width:

## 1. Draft

- **"Start from" menu:**
  - presets (by title and year);
  - published contests (from `GET /playground`);
  - "Open a file…";
  - "Blank";
  - locally, "Drafts on this computer".

  Replacing a changed draft asks first.
- **Editor:** a labelled `<textarea>` ("Rules document (JSON)") with a line-number gutter
  (`aria-hidden`). Tab inserts two spaces; Escape then Tab leaves the editor (stated in the help
  text under it).
- **Status line**, in an `aria-live="polite"` region: "Valid", "Valid, 2 warnings" or "3 errors,
  1 warning". It has a ✓, ! or ✗ symbol, never colour alone.
- **Issues list:** each issue is a button "Line 42 · /awards/1/leaderboard · No leaderboard
  'cw'." that moves the cursor to the location. Severity is shown as the words "Error" or
  "Warning".
- **Actions:**
  - "Download" (`<id>.json`, two-space indented; warns first when invalid);
  - "Copy share link" (refused over 8,000 characters);
  - "Discard draft";
  - locally, "Save to this computer" (asks for a file name, `data/private/contests/<name>.json`).

## 2. Rules page

The engine's rules view, rendered by 006's `RulesView` component. While the draft is invalid, a
notice says "This is the last valid version; the document now has errors."

## 3. Logs and results

- **"Add logs":**
  - a file input and drop zone (ADIF, several files);
  - "Add sample logs" (the starting preset's synthetic fixtures, if it has them).

  Each log row shows:
  - the file name;
  - an entrant callsign field (prefilled from `STATION_CALLSIGN` or `OPERATOR` when the file has
    one);
  - "Also operated as" (aliases, comma-separated). It starts empty; the other station callsigns
    found in the file are suggested below it, each with an "Add" button, so the user chooses;
  - a group field when the draft uses groups;
  - declaration pickers when the draft has declarations (for example "Power: QRP / Low / High");
  - the contact count, and "Remove".
- **Playground members**, shown when the draft uses `members` or `invited` lists and they aren't
  available: a textarea, one callsign per line, optionally `CALL GROUP`.
- **Run:** scoring starts automatically after a valid edit or a log change, and shows a progress
  bar with text ("12,000 of 20,000 contacts") and "Cancel".
- **"Fit the dates to these logs":** a checkbox, shown when no contact falls in the draft's period.
- **Results:**
  - a banner with the country-file version, list versions, dates moved, and "synthetic data"
    when it applies;
  - tabs per board with standings tables (rank, callsign, total, breakdown);
  - awards;
  - per entrant, a details panel with each board's score, credits as a table, contacts needing
    values (with inputs), reasons not counted with counts, and "Explain a contact" (a searchable
    list; choosing one shows the engine's explanation per board).
- **"Compare with…":** the loaded version, a preset or a published contest. It shows per-board
  tables with draft and baseline totals and ranks, the change (`▲ 3`, `▼ 1`, `=`), boards added
  or removed, and a rules diff whose lines are prefixed `+ added` / `− removed`.

## Behaviour

- Validation is debounced 250 ms; scoring is debounced 500 ms after a valid change. A new run
  cancels the one in progress.
- With more than 50 logs, or 100,000 contacts in all, the page warns: "For a whole season, use
  `npm run admin -- contest preview --stored`."
- Signed out: a member list rule shows "The members list needs you to sign in; or type
  playground members."
- Nothing in this page sends logs, contacts, values or typed members anywhere.
