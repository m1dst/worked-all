# Quickstart: checking fun awards (026)

## Prerequisites

- The repository is installed (`npm ci`). The test harness and the local server apply migrations,
  including `0013_fun_awards.sql`.
- **For the real-data checks only:** `data/private/scrabble-2026/` holds the logs, `entrants.json`,
  `league.json` and `fun-reference.json`. These are private and never committed.

## 1. Synthetic checks (no private data)

```text
npm test -- packages/rules-engine/test/unit/fun       # every kind's measure, data rule, ties and figures
npm test -- apps/worker/test/fun                    # settings, preview, finalise, correction, certificates
npm test -- scripts/results/fun.node.test.ts        # the command: options, refusals, output, exit codes
npm test -- apps/web/src/pages/results-fun.test.tsx # the Results section and the certificate variant
```

**Expected:** all pass. The worker tests show that:
- a preview writes nothing;
- finalising stores one row per winner and one fun certificate each;
- a correction that disallows the Long Hauler's contact changes the winner in revision 2, while
  revision 1 still shows the old one.

## 2. Scrabble 2026 rehearsal (local, private data)

1. Re-run Scrabble 2026 into local D1 and move it to judging, as in 025's quickstart.
2. Switch fun awards on with
   `npm run results -- fun scrabble-2026 on --reason "Fun awards for the 2026 dinner"`.
3. Preview with `npm run results -- fun scrabble-2026`.
   **Expected:** 17 kinds given. At least 15 winners match `fun-reference.json`, and each
   difference is written up in [research.md](research.md#differences-from-the-reference) (SC-002).
4. Run the real-data test, `npm test -- scripts/results/fun.real-data.node.test.ts`. It is skipped
   without the private data.
5. Finalise with `npm run results -- finalise scrabble-2026 --reason "…"`.
   **Expected:** the summary counts the fun awards and fun certificates.
6. Serve the site locally and check these pages:
   - **`/contests/scrabble-2026` → Results:** a "Fun awards" section with the unofficial note,
     checked in light and dark mode, at 320 px and on a desktop.
   - **A fun certificate:** "Unofficial" appears, and print preview fits one A4 landscape page.
   - **`/contests/scrabble-2026/fun-certificates`:** one certificate per page.
   - **`/verify/<ref>`:** "Unofficial fun award".

## 3. End to end

```text
npm run test:e2e -- tests/e2e/fun-awards.spec.ts
```

**Expected:** the Results section, a certificate page and the print-all page pass axe on the phone
and desktop projects.

## 4. Live

The live run follows the 025 live re-run and asks before each write. The owner approves each step:

1. `results fun scrabble-2026 on --live --reason "…"`
2. preview
3. `results finalise --live`
