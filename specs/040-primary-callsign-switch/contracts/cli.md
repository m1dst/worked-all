# Contract: admin command line

## `npm run admin -- aliases primary <ACCOUNT> <CALLSIGN> --reason "…" [--env remote]`

- `<ACCOUNT>`: the entrant's primary or any approved alias.
- `<CALLSIGN>`: one of the entrant's approved aliases, to become the primary.
- `--reason`: required, 1 to 300 characters; recorded in the audit trail.
- Runs the same switch as the organiser route (one shared implementation, as moderation does),
  with actor `organiser:<operator>`. No 24-hour rule. Writes the entrant's account notice.

Output:

```text
2E0WHQ -> M9WHQ: main callsign switched. 2E0WHQ is now another callsign.
Re-scoring queued in 2 contests.
```

`--json`: `{ "from": "2E0WHQ", "to": "M9WHQ", "contests": 2 }`.

Exit codes: `0` switched; `2` usage (missing reason, unknown account, not an approved alias);
`1` refused because the account changed at the same moment.

Listed in `npm run admin -- help` beside the other `aliases` commands.

## `npm run admin -- entrants show <CALLSIGN>`

Unchanged, except that it finds the account under an approved alias too, and shows when the primary
last changed.
