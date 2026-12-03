# Contract: HTTP, pages and commands (011)

## HTTP (public, cached with 006's `serve()`)

### `GET /contests/:id/cards` (new)

```json
{ "id": "bingo-2028", "size": 5, "freeCentre": true, "diagonals": true,
  "members": ["1", "2", "A", "B", "…"],
  "fingerprint": "9f…64 hex", "publishedAt": "2028-01-02T09:00:00Z",
  "seed": null, "revealsAt": "2028-12-05T00:00:00Z" }
```

- `members` is the frozen, sorted draw set (public: it's the targets).
- `seed` is `null` until `now ≥ uploads_close_at`, then the 32-hex seed.
- `404 NOT_FOUND` for a contest without `bingo`, a draft, or a Bingo contest not yet seeded.
- **Cache version:** the contest's version plus a "revealed" flag (`now ≥ uploads_close_at`), so
  the first request after the close rebuilds the body with the seed.

### `GET /contests/:id/rules` (changed)

It adds `"bingo": { "fingerprint", "seed", "revealedAt" }` for Bingo contests, with the same reveal
rule. Its cache version gains the same "revealed" flag, so a page cached before the close is never
served after it.

### `GET /contests/:id/entrants/:callsign` (changed)

- **Bingo:**

  ```json
  "card": { "size": 5,
    "squares": [{ "row": 1, "column": 1, "target": "D", "label": "D",
                  "marked": { "band": "20m" } | null, "free": false }],
    "lines": [{ "kind": "row", "index": 2 }], "fullHouse": false }
  ```

  `marked` holds only the band, as progress grids do: never a worked callsign or a contact time
  (006 FR-014; included in the privacy scan).

### `GET /me/contests/:id/card` (new, signed in)

The entrant's own card, as above, with `marked: { band, call, at }`. Private, `no-store`.
- **Per-segment:**

  ```json
  "segments": [{ "id": "jan", "title": "January: continents", "score": 5, "rank": 2, "board": "jan" }]
  ```

### `GET /contests/:id` (changed)

It adds `"currentSegment": { "id", "title", "counts": "<generated sentence>" } | null`.

**No route ever returns `contest_seeds.seed` before the reveal (SC-004, tested).**

## Pages

- **Entrant page, Bingo:** a card table (contracts in research R7, R11): target and band publicly;
  for the signed-in entrant's own card, the marking contact too. Below it: "Lines:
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
| After | the fingerprint, the seed, the fingerprint check over the seed and frozen members (✓/✗); with `--callsign` the card as a grid; with `--verify` every stored card recomputed from the frozen members (exit 1 on any mismatch) |

`contest preview` (008) uses the stored seed for a published contest and `PREVIEW-SEED` for a
file, and says which. `contest publish` creates the seed for a Bingo contest in its batch and
prints the fingerprint. `contest amend` refuses a change to `bingo` or the Bingo entity of a
published contest.
