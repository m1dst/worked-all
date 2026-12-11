# Quickstart: Re-run a Finished Contest from Members' Logs

How to prove the feature works, first on synthetic data (in CI), then on Scrabble 2026's private
logs locally, and finally on the live site. Commands and options are in
[contracts/cli.md](contracts/cli.md).

## 1. Automated tests (synthetic data, run in CI)

```text
npm test                 # worker: the rerun service; admin-node: the command; web: the re-run note
npm run test:e2e         # the re-run note on a contest page, and an imported record claimed by recovery
```

They use the synthetic `contests/presets/__fixtures__/scrabble-2026` fixture (three made-up
entrants), and check:
- a dry run writes nothing (table digests are unchanged);
- each blocking problem refuses with nothing written;
- a real run's leaderboards equal its dry run;
- a second run changes nothing;
- a run stopped by a small test budget resumes;
- the imported records have no working key until recovery is used.

## 2. Local rehearsal with the real 2026 logs (the owner's computer)

Prerequisites: `data/private/scrabble-2026/` (from `npm run real-data:import`), `.cache/cty.dat`,
and a fresh local site (`npm run dev` once, or the e2e server's state folder).

1. Load lists that include every entrant, with their clubs, then check the plan before
   registering:

   ```text
   npm run admin -- contest rerun scrabble-2026 --rules contests/presets/scrabble-2026.json \
     --from data/private/scrabble-2026 --expect data/private/scrabble-2026/league.json --dry-run
   ```

   Expect: 21 entrants, all eligible; no unmatched files; no other contests; **147 of 147**
   published rows match (exit code 0).
2. Register and move to judging:

   ```text
   npm run admin -- contest register contests/presets/scrabble-2026.json --status open --reason "Re-run of Scrabble 2026"
   npm run admin -- results advance scrabble-2026 --reason "Its dates have passed"
   ```

3. Import (locally the budget guard uses the same 70,000 rows, so expect two runs unless the test
   clock is moved on a day with `WA_TEST_NOW`):

   ```text
   npm run admin -- contest rerun scrabble-2026 --from data/private/scrabble-2026 --reason "Re-run of Scrabble 2026"
   ```

   Expect exit code 2 after about 24,000 contacts, then exit code 0 on the next day's run, ending
   "Rebuilt scrabble-2026: 21 entrants scored."
4. Check:
   - `npm run admin -- contest rerun … --dry-run --expect …` again says "0 to store" and 147 of
     147 match;
   - the leaderboards at http://localhost:5173/contests/scrabble-2026/leaderboards show the same
     monthly scores;
   - the Overview shows the re-run note.
5. Finalise and view the results and a certificate:

   ```text
   npm run admin -- results awards scrabble-2026
   npm run admin -- results finalise scrabble-2026 --reason "Scrabble 2026 results"
   ```

6. Claim one record: `npm run admin -- recovery issue M0KYB --reason "Test"`, then redeem it at
   `/recover`. A new key is shown once, and the member's 2026 contacts are under "Your contacts".

## 3. The live run (needs the owner's go-ahead at each step)

The same steps with `--env remote`, after a backup (`npm run backup`). Each write asks first.
The import takes two UTC days because of the daily write budget. Finalise after the second run's
rebuild, once the dry run's numbers have been compared with the live leaderboards.
