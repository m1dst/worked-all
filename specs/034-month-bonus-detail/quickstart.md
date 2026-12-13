# Quickstart: checking 034

## Local

1. `npm test -- --project rules-engine packages/rules-engine/test/score/period-detail.test.ts packages/rules-engine/test/rules-text/period-bonuses.test.ts`
   should be green, including ties, stacked and secret labels, and a whole-contest bonus in every
   month.
2. `npm test -- --project worker apps/worker/test/public/period-detail.test.ts apps/worker/test/results/detail.test.ts`
   should show:
   - the writer stores detail;
   - finalise copies it;
   - unrevealed secret periods are redacted, and revealed or final ones are not;
   - the backfill fills only NULL detail and never changes totals;
   - statement counts are unchanged.
3. Real data (needs the local backup in `data/private/`): `npm test -- --project admin-node scripts/admin/detail.real-data.node.test.ts`.
   All 20 entrants × 11 months should match a recount from the credits (SC-001), and 25 bonuses
   should be listed across the months (SC-002).
4. `WA_E2E_PORT=8790 npx playwright test tests/e2e/period-detail.spec.ts` should pass the following:
   - a period table at 320 px and at desktop width passes axe (SC-007);
   - a secret-bonus contest shows no bonus name, size, count or list before the reveal, and all of
     them after it (SC-003).
5. The whole suite: `npm run typecheck && npm run lint && npm run format:check && npm test`, then
   the full e2e run.

## Live, after merge and deploy (each step needs the owner's OK)

1. `npm run admin -- backup --env remote`.
2. `npm run admin -- results detail scrabble-2026 --env remote` is a dry run. It should report 240
   and 240, with totals unchanged.
3. `npm run admin -- results detail scrabble-2026 --apply --reason "034 period detail" --yes --env remote`.
4. Open January on https://workedall.sdarc.net (the Scrabble 2026 leaderboard, January). It should
   show the columns and the introduction. Spot-check the winner's best contact against a recount
   (SC-006).
5. Check that nothing else changed: `results status scrabble-2026 --env remote` still shows
   revision 1, and the same awards and certificates (SC-004).
