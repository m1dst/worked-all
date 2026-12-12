# Contract: organiser commands

A new `avatars` group in `npm run admin`, run by the `entrants` runner, alongside `aliases`. The
commands call the same services as the organiser pages (024). `--local` and `--remote` work as for
every other group; writes ask for confirmation against the remote database as usual.

| Command | Writes | What it does |
|---|---|---|
| `avatars pending` | no | Lists waiting photos: id, callsign, when sent, type and sizes. |
| `avatars approve <id> [--reason "…"]` | yes | Approves a waiting photo (as `POST /organiser/avatars/:id/approve`). |
| `avatars reject <id> --reason "…"` | yes | Rejects a waiting photo; the entrant sees the reason. |
| `avatars remove <CALL> --reason "…"` | yes | Removes an entrant's approved photo; the entrant sees the reason. |

- The command line can't show a picture; `pending` says to review photos on the organiser page, and
  `approve` prints the photo's SHA-256 so it can be matched to the audit trail.
- Refusals use the same messages as the API (already decided, no such photo, no approved photo).
- `status` gains the summary line "Photos waiting for approval: N" and, when any are waiting, the
  action "N photos waiting for approval (avatars pending)" (code `avatars-waiting`, linked to
  `/organiser#avatars` on the organiser page).
