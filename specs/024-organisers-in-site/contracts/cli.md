# CLI contract

The common options are unchanged (`--env local|remote`, `--yes`, `--as`, `--json`, `--reason`).
Writes to remote ask for confirmation unless `--yes`.

## `npm run admin -- organisers <command>`

| Command | Effect |
|---|---|
| `organisers list` | callsign, granted at, granted by, email set (yes/no; never the address) |
| `organisers add <CALL> --reason "…"` | grants the role; the callsign must be a registered, active entrant; audit `organiser.grant`; notice + email to every organiser |
| `organisers remove <CALL> --reason "…" [--force]` | removes the role and the stored email; refuses the last organiser unless `--force` (recovery); audit + notice |

## `npm run refdata -- members reject <run> --reason "…"`

(Also listed in `admin help members`.) A held sync becomes `superseded`, with audit
`members.reject`. Refused unless the run is `held`.

## Unchanged behaviour, shared code

The following commands produce the same output and audit rows as today, but now call the shared
worker services:
- `recovery issue`;
- `contest register` (and `admin contest draft|publish`);
- `admin status` (with backups still read locally).
