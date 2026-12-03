# Research: Callsign Bingo and Per-Segment Rules (011)

Decisions for the plan, each with the reason and what else was considered. References are to the
state after 010 (commit 758403b).

## R1. Schema and engine versions

- **Decision:** `worked-all/contest@1` gains two optional parts:
  - `period.segments[].rules`;
  - a top-level `bingo`.

  It also gains a new aggregate kind, `segments`. The engine version goes from 0.5.0 to 0.6.0, with
  one ADR per primitive (0017 per-segment rules, 0018 Callsign Bingo).
- **Rationale:**
  - This follows ADR-0006 (group multiplier): optional properties keep every existing document
    valid, and the engine version is part of the compiled-contest cache key, so results from
    different versions are never mixed (constitution III).
  - A `@2` schema would make every stored document and preset need a migration for no benefit.
- **Alternative:** `contest@2`. Rejected: nothing in `@1` changes meaning.

## R2. Per-segment rules: what a segment can override

- **Decision:** `segments[].rules` is a partial set of the contest's counting rules:

  ```text
  rules?: {
    entity?: Entity            // what counts (of, validSet, label, labelPlural, displayAs)
    countOncePer?: string[]
    points?: Points
    aggregate?: Aggregate      // not `segments`
    bonuses?: Bonus[]          // not firstToComplete across segments
  }
  ```

  The contact filter is still `segments[].contacts` (it exists already). Anything not overridden
  comes from the contest. At compile time each segment with rules gets its own compiled rule set:
  - `entityOf`, `validSet`, `pointsOf`, `keyDims`, `aggregate`, `bonuses`;
  - extra dimensions are folded into the contest's `needs`, so enrichment computes the union once
    per contact.
- **Scoring a contact:** when the contact's segment has rules, the segment's rule set is used. Its
  credit key always includes `segment`, so months never merge, and the credit carries
  `dims.segment`.
- **Precedence:** a leaderboard's own override (for example its `countOncePer`) beats its segment's
  for that leaderboard, and the rules text says so.
- **Boards:**
  - A board with `segment: <id>` scores that segment's credits with that segment's rules (as today,
    plus the overrides).
  - A whole-contest board of a contest where any segment has rules must use
    `aggregate: { kind: 'segments', combine: 'sum' | 'entered' }`. Its reduce groups credits by
    segment, reduces each group with that segment's aggregate and bonuses, then sums the segment
    totals, or counts segments with a total above zero. Validation refuses any other aggregate
    there, since mixed rules can't be summed as one set.
- **Rationale:**
  - FR-001 to FR-004.
  - Reusing reduce per segment keeps the order-independence argument intact: every per-segment
    reduce is already order-independent, and the combination is a sum or a count.
  - "Monthly Mini-Challenges" and "Club Net Ladder" (§6) are both expressible.
- **Alternatives:**
  - A list of sub-contests: no shared entrants, boards or awards.
  - Free-form per-segment predicates only: can't change what counts.

## R3. Bingo: the card

- **Decision:** a top-level `bingo`:

  ```text
  bingo?: {
    size: 3 | 4 | 5
    freeCentre?: boolean       // odd sizes only
    diagonals?: boolean        // default true
    points: { square?: number, line: number, fullHouse: number }
  }
  ```

  The card's targets come from the contest's `entity.validSet`, which must be enumerable (named
  list, country-file filter, built-in set) with at least size² members (size² − 1 with a free
  centre).
- **The draw set is frozen with the seed.** A country-file filter follows updates by default and
  synced lists change, so the live valid set can't be the card source: later entrants would draw
  from a different set, and the verifier would disagree with stored cards. When the seed is
  created, the valid set's members are sorted by canonical string and stored with it
  (`contest_seeds.members`). Every card, check and verification uses that stored list.
- **Card generation:** the engine's `bingoCard(members, cc, seed, callsign)`:
  1. take the frozen members (already sorted);
  2. seed a PRNG with `worked-all-bingo|<contestId>|<seed>|<CALLSIGN>|<card definition hash>`;
  3. Fisher–Yates shuffle;
  4. take the first size² (size² − 1) members, row by row;
  5. put `FREE` in the centre when asked.

  The result is the same on every platform: 32-bit integer arithmetic only, as War Machines' fleet.
  The card definition hash covers `bingo` and the entity, so an unrelated rules change (a title)
  doesn't reshuffle cards.
- **The PRNG:** cyrb128 → xoshiro128**, re-derived from War Machines'
  `packages/game-engine/src/prng.ts` (read, not changed) into radio-kit as `@sdarc/radio-kit/random`
  (constitution VI: generic, product-neutral). War Machines keeps its copy until its owner adopts
  the kit's.
- **Rationale:** FR-006, FR-007, SC-002. The seed is injected (constitution IV: randomness only
  from an injected deterministic seed).
