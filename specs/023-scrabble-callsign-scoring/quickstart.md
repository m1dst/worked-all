# Quickstart: validating 023

Run these from the repository root. All data is synthetic. The shapes are in
[data-model.md](data-model.md); the commands and routes are in
[contracts/http-ui-cli.md](contracts/http-ui-cli.md).

## 1. Engine: letter values and the 2026 game (US1, US4; SC-001, SC-002)

```sh
npm test -w @worked-all/rules-engine -- letter-values scrabble-2026
```

Expected:
- `K1ABC` scores 13, and `G4ABC/P` scores the value of G4ABC plus 3.
- Malformed tables are refused with `LETTER_VALUES_*` codes.
- The oracle sweep reports `480960 minutes, 0 differences`.
- The callsign corpus reports `≥1000 calls, 0 differences`.
- The `scrabble-2026` fixture matches `expected.json`: monthly best and the year sum.

```sh
npm run contest -- validate contests/presets/scrabble-2026.json
npm run admin -- contest rules contests/presets/scrabble-2026.json
```

Expected: the file is valid. The rules page shows the letter-value table, the worked example and
each month's public ×2 and ×3 rules.

## 2. Draw a new year (US3; SC-003, SC-005)

```sh
npm run admin -- contest new --from scrabble-template --id scrabble-test --year 2027 --title "Scrabble test"
npm run admin -- contest bonuses pool
npm run admin -- contest bonuses draw data/private/contests/scrabble-test.json --spec 3x1,2x1 --seed demo --dry-run
npm run admin -- contest bonuses draw data/private/contests/scrabble-test.json --spec 3x1,2x1 --seed demo
npm run admin -- contest bonuses draw data/private/contests/scrabble-test.json --spec 3x1,2x1 --seed demo --dry-run   # same rules again
npm run contest -- validate data/private/contests/scrabble-test.json --secrets data/private/contests/scrabble-test.secrets.json
```

Expected:
- Eleven scopes, each with one ×3 and one ×2, no repeats, and every coverage greater than 0 and
  less than 100%.
- The same seed draws the same rules.
- `commitments` is filled in the contest file, and the secrets file is under `data/private/`
  (gitignored).
- Validation passes, with fingerprints ✓.

Delete both files in `data/private/contests/` afterwards: they're test files, not a contest.

## 3. Secret, then revealed (US2; SC-004)

```sh
npm test -- secret-bonuses
npm run test:e2e -- secret-bonuses
```

The integration suite runs in the Workers runtime with D1:
1. Register and publish a synthetic contest with secrets.
2. Upload a log with a contact inside a secret window. The board shows the bonused score, and the
   explanation says "secret bonus ×3".
3. Sweep every public route, explanation and the public backup for the salt, the label and the
   description: nothing found.
4. Move the clock past the reveal. The rules show the revealed rules, the explanation names the
   rule, and the verifier is ✓.
5. Amend a revealed scope: refused with `SECRET_ALREADY_REVEALED`.

The e2e suite opens the rules page, the verifier and the playground with a pasted secrets file.

## 4. Tiles (US5)

```sh
npm run test:e2e -- callsign-tiles
```

Expected: the tiles render with their values, and a screen reader reads the callsign once. Axe
reports no violations at 360 px, in light and dark themes.

## 5. Nothing else moved (SC-006)

```sh
npm test && npm run typecheck && npm run lint && npm run build
```

Expected: every historical preset still matches its golden results, and everything passes.
