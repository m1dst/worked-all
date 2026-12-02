# Contract: Results CLI (007)

```text
npm run results -- <command> [options]
```

The common options are those of `npm run entrants`: `--env local|remote`, `--as <name>`, `--config`,
`--persist-to`, `--json` and `--yes`. Audit rows use `organiser:<name>`. Exit codes are 0 for
success, 1 for a refusal and 2 for a usage error.

- **Writes:** every write needs `--reason "…"` (≤ 300 characters). Without `--yes` it asks for
  confirmation.
- **Finalise and correct** also ask the organiser to type the contest id.

| Command | Effect |
|---|---|
| `results status <contest>` | Status; next transition and when it's due (or "overdue"); adjustments (active, undone, pending correction); pending re-scoring work; whether finalising is possible and why not; the current revision |
| `results advance <contest> --reason` | Makes every overdue time-based transition now (FR-006). Refuses when nothing is due. Never goes backwards, and never to final |
| `results adjust <contest> disallow <CALL> <fingerprint> --public "…" [--note "…"] --reason` | Disallows one contact and re-scores the entrant at once, locally (research R4); the queued job is the fallback. In judging, or as a pending correction when final |
| `results adjust <contest> points <CALL> <board> <±N> --public "…" [--note "…"] --reason` | Adds or subtracts points on a board (R5) |
| `results adjust <contest> disqualify <CALL> [<board>] --public "…" [--note "…"] --reason` | From one board, or from the contest when no board is given |
| `results adjustments <contest> [--all]` | Adjustments with id, entrant, effect, public reason, private note, who and when, and state. `--all` includes undone ones |
| `results undo <contest> <adjustment-id> --reason` | Undoes an unpublished adjustment; an undone disallowance re-scores the entrant at once, locally |
| `results awards <contest>` | The award preview with every decision (R6): places, shared places, skipped entrants and why, and places not awarded and why |
| `results finalise <contest> --reason` | Shows the preview, confirms, and publishes revision 1 (R7). Refused unless the contest is in judging with no pending re-scoring |
| `results correct <contest> --note "<public changelog note>" --reason` | Re-scores entrants with pending disallowances, shows the new preview and what changed against the current revision, confirms, and publishes revision N+1 (R9). Refused when there are no pending corrections |

**Warnings**: a `--public` text containing a callsign other than the entrant's asks for
confirmation (R14).

**JSON output** (`--json`):
- `status` gives `{ status, next: { to, dueAt } | null, adjustments, pendingJobs, canFinalise,
  reasons[], revision }`.
- `awards` gives the engine's decision log plus the disqualifications.
