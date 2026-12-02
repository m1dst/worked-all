# Quickstart: validating Contest Lifecycle and Results (007)

## Prerequisites

- **As 006's quickstart:** a local site, synthetic country file and lists, and WAE 2027 registered.
- **Scores:** several entrants with the synthetic fixture logs (005), or the e2e season helper.
- **Real data:** none needed; certificates and results use synthetic callsigns only.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | Transitions in order and catch-up (SC-001); adjustments equal a rebuild over random sequences (SC-002); award preview equals the engine (SC-003); final results unchanged after a new country file, list and engine version (SC-004); privacy scan of results, certificates and verification (SC-008) |
| `npm run test:e2e` | Results tab, certificate printing on one A4 landscape page (SC-006), verification, axe in both themes and keyboard journeys (SC-009) |
| `npm run bench` | Results and certificate endpoints ≤ 10 ms CPU and ≤ 45 queries; finalisation rows written (SC-007) |

## Scenarios

1. **Lifecycle (US1).**
   - Register a contest as published with its start in the past; run the scheduled job (or
     `npm run results -- advance <id> --reason test`). Expect open, then closed, then judging as the
     clock passes each date, each on the changelog.
   - In judging, an upload of contacts in the period doesn't count for the contest, and entering
     or withdrawing is refused with "Results … are being prepared".
2. **Adjustments (US2).**
   - Find a fingerprint with `npm run scoring -- explain <id> <CALL> …` or "Your contacts".
   - `results adjust <id> disallow <CALL> <fingerprint> --public "Not in the other station's log"
     --reason test`. Run `npm run scoring -- step` until idle. The entrant's score drops or another
     contact takes the credit, and their explanation shows the reason.
   - `results adjust <id> points <CALL> overall -10 …` and `… disqualify <CALL> overall …`; check
     the leaderboard.
   - `npm run scoring -- rebuild <id>` reports no differences.
3. **Awards and finalising (US3).**
   - `results awards <id>` lists places, shared places and skipped entrants with reasons.
   - `results finalise <id> --reason test`: status final, revision 1, the changelog says "Results
     published".
   - Import a newer country file and run the jobs: the Results tab is unchanged.
4. **Results page (US4).** Open `/contests/<id>/results` as a visitor: podiums, tables, adjustments
   without private notes. The Hall of Fame lists the winners.
5. **Certificates (US5).**
   - Open a winner's certificate and print-preview it: one A4 landscape page.
   - Sign in as a participant: "Your certificates" on the account page.
   - `/verify/<ref>` confirms each reference; an unknown reference says so.
6. **Correction (US3 AS4).**
   - `results adjust <id> points <CALL> overall 5 …`, then `results correct <id> --note "Points
     restored after appeal" --reason test`.
   - The Results page shows revision 2 with the note and a link to revision 1. An unchanged
     certificate keeps its reference; a changed one verifies as superseded.

Record the evidence in `checklists/requirements.md`.
