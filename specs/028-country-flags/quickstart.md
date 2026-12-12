# Quickstart: validating Country Flags

**Feature**: [spec.md](spec.md) | Contracts: [http.md](contracts/http.md), [cli.md](contracts/cli.md)

## Prerequisites

- radio-kit with the `flags` module (release v0.6.0, or the local link `../radio-kit` while
  developing).
- `npm install`, then `npm run build` (copies the flag pictures into `apps/web/dist/flags/`).

## 1. The table is complete (radio-kit)

```sh
cd ../radio-kit && npm test -- flags
```

Expect: every snapshot entity has a row; every flag has a 32 × 24 PNG; borrowed and placeholder rows
give a reason; `npm run flags:render` twice leaves `git status` clean.

## 2. Worker behaviour

```sh
npx vitest run --project worker test/flags
```

Expect:
- a score write sets `entries.home_entity` (G4ABC → `G`, GM4ABC → `GM`, a `/MM` callsign → NULL);
- board, results and entrant responses carry `flag` with the **same statement count** as before;
- rules list countries only for country contests;
- My contacts rows carry `country`.

## 3. Pages

```sh
WA_E2E_PORT=8790 npx playwright test tests/e2e/flags.spec.ts
```

Expect, desktop and phone:
- flags beside callsigns on the leaderboard, results and entrant pages;
- flags beside country names in the grid, "What you need next" and the rules list;
- the map without flags;
- a Country column in My contacts and in the upload preview's custom-values table;
- no `.flag` on a certificate;
- axe passes;
- no sideways scroll at 320 px;
- every request stays on the site;
- a screen reader's accessible name for a leaderboard row's callsign cell is the callsign alone.

## 4. Budgets

- `npm run build`: the bundle check passes (main chunk ≤ 150 KB).
- `npm run bench`: score writes and My contacts stay within their measured CPU (FREE_TIER_BUDGET.md).
- In the browser's network panel, a 200-row leaderboard's first visit fetches only the distinct flags
  shown (≤ 50 KB), and a reload fetches none.

## 5. Backfill (local rehearsal first)

```sh
npm run rehearse
npm run admin -- entrants home-countries --all --reason "028 backfill"            # dry run
npm run admin -- entrants home-countries --all --apply --reason "028 backfill"    # local only
npm run admin -- entrants home-countries --all --reason "028 backfill"            # changes nothing
```

On the live site, ask the owner before running with `--apply`.

## 6. Doctor and imports

Import a country file with an entity the table lacks (test fixture). Expect the import to print
`Entities without a flag: …`, and `npm run doctor` to warn without failing.
