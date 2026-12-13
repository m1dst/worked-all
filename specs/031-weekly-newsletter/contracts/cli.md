# CLI contract: newsletter

Under the admin CLI, `npm run admin -- newsletter …`. Like the other groups, `--env remote` works
against the live site, and a write there needs `--yes`.

| Command | What it does | Writes |
|---|---|---|
| `newsletter show` | The settings (address masked), this week's issue state and when it was gathered | no |
| `newsletter preview [--week 2027-W09] [--out file.html]` | Gathers and renders the issue for a week **without storing it**, and writes the HTML (and `.txt` beside it) to a local file, for checking in mail clients (FR-005c). Default week: the current one | no |

Exit codes: 0 done, 1 refused (no binding, no issue), 2 usage, 3 not found.

The list address, quiet setting, note, hold and send are done on the Organiser page, where the
reason and confirmation are asked for; the CLI doesn't duplicate them. Only the Worker holds the
email binding, so sending a copy for the client checks is on the page too ("Send me a copy", http.md).
