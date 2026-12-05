# Quickstart: validating 021

## Kit

```sh
cd ../radio-kit
npm test                       # branding tests (pure project) pass
npm run release:check          # 0.2.0 ready (owner tags only on go-ahead)
```

## Worker and commands (local)

```sh
npm run dev -- --setup-only
npm run entrants -- settings logo set tests/fixtures/branding/logo.png --reason "test" --config wrangler.dev.generated.jsonc
npm run entrants -- settings logo set tests/fixtures/branding/logo.svg --reason "test" --config wrangler.dev.generated.jsonc   # refused: SVG
npm run entrants -- settings club-url https://www.example.org --reason "test" --config wrangler.dev.generated.jsonc
npm run entrants -- settings invite organiser@example.org --reason "test" --config wrangler.dev.generated.jsonc
npm run dev
curl -s localhost:8787/api/v1/config        # clubUrl, clubLogoUrl, clubInvite, sourceUrl
curl -sI "localhost:8787<clubLogoUrl>"      # image/png, immutable
curl -s localhost:8787/api/v1/version       # builtAt
```

The fixtures are synthetic images made for the tests, not a real club's logo.

## Site (by eye; SC-001)

Open the site at 320, 768 and 1280 px in light and dark:

- the header is white and sticky in light colours, with the logo on a plate linking to the club;
  uppercase navigation, with the current page underlined;
- the menu button works with the keyboard and Escape;
- the contest and Hall of Fame pages have the navy banner, pill, title and dates;
- tables have a blue header row and zebra rows, and winners show the cup and words;
- leaderboards show "QRZ" beside each callsign; archive tables link each callsign to QRZ.com in a
  new tab;
- the footer is dark, with "Times in UTC", the links, the club's name and the version line.

Compare with new.sdarc.net side by side.

## Automated

```sh
npx vitest run apps/web/src/contrast.test.ts      # every pair, both themes
npm test                                          # all CI projects
npm run test:e2e                                  # Playwright
npx playwright test -c playwright.acceptance.config.ts tests/acceptance/a11y-checklist.spec.ts   # 019 checklist
npm run ci:local                                  # full local CI before any push
```

Check: no request leaves the site on page load (the e2e network check lists only same-origin
requests).
