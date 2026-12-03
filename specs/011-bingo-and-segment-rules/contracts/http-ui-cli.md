# Contract: HTTP, pages and commands (011)

## HTTP (public, cached with 006's `serve()`)

### `GET /contests/:id/cards` (new)

```json
{ "id": "bingo-2028", "size": 5, "freeCentre": true, "diagonals": true,
  "fingerprint": "9f…64 hex", "seed": null, "revealsAt": "2028-12-05T00:00:00Z" }
```

- `seed` is `null` until `now ≥ uploads_close_at`, then the 32-hex seed.
- `404 NOT_FOUND` for a contest without `bingo`, a draft, or a Bingo contest not yet seeded.
- **Cache version:** the contest's version plus the hour, so the reveal appears within the hour
  boundary: `seed` is checked against `now` when computing, and the version changes at the close.

### `GET /contests/:id/rules` (changed)

It adds `"bingo": { "fingerprint", "seed", "revealedAt" }` for Bingo contests, with the same reveal
rule.

### `GET /contests/:id/entrants/:callsign` (changed)

- **Bingo:**

  ```json
  "card": { "size": 5,
    "squares": [{ "row": 1, "column": 1, "target": "D", "label": "D",
                  "marked": { "at": "2028-03-12T14:02:00Z", "call": "DL1ABC", "band": "20m" } | null,
                  "free": false }],
    "lines": [{ "kind": "row", "index": 2 }], "fullHouse": false }
  ```

  `marked` shows only what progress pages already show (call, time, band).
- **Per-segment:**

  ```json
  "segments": [{ "id": "jan", "title": "January: continents", "score": 5, "rank": 2, "board": "jan" }]
  ```

### `GET /contests/:id` (changed)

It adds `"currentSegment": { "id", "title", "counts": "<generated sentence>" } | null`.

**No route ever returns `contest_seeds.seed` before the reveal (SC-004, tested).**

## Pages

- **Entrant page, Bingo:** a "Your card" table (contracts in research R7, R11). Below it: "Lines:
  Row 2, Column 4." or "No lines yet.", and "Full house!" when complete.
- **Entrant page, per-segment:** a "Months" list with score and rank per segment, and links to each
  segment board.
- **Contest overview:** "This month: <title>, <counts>".
- **`/contests/:id/cards`** (verifier):
  - shows the fingerprint, the seed (or "revealed when uploads close on …");
  - "Check the fingerprint" shows ✓ or ✗ with words;
  - "Show a card" takes a callsign field and renders that card (lazy chunk);
  - links from the Bingo rules page and Help.
- **Playground (010):** Bingo results show each entrant's card with "Playground cards: the real
  contest's cards will differ."

## Commands (008)

```text
npm run admin -- contest cards <id> [--callsign <CALL>] [--verify] [--env local|remote] [--json]
```

| When | Output |
|---|---|
| Before uploads close | the fingerprint only, and the time the seed will be revealed |
| After | the fingerprint, the seed, the fingerprint check (✓/✗); with `--callsign` the card as a 5-row grid; with `--verify` every stored card recomputed (exit 1 on any mismatch) |

`contest preview` (008) uses the stored seed for a published contest and `PREVIEW-SEED` for a
file, and says which. `contest publish` creates the seed for a Bingo contest in its batch and
prints the fingerprint. `contest amend` refuses a change to `bingo` or the Bingo entity of a
published contest.
