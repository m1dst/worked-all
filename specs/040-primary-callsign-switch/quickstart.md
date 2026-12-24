# Quickstart: checking the primary callsign switch

## Kit (before the Worked All PR)

In `radio-kit`: `npm test`, then `npm run release:check`. The owner pushes tag `v0.12.0`. In
Worked All: `npm run kit:switch -- --tag v0.12.0`, then `npm run check:kit-pin`.

## Local

1. `npm run dev`, register `2E0WHQ`, and keep the access key. Tick "remember me".
2. Request alias `M9WHQ` from the account page; approve it as an organiser
   (`npm run admin -- aliases approve <id>`).
3. Upload a log whose records have no station callsign, so they take the primary.
4. **Switch** (User Story 1): on the account page choose "Make this my main callsign" for M9WHQ and
   confirm. Expect:
   - the account page shows M9WHQ as main and 2E0WHQ under other callsigns;
   - the boards and the entrant page show M9WHQ within a minute;
   - `npm run admin -- entrants show M9WHQ` shows the switch time.
5. **Nothing breaks** (User Story 3):
   - the session is still signed in; sign out and sign in as `2E0WHQ`, then as `M9WHQ`, with the
     same key: both work and land on M9WHQ's account;
   - a revoked alias, an unknown callsign and a wrong key all show "Callsign or access key is
     incorrect.";
   - reload with "remember me": signed in without typing;
   - open `/contests/<id>/entrants/2E0WHQ`: the address becomes `…/M9WHQ`;
   - upload the same log again: no contact counts twice (the totals do not change).
6. **Limit**: try to switch back at once: refused with the time you can switch again. As an
   organiser, switch it back with a reason from the entrant's organiser account page: allowed; the
   entrant sees the notice on their account page and can dismiss it.
7. **Lists** (User Story 4): put `M0XYZ` (no list entry) and its approved alias `G4XYZ` (on
   `members`) in an open contest; after the re-score the entrant counts as a member.
8. **Published results**: finalise a contest before a switch; after it, the results, certificate
   and verify page still show the old callsign, and adjustments in that table do too.

## Tests

- `npm test` (Worker, admin-node, web), `npm run lint`, `npm run typecheck`, `npm run build`.
- The new e2e spec: `WA_E2E_PORT=<free port> npx playwright test tests/e2e/primary-callsign.spec.ts`
  at phone and desktop widths.
- `npm run test:e2e -- --shard=N/4` for all four shards.

## Live (after the owner approves the merge, which deploys)

- `npm run doctor`: all green; the scoring runner drains the deploy re-score (one request per open,
  closed or judging contest) and goes idle.
- Each such contest's changelog shows "Club lists now also count an entrant's approved other
  callsigns." with a count of entrants whose totals changed.
- `npm run scoring -- rebuild --all`: identical for every contest that can still change.
