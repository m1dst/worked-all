# Contract: Organiser CLI (004)

```text
npm run entrants -- <group> <command> [args] [options]
```

## Common options

These are the same as for `npm run refdata` (003 `contracts/cli.md`):

| Option | Meaning |
|---|---|
| `--env local\|remote` | Which database to use (default `local`) |
| `--as <organiser>` | The organiser name recorded as the actor (default `$WA_ORGANISER`, else `organiser`) |
| `--config <wrangler config>` | Which wrangler config to read |
| `--json` | Print machine-readable output |
| `--yes` | Skip the confirmation before remote writes |

- The CLI opens the database with radio-kit's `openD1`. Every value is a bound parameter.
- Exit codes:
  - 0: success
  - 1: the command was refused (the reason is printed)
  - 2: usage error, including a missing `--reason`
- Every write is audited with the actor (`organiser:<name>`), time, target and reason.
- `--persist-to <dir>` points a local run at another state directory, as wrangler's option does (the e2e server uses `.wrangler/e2e-state-<port>`).
- `--reason` is required wherever a command shows it, and must be 1–300 characters.

## Entrants

| Command | Effect |
|---|---|
| `entrants list [--contest <id>] [--group <G>] [--status active\|suspended\|deleted\|withdrawn\|incomplete]` | Prints a table: callsign, status, aliases, and for `--contest` also group, declarations, entered, first upload and entry status |
| `entrants show <CALL>` | Prints the player, aliases, alias requests, entries with declaration history, session count and last seen. Never prints keys or verifiers |
| `entrants suspend <CALL> --reason …` | Revokes all sessions and sets `suspended` |
| `entrants restore <CALL> --reason …` | Sets `suspended` back to `active`. A deleted account is restored only through `recovery issue` |
| `entrants delete <CALL> --reason … [--confirm <CALL>]` | Deletes the account as in FR-030, after a typed confirmation |

## Recovery

| Command | Effect |
|---|---|
| `recovery issue <CALL> --reason …` | Revokes any earlier unused codes and all sessions, then prints the code **once**. The code is valid for 72 h. On a deleted account it also restores the account (`entrant.restore`). On a suspended account it is refused |

## Aliases

| Command | Effect |
|---|---|
| `aliases pending` | Lists `requested` alias requests |
| `aliases approve <request-id> --reason …` | Approves the request. Refused, naming the holder, if the callsign is registered or already approved. Writes an `entrant` rescore request |
| `aliases add <CALL> <ALIAS> --reason …` | Approves an alias directly, without a request |
| `aliases reject <request-id> --reason …` | Rejects the request |
| `aliases revoke <ALIAS> --reason …` | Revokes the alias and writes an `entrant` rescore request. The callsign becomes free to register |

## Entries

| Command | Effect |
|---|---|
| `entries set-group <contest> <CALL> <GROUP> --reason … [--private]` | Audits the change, adds a changelog entry (`entrant-group`; the reason is left out with `--private`) and writes a rescore request |
| `entries set-declaration <contest> <CALL> <id>=<value> --reason …` | Changes a declaration even when it is locked. The value must still be one of the declared options. Writes a `declaration_changes` row and a rescore request |
| `entries withdraw <contest> <CALL> --reason … [--private]` | Withdraws the entry and adds a changelog entry (`entrant-withdrawn`) |
| `entries restore <contest> <CALL> --reason …` | Restores a withdrawn entry |
| `entries add <contest> <CALL> --reason … [--declare id=value …]` | Creates an entry for an entrant (`entered_by=organiser`). Works after uploads close, until the contest is `final` |

## Registration

| Command | Effect |
|---|---|
| `registration show` | Prints the mode, the allowlist size and whether the human check is configured |
| `registration mode <open\|lists\|allowlist\|closed> --reason …` | Sets the registration mode |
| `allowlist add <CALL>… [--note …] --reason …` / `allowlist remove <CALL>… --reason …` | Adds or removes up to 100 callsigns per call, each validated |
| `settings club-name "<name>" --reason …` | Sets the header text (installation data, constitution II) |

## Contest registry (added to `npm run refdata`, 003's CLI)

| Command | Effect |
|---|---|
| `contest register <rules.json> --status <draft\|published\|open\|closed> --reason …` | Validates the rules document with the engine (refused on errors; warnings printed). Writes `contests` and 003's `contest_refdata` in one batch (research R7). Refuses any change of `rules_hash` once the contest is open; amendments belong to 007 |

## Example (WAE 2027 dress rehearsal)

```text
npm run refdata -- contest register contests/presets/wae-2027.json --status published --reason "WAE 2027 published"
npm run entrants -- registration mode lists --reason "Members and invited clubs"
npm run entrants -- recovery issue G4OED --reason "Lost key; confirmed at club night"
npm run entrants -- entries set-group wae-2027 M0ANA SWINDON --reason "Moved clubs in March"
```
