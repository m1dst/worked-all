# Quickstart: validating the Public Site (006)

## Prerequisites

- **As 005's quickstart:** a local site, WAE 2027 open, test lists loaded, and the synthetic
  country file imported.
- **Scores:** upload the synthetic fixture logs for a few members (005 quickstart scenario 1), or
  run the e2e season helper.
- **Archive files:** synthetic examples in `apps/worker/test/fixtures/archive/`. Real ones (from the
  owner's URLs) live in `data/private/archive/` and are never committed.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | Leaderboards = engine ranking (SC-002); cache invalidation on score writes (SC-003); public data scan (SC-005); archive validation and import round-trip (SC-006) |
| `npm run test:e2e` | Home → leaderboard → entrant page → Hall of Fame journeys; axe in both themes at desktop and phone widths (SC-007); no requests to other sites (SC-008) |
| `npm run bench` | Public endpoints, cold and warm, with 200 entrants × 3 contests: ≤ 10 ms CPU, ≤ 45 queries, rows read per view (SC-004) |

## Scenarios

1. **Leaderboard (US1).**
   - Open `/contests/wae-2027/leaderboards/overall`: ranks, breakdown, search "G4O".
   - Withdraw an entrant (004): they disappear within a minute.
2. **Movement.**
   - Run `npm run scoring -- step`, then `npm run scoring -- snapshot` (takes the weekly snapshot now).
   - Upload more for one entrant: their row shows "up N since last week".
3. **Home and contest tabs (US2).**
   - The countdown, the top five and activity show; the Rules tab shows the engine's rendered rules
     for WAE 2027 (a test compares it with `renderRules` on the preset).
   - The Changelog shows the country-file entry with "N entrants' totals changed".
4. **Entrant page (US3).**
   - Open G4OED's page as a visitor: the score card, grid and map, and no contact data.
   - Signed in as G4OED: "What you need next" and "Your contacts".
5. **Hall of Fame (US4).**
   - `npm run archive -- validate apps/worker/test/fixtures/archive/bad.json` lists the problems.
   - `npm run archive -- import apps/worker/test/fixtures/archive/wac-2015.json --reason test`, then
     open `/hall-of-fame` and the scheme's page; the rows equal the file.
   - `archive remove-row … --reason` hides one row.
6. **Help (US5).** `/help` sections, and in-page links by keyboard.

Record the evidence in `checklists/requirements.md`.
