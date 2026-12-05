# Contract: HTTP, pages and commands (023)

## HTTP

These are public routes, cached with feature 006's `serve()`.

**Cache version rule**: every route below that shows secret-bonus state appends
`:<revealed scope count>` to its version. The count is computed in SQL from `contest_secrets` and
the reveal times, like 011's `REVEALED_SQL`. The first request after a reveal therefore rebuilds.

### `GET /contests/:id/rules` (changed)

It adds, for contests with `secretBonuses`:

```json
"secretBonuses": [
  { "scope": "jan", "fingerprint": "3f9c…", "revealsAt": "2027-12-05T00:00:00Z",
    "revealed": null },
  { "scope": "feb", "fingerprint": "a01d…", "revealsAt": "2027-12-05T00:00:00Z",
    "revealed": { "salt": "9b1f…", "rules": [{ "when": {…}, "times": 3, "label": "…", "description": "…" }] } }
]
```

- `revealed` is `null` while `now < revealsAt`.
- `when` is included after the reveal so the verifier can recompute the fingerprint.

### `GET /contests/:id/secrets` (new)

It returns the same array, with the contest's id and title, for the verifier page. A contest
without `secretBonuses` returns `404 NOT_FOUND`.

### Explanations and entrant pages (changed)

A credit with a secret bonus carries `"secret": { "times": 3, "revealed": false }`. After the
reveal it becomes `"secret": { "times": 3, "revealed": true, "label": "…", "description": "…" }`.
The stored `multiplierLabel` ("Secret bonus ×3") is what older clients show.

### Boards (changed)

A board with `callsignTiles` adds `"tiles": { "values": {…}, "digits": "face" }`.

**No route returns `contest_secrets.salt`, `rules_json` or `draw.seed` before the reveal (SC-004).
The privacy sweep test covers this.**

## Pages

- **Rules page**:
  - before the reveal: the "secret bonuses" paragraph (contracts/engine.md) with the fingerprints
    and a link to the verifier;
  - after the reveal: each month's revealed rules with label, description and multiplier.
- **Verifier, `/contests/:id/secrets`** (lazy chunk): for each scope it shows the fingerprint and
  either "Revealed when uploads close on …" or the rules and a "Check" button. The button
  recomputes the fingerprint in the browser and shows ✓ "matches the fingerprint published on
  <date>" or ✗ with words. It is linked from the rules page and Help.
- **Upload preview** (005): for a contest with `secretBonuses`, a note above the scores says
  "Secret bonuses may add to these scores. They're applied when your log is uploaded."
- **Playground** (010):
  - a second, optional paste box: "Secret bonuses file (optional)";
  - when it is filled, the file is checked against the contest (fingerprint ✓/✗ per scope), and
    scoring uses it, labelled "Using the pasted secret bonuses";
  - when it is empty, the same note as the upload preview.
- **Leaderboards with `callsignTiles`**: the callsign cell shows tiles. Each letter has its value
  in the corner. They are `aria-hidden`, with a visually hidden plain callsign inside the QRZ link.
  They wrap at phone width, use theme tokens only, and keep contrast in both themes.
- **Admin status**: lists each contest with secret bonuses. For each scope it shows stored ✓/✗,
  the fingerprint match ✓/✗ and the reveal time. It never shows the rules.

## Commands (008)

All commands run in Node, use the `--env local|remote` convention and are audited where they
write.

```text
npm run admin -- contest bonuses pool [--json]
npm run admin -- contest bonuses draw <contest file> --spec 3x1,2x1 [--seed <text>] [--exclude <template,…>]
        [--secrets <out file>] [--dry-run]
npm run admin -- contest bonuses redraw <contest file> --secrets <file> --scope <id> [--seed <text>]
npm run admin -- contest bonuses seal <contest file> --secrets <file>
npm run admin -- contest bonuses show <contest file> --secrets <file>
npm run admin -- contest secrets <id> [--verify] [--show] [--env …] [--json]
```

| Command | Behaviour |
|---|---|
| `bonuses pool` | Lists each template: id, kind, parameters, an example description and typical coverage (FR-015). |
| `bonuses draw` | Draws for every scope. The default seed comes from a secure random source and is printed. It writes the secrets file (default `data/private/contests/<id>.secrets.json`, refusing a path git doesn't ignore, as `contest new` does with `files.isPrivate`) with fresh salts. It then writes the fingerprints into the contest file's `secretBonuses.commitments`. It prints a summary per scope: kind, multiplier and coverage, with no descriptions unless `--show`. `--dry-run` prints and writes nothing. |
| `bonuses redraw` | Redraws one scope, keeping the other scopes' rules and salts. The redrawn scope gets a new salt. The fingerprints are updated. |
| `bonuses seal` | After hand edits to the secrets file, recomputes the salts that changed and every fingerprint, and updates the contest file. It refuses when the contest is published (use `contest amend`). |
| `bonuses show` | Prints the rules per scope. For the organiser only. |
| `contest draft <file> --secrets <file>` (changed) | Runs `checkSecrets`, then stores the contest and its `contest_secrets` rows in one batch. Without `--secrets`, a contest with commitments is refused (`SECRETS_MISSING`). |
| `contest publish` (changed) | Refuses if any commitment has no stored, matching row, or if `commitments` is empty. |
| `contest amend <id> <file> --secrets <file>` (changed) | Allowed for scopes not yet revealed. The changelog entry reads "Secret bonuses for <scope> changed (fingerprint a01d… → 77e2…)". Changing a revealed scope is refused (`SECRET_ALREADY_REVEALED`). Results are rebuilt as for any amendment. |
| `contest secrets <id>` | Before the reveal, prints fingerprints and reveal times. `--show` also prints the stored rules (organisers). `--contacts [--scope <id>]` lists every bonused credit: entrant, UTC time, worked call, base value, multiplier and rule (organisers only, never over HTTP). `--verify` recomputes every stored scope's fingerprint against `rules_json` (exit 1 on mismatch). |
| `npm run contest -- validate <file> [--secrets <file>]` (changed) | With `--secrets`, also runs `checkSecrets`, and warns `SECRETS_PATH_NOT_IGNORED` when git doesn't ignore the secrets file's path (FR-016). A contest file can't hold secret rules: the schema has no place for them, so an attempt is refused as an unknown property. |
| `contest preview <file> --logs <dir> [--secrets <file>]` (changed) | Scores with the secrets when given, and says so. |
| `contest rules <file> [--secrets <file> --as-revealed]` (changed) | Prints the rules page. `--as-revealed` shows the page as it will look after the reveal. |

A pre-commit-style test, `no-private-files.node.test.ts` (extended), fails if any file matching
`*.secrets.json` or with `"format": "worked-all/secret-bonuses@1"` is tracked by git outside
test fixtures. Synthetic test fixtures are under `__fixtures__` and are allowed.
