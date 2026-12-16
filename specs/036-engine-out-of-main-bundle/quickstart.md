# Quickstart: verifying 036

## Prerequisites

`npm ci` at the repository root. To get the "before" numbers, use `main` before 036 is merged.

## 1. The main chunk is lighter (US1, SC-001)

```sh
npm run build
```

Expected:
- `Main chunk: index-….js` is at most 110 KB gzipped (it was 150.0 KB before);
- `Bundle budget OK` names the largest chunk, a lazy one, under 200 KB.

## 2. The guard catches a regression (US3, SC-004)

In `apps/web/src/frame/CallsignTiles.tsx`, change the import to the root entry
(`from '@worked-all/rules-engine'`) and add a use of `compileContest`. Then run `npm run build`.

Expected: the build fails with "The main chunk carries rules engine code: …", naming
`compile/compile.ts` among others. Revert the change.

## 3. First pages load only the main chunk (US1, SC-002)

```sh
npx playwright test tests/e2e/first-page-weight.spec.ts
```

Expected: it passes on desktop and phone. To check by hand, run the production build with
`npx tsx scripts/e2e-server.ts` (the dev server doesn't bundle), open the browser's network panel
with the cache disabled, and open a leaderboard: one script file (`index-*.js`) is loaded.

## 4. Nothing scores differently (US2, SC-003)

```sh
npm test
npm run typecheck
npm run lint
npx playwright test
```

Expected: everything passes with no changed expectations. That includes the engine's golden
historical schemes, the parity tests, and the playground, upload preview, cards, secrets, year
story and organiser preview journeys.

## 5. A missing chunk after a deploy (FR-006)

This is covered by step 3's 404 case. To check by hand on the dev site: open the site, then rebuild
it so the chunk names change, then open the playground in the old tab. The page reloads once and
opens the playground. It never shows a blank screen.

## 6. Record the numbers (FR-010)

Put the before and after main-chunk sizes, and the largest chunk, into ADR-0039. Then ask the owner
whether to change the build's limit.