- **Alternatives:**
  - `Math.random`: not reproducible.
  - Web Crypto randomness inside the engine: not deterministic.
  - Shipping the PRNG in the engine package: generic code belongs in the kit.

## R4. Bingo: scoring

- **Decision:**
  - **The card on the entrant:** `EntrantContext` gains an optional `card?: string[]` (size²
    canonical target strings, `FREE` where free). It's supplied by the caller (Worker, preview,
    playground), like `group` and `lists` are today. It is never computed inside map or reduce.
  - **Map:** for a Bingo contest, the card replaces the valid-set check: an entity on the entrant's
    card counts, even if a later reference-data update removed it from the set; anything else fails
    with a new explanation code `NOT_ON_CARD` ("DL isn't on your card"). `ENTITY_UNKNOWN` (no
    country found) still comes first. With no card in the context (a misconfigured caller), every contact
    fails `NOT_ON_CARD`, and the explanation says the card is missing.
  - **Reduce:** a new aggregate kind `bingo` (the default for boards of a Bingo contest; validation
    refuses others there):
    - marked squares are the card positions whose target has a winning credit, plus `FREE` once at
      least one target is marked (an entrant with no credits scores 0, so a free square alone never
      reaches an award's minimum);
    - `total = squares × points.square + lines × points.line + (full ? points.fullHouse : 0)`;
    - lines are rows, columns and (when `diagonals`) both diagonals, each counted once when every
      square in it is marked;
    - `breakdown` is `{ squares, lines, fullHouse }`;
    - `reachedAt` is the time of the credit that brought the score to its final value (as today);
    - `completedAt` is the time the full house was made.
  - `firstToComplete` works with Bingo through `completedAt` (the first full house).
- **Rationale:**
  - FR-008: order-independence holds, because the marked set is the set of winning keys (already
    order-independent) and lines are a pure function of it.
  - SC-003 is covered by extending 005's property test to a Bingo and a per-segment contest.
- **Alternative:** lines as bonuses of kind `bingoLine`. Rejected: bonuses are summed per board and
  don't know the card's geometry; one aggregate keeps the geometry in one place.

## R5. The seed: creation, storage, fingerprint, reveal

- **Decision:** a migration, `0007_bingo.sql`:

  ```sql
  CREATE TABLE contest_seeds (
    contest_id  TEXT PRIMARY KEY REFERENCES contests (id),
    seed        TEXT NOT NULL CHECK (length(seed) = 32),      -- 128 bits, hex
    members     TEXT NOT NULL,                                -- JSON array: the frozen, sorted draw set
    fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
    created_at  INTEGER NOT NULL
  );
  CREATE TABLE bingo_cards (
    contest_id TEXT NOT NULL REFERENCES contests (id),
    player_id  INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
    callsign   TEXT NOT NULL,
    targets    TEXT NOT NULL,        -- JSON array, size² strings
    PRIMARY KEY (contest_id, player_id)
  );
  ```

- **Creating it:** the seed is created in the same batch that first moves a Bingo contest to
  `published` (008 `contest publish`, or 003's `contest register --status published|open`), with
  `crypto.getRandomValues`. It's never created for a draft, and never replaced (`INSERT … ON
  CONFLICT DO NOTHING`).
- **Fingerprint:** SHA-256 hex of `worked-all-bingo-seed|<contestId>|<seed>|<members JSON>`. It
  commits to the draw set as well as the seed. The members are public from publication (they're
  the targets); the seed isn't.
- **Reveal:** the seed is readable through the API only when `now ≥ uploads_close_at`. That is
  checked at read time, so no job is needed and a clock can't be early. Cached responses that
  carry it (`/rules`, `/cards`) include a "revealed" flag in their version query, so the first
  request after the close rebuilds them.
- **Cards** are written once per entrant per contest, when their entrant context is first built
  for that contest (entry creation or first scoring), from the seed, the frozen members and their
  registered callsign. Rebuilds and rescoring read the stored card. A card's targets are public;
  the seed is not.
- **Account deletion (004)** keeps the `players` row (status `deleted`), so a foreign-key cascade
  never fires: `deleteAccount` deletes the entrant's `bingo_cards` rows in its batch.
- **Backups (008)** dump every table, so seeds and cards survive a restore. The manifest holds
  only row counts, as today. A contest with `bingo` and no seed row can't be scored: the scoring
  path raises `BINGO_SEED_MISSING` and the organiser's status says so.
- **Amendments (008):** `diffRules` treats a change to `bingo` or to the entity (`of`, `validSet`)
  of a Bingo contest as forbidden after publishing ("would change every card").
- **Rationale:** FR-011 to FR-014, SC-004. Publishing can't be undone, so the organiser can't
  retry for a better seed (spec FR-011).
- **Alternative:** seed in the rules document. Rejected: the document is public from publication,
  so the seed would be too.

## R6. Where cards come from in each path

| Path | Seed | Card source |
|---|---|---|
| Worker scoring, rebuilds, rescoring (005) | `contest_seeds` | `bingo_cards` (created on first need) |
| 008 `contest preview` of a published contest | `contest_seeds` | computed from the seed (nothing written) |
| 008 preview of an unpublished file, 010 playground | the fixed `PREVIEW-SEED`, shown as such | computed |
| Golden fixtures | the fixture's `seed` in `entrants.json` | computed |

## R7. What entrants and visitors see

- **Contest page:** for a contest with segment rules, the overview shows the current segment's
  challenge (its title and the generated "What counts" text) and a per-segment boards list.
- **Entrant page (006):**
  - **Per-segment contests:** a "Months" section, each segment with the entrant's score and rank
    on its board, from the existing standings cache.
  - **Bingo contests:** the card, a `<table>` with row and column headers ("Row 2", "Column 4"):
    - on the public page a marked square shows "✓ D, 20m" (target and band only, as progress
      grids: never the worked callsign or time, 006 FR-014);
    - signed in, on their own card, the entrant also sees the contact ("✓ D: DL1ABC, 12 Mar 14:02
      UTC, 20m"). That comes from a `/me` endpoint, not the public view;
    - an unmarked square shows "· needed";
    - the free square shows "Free".

    Completed lines are listed in words ("Row 2, Column 4, Diagonal ↘"), and the full house is
    announced.
- **Rules page:** for Bingo, a generated "Your card" section (size, lines, points). The response
  adds the seed's fingerprint and, after uploads close, the seed with a link to the verifier.
- **Verifier page,** `/contests/:id/cards`:
  - shows the fingerprint and, when revealed, the seed;
  - "Check the fingerprint" recomputes SHA-256 in the browser;
  - "Show a card" takes a callsign and computes the card with the same engine function (a lazy
    chunk, as the playground).
- **Rationale:** FR-005, FR-010, FR-013, FR-021.

## R8. Tools

- **008 `contest preview`** passes cards per R6.
- **008 adds `contest cards <id> [--callsign C] [--verify]`:**
  - it prints the fingerprint;
  - after the reveal it prints the seed, verifies the fingerprint, and prints a card, or verifies
    every stored card (`--verify`);
  - before the reveal it prints only the fingerprint (FR-012 applies to organisers too).
- **010 playground:** scoring passes `PREVIEW-SEED`. The results show each entrant's card (the same
  component as the site's) with "Playground cards: the real contest's cards will differ."
- **Rationale:** FR-013, FR-016.

## R9. Presets

- **`monthly-2028.json` (Monthly Mini-Challenges 2028):**
  - twelve calendar-month segments;
  - each overrides the entity or its filter, for example:
    - January: continents (count);
    - February: 6 m squares (grid4, 6m only);
    - March: club members worked (baseCall in members);
    - April: CQ zones;
    - May: prefix initials on 2 m;
    - June: UK/EI squares;
    - July: countries on 6 m;
    - August: satellite contacts;
    - September: WPX prefixes;
    - October: countries on 160 m;
    - November: UK counties via custom field;
    - December: prefix initials on 10 m (the engine has no suffix-letter field, so §6's "Alphabet
      Soup" waits for one);
  - per-month boards, a "Year" board (`segments`, `sum`), and per-month and year awards.
- **`bingo-2028.json` (Callsign Bingo 2028):**
  - `entity: prefixInitial` (34 members);
  - a 5×5 card with a free centre and diagonals;
  - points: square 1, line 5, full house 25;
  - `firstToComplete` 10;
  - boards: overall and per club.
- **Fixtures:** synthetic logs and hand-computed `expected.json` (constitution VIII). The monthly
  fixture ships the reference data its months need (a members list for March; the UK counties
  custom values in the logs for November) and scores with the synthetic country file. The Bingo
  fixture's `entrants.json` gives the fixture seed, and the golden cards are listed in
  `cards.expected.json`, hand-checked.
- Every month's entity is one the engine already supports, so the preset proves the override, not
  new fields.

## R10. Performance (Free plan, SC-005)

- **Cards:** compilation builds each segment's rule set once (cached with the compiled contest).
  A card is a `Set` lookup per contact, and the shuffle runs once per entrant per contest (34
  members).
- **Reduce:** for `segments`, one pass grouping credits by segment. For `bingo`, a size² grid
  check.
- **Benches:** a 500-contact batch against `bingo-2028` and `monthly-2028`, with the 003/005
  workerd bench method, against the same budget as WAE 2027.

## R11. Accessibility

- The card is a data table: `<th scope="col">Column n</th>` and `<th scope="row">Row n</th>`.
- Each cell's state is in text ("✓ marked", "needed", "free"), with colour only reinforcing it.
- Lines are listed in a sentence below the table.
- At phone width the table scrolls in a labelled region (`role="region" aria-label="Your card"
  tabindex="0"`), as other wide tables do.
- axe and keyboard e2e cover the entrant page and the verifier.
