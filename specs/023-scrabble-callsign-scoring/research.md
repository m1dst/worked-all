# Research: Scrabble callsign scoring and secret bonuses (023)

Each decision below was checked against the code as it stands on 2026-12-05 (engine 0.8.0,
migrations up to 0009, ADR-0022).

## R1. How the 2026 game was really scored

**Decision**: Reproduce the old scoring service's behaviour, not just the rules page. Four rules:
- A contact's value is `ScrabbleScore(CALL)` × the month's bonus.
- The month's score is the single highest value (`GroupBy(month).OrderByDescending(score).First()`).
- The year is the sum of the months (the club site's `ScrabbleLeague.astro` adds the monthly rows).
- Equal totals share the trophy and are sorted by callsign for display.

**Rationale**: Constitution VIII asks for every historical scheme to score to golden results. The
source (m1dst/SdarcFunctions `AdifLogImporter.cs` lines 344–373 and 639–686,
`ScrabbleBonusCalculator.cs`) is the authority. The rules page leaves out "best contact per month",
the only detail that changes standings.

**Notes from the source**:
- **Letters**: `char.IsLetter` with an A–Z switch, so other letters score 0. Digits score
  `c - '0'`. Everything else scores 0.
- **Callsign**: the ADIF `CALL`, upper-cased, with its `/P` or `/M`. Worked All's `call` field is
  `normalizeCallsign` = trim + upper case (radio-kit `ham/callsign.ts`), so it scores the same.
- **Bonuses**: the triple is tested first, then the double, so the largest wins. That is the
  engine's default `stack: false`.
- **Time**: the time is the QSO's UTC start (`QSO_DATE` + `TIME_ON`), which is also the engine's
  `qsoAt`.

**Alternatives considered**: Summing every contact's value, as the rules page implies. Rejected:
it doesn't match the published 2026 table.

## R2. Letter values as a third `points.value` function

**Decision**: Add the form
`points.value: { "fn": "letterValues", "of": "call" | "baseCall", "values": { "A": 1, … }, "digits": "face" | "table", "partial": false }`.
- `values` keys are single characters A–Z or 0–9, each with a whole-number value from 0 to 100.
- `digits: "face"` (the default) scores 0–9 at face value. With `"table"`, the digits come from
  `values`, and an absent digit scores 0.
- `partial: false` (the default) requires all 26 letters. With `true`, an absent letter scores 0.
- Any other character scores 0.

The compiled `pointsOf` reads the field from the enriched QSO. The engine already has `call` and
`baseCall`, so no new field is needed for the value.

**Rationale**: It sits beside `distanceKm` and `distanceBands` in `compile.ts` (`pointsOf`),
`rules-text/render.ts` (`pointsText`) and `spec.ts`/`spec-docs.ts`. Multipliers, aggregates and
explanations then work unchanged (FR-003).

**Alternatives considered**:
- A list of value tables (`contests/lists`): lists hold membership, not numbers.
- A per-character `dimension` map: dimensions map one value to a label, not a sum over characters.
- A hard-coded "scrabble" function: Constitution III bans contest-specific code, and other games
  need other tables.

## R3. Expressing "best contact per month, summed over the year"

**Decision**: Use existing primitives only:
- **Segments**: `period.segments` gives eleven months, each with
  `rules: { points: { value: <letterValues>, multipliers: [the month's] } }`.
- **Contest aggregate**: `{ "kind": "best", "per": ["segment"], "take": 1 }`. Inside a segment
  this is the single best credit.
- **Year board**: `aggregate: { kind: "segments", combine: "sum" }`.
- **Monthly boards**: one per month (`segment: "jan"` and so on), as in `monthly-2028`.
- **Entity and counting**: `entity.of: "call"` with
  `countOncePer: ["entity", "date", "hour", "minute", "band", "mode"]`.
- **Ties**: `ranking.tieBreak: ["score:desc"]`, so equal scores share a place.

**Why that counting rule**: the engine keeps the *earliest* credit in each slot (`score/merge.ts`,
research 002 R2). With `["entity", "segment"]`, an early unbonused contact with G4ABC would beat a
later tripled one, and the month's best would be wrong. A bonus depends only on the contact's
minute, band and mode (every condition the pool or the 2026 rules use). So within one slot of
call, date, hour, minute, band and mode, every credit has the same value. Which one is kept
doesn't matter, and the best credit of the month is exact. No new "keep the highest" primitive is
needed. Validation of a contest with secret bonuses warns if a secret rule uses a field outside
the slot (FR-005 data model), because then the earliest-wins rule could hide a bonus.

**Rationale**: The 011 machinery already supports per-segment points and a segments board
(`compile.ts` 404–411). Task T-verify confirms that `best` with `per: ["segment"]` inside a segment
and a one-key tie-break behave as described. Without that check, scrabble-2026's golden results
would fail first.

**Alternatives considered**: A new "max" aggregate. Rejected as unnecessary: `best` with `take: 1`
is the maximum.

## R4. Where secret rules live: a fingerprint in the public file, the rules in a private file

**Decision**:
- **Public file**: the contest file carries a public declaration with no rule in it.

  ```json
  "secretBonuses": {
    "multipliers": [2, 3],
    "stack": false,
    "commitments": [
      { "scope": "jan", "fingerprint": "<64 hex>" },
      …
    ]
  }
  ```

- **Private secrets file** (`secret-bonuses@1`, normally `data/private/contests/<contest-id>.secrets.json`):
  holds, per scope, the `salt` (32 hex) and the multiplier rules (`when`, `times`, `label`,
  `description`).
- **Fingerprint**:

  ```
  SHA-256("worked-all-secret-bonuses|<contest id>|<scope>|<salt>|<canonical JSON of the rules>")
  ```

- **Checking and storage**: `contest draft` and `contest amend` take `--secrets <file>`. The
  server checks every commitment against the file and stores the rules in a new private table,
  `contest_secrets`.

**Rationale**:
- **FR-012 for free**: the fingerprints are in `rules_json`, so `rules_hash` (Constitution V) covers
  them.
- **FR-011 for free**: changing a secret rule changes the public file. It can only happen through
  the existing audited `contest amend`, whose changelog already records the old and new rules
  hashes and diffs. The diff shows only the fingerprint change.
- **Nothing public reads the secrets**: `rules_json` is read and served publicly in about 15 places
  (contest pages, boards, results, certificates, playground handover, snapshot). Keeping secret rules out of it means
  none of those can leak them, and no existing route needs auditing for redaction.
- **Repository and installation**: the public, committable contest file holds only fingerprints.
  The private file lives under `data/private/`, which is already gitignored (FR-016).

**Alternatives considered**:
- **The site generates the salt at publish, like Bingo's seed (ADR-0018).** Rejected. Either
  `rules_json` would change at publish, so its hash would no longer match the reviewed draft, or
  the fingerprint would sit outside `rules_hash` and need its own amendment path. With an organiser
  draw, who generates the salt doesn't affect fairness: the organiser knows the rules anyway
  (spec Assumptions), and the fingerprint freezes them at publish. The salt still comes from a
  secure random source, in the tooling. FR-007's "the site MUST generate a salt" is met by the
  site's own admin tooling. The data model notes this.
- **Secret rules inline in `rules_json` and redacted on every read.** Rejected: too many readers,
  and a single missed one leaks everything.
- **Encrypt the rules in the public file.** Rejected: a key has to be managed, and it adds nothing
  over a private table.

## R5. Scoring with secrets on the server

**Decision**:
- **Merge**: a pure engine function `withSecrets(contest, secrets)` returns the contest with each
  scope's secret multipliers appended. A segment scope goes into that segment's
  `rules.points.multipliers` (creating `rules.points` from the contest's points if absent). The
  scope `"*"` goes into the contest's own `points.multipliers` and every segment's.
- **Marking**: each appended multiplier carries `secret: { scope, index }` and the neutral label
  `"Secret bonus ×N"`.
- **Stored rows**: `pointsOf` sets `multiplierLabel` to the neutral label and a new
  `credit.secretRef = "<scope>#<index>"`. Stored score rows therefore never hold rule text.
- **Worker load**: `compiledFrom` loads the contest's `contest_secrets` rows with the contest and
  compiles `withSecrets(contest, secrets)`. The cache key gains the secrets' combined fingerprint
  (already implied by `rules_hash`, but kept explicit for safety). The upload snapshot query batch
  gains one statement.

**Rationale**:
- The engine stays pure and deterministic (Constitution IV).
- The browser has no secrets, so the upload preview and playground compile the plain contest and
  say "secret bonuses may add to these scores" (FR-020).
- Free-tier budget: one more query in an existing batch, and no extra CPU per QSO beyond evaluating
  the multipliers.

**Alternatives considered**: Applying secret multipliers in a post-pass outside the engine.
Rejected: it would fork scoring logic and break "incremental equals rebuild".

## R6. Reveal

**Decision**:
- **Reveal time**: a scope is revealed when `now ≥ revealAt`. `revealAt` is the segment's
  `uploadsCloseAt` if set, otherwise the contest's `uploads_close_at`; the `"*"` scope uses the
  contest's. With Q2 = B, every Scrabble scope reveals at the contest's close.
- **Rules response**: `GET /contests/:id/rules` adds
  `secretBonuses: [{ scope, fingerprint, revealsAt, revealed: { salt, rules } | null }]`.
- **Cache versions**: the rules, boards, entrant and explanation responses add the count of
  revealed scopes to their version, so the first request after a reveal rebuilds (the same pattern
  as Bingo's `REVEALED_SQL`).
- **Explanations**: credits with `secretRef` show "×3, secret bonus" until revealed, then the
  rule's label and description.
- **Rules page**: the generated page shows the declaration before the reveal, and the revealed
  rules in the multiplier list after it.
- **Verifier**: a public page, `/contests/:id/secrets`, and a command,
  `contest secrets <id> --verify`, recompute each fingerprint in the browser or in Node.

**Rationale**: It reuses 011's reveal pattern (ADR-0018) and its cache-version trick, which was
proven in production with Bingo.

## R7. Public backups and privacy

**Decision**: Treat `contest_secrets` like `contest_seeds`. A full owner backup (encrypted) holds
it; any public export never does. The 011 backup test is extended. The privacy scan (feature 006)
gains a check that no unrevealed salt or rule label appears in public responses. Secret rules are
never logged: the admin commands print them only on explicit `--show`.

## R8. The bonus rule pool and the draw

**Decision**:
- **Pool**: the engine module `bonuses/pool.ts` holds `BONUS_POOL_VERSION` and ~20 templates of
  the 12 kinds in FR-013. Each template has:
  - `kind`, `params` (ranges or choices), and `describe(params)`, which gives a plain sentence;
  - `when(params)`, which gives an engine condition from the existing vocabulary;
  - `requires` (for example "segment contains a Friday the 13th"), decided by enumerating the
    period's minutes.
- **Draw**: `drawBonuses(contest, spec, seed, exclude)` is pure. It uses radio-kit's seeded PRNG
  (`random`, cyrb128 → xoshiro128**, as Bingo does) with the seed string
  `worked-all-bonus-draw|<contest id>|<pool version>|<seed>`. For each scope in order, and for
  each requested multiplier in descending order:
  1. shuffle the eligible templates;
  2. reject a template whose kind was used in the previous scope or already in this scope;
  3. reject a template with the same `when` already chosen;
  4. reject one that matches no minute of the scope, or every minute (warning case);
  5. take the first that passes.

  If none passes, the draw fails naming the scope and the constraint (spec edge case), and writes
  nothing.
- **Coverage**: the share of the scope's minutes that match, from the same enumeration. Band and
  mode templates report "depends on activity". A month is at most 44,640 minutes and the draw runs
  in Node, so enumeration is cheap.
- **Salts**: a fresh 32-hex salt per scope from `crypto.getRandomValues`, generated by the tooling
  after the draw. Salts are not part of the seeded draw, so the same seed gives the same rules but
  new salts.
- **Same rules again**: SC-005 compares rules, not salts.

**Rationale**: Templates are data plus small pure functions inside the engine package. Contest
files never contain code (Constitution III). The seeded PRNG is the one randomness the engine
allows (Constitution IV).

**Alternatives considered**: A pool as a JSON list file. Rejected: describing and checking whether
a rule can occur needs logic, and templates expand into conditions from the closed vocabulary.

## R9. A missing condition: the last day of the month

**Decision**: Add the time field `dayFromMonthEnd` (number; 1 on the last day, 2 the day before),
computed from `qsoAt`.

**Rationale**: The 2026 "last day (28th)" was hard-coded for February. A pool template needs to
work in any month and in leap years. Every other template kind is expressible with `month`, `day`,
`weekday`, `nthWeekdayOfMonth`, `hour`, `minute` (`in`, `mod`, `between`), `band` and `mode`.

## R10. Proving scrabble-2026 independently (SC-001, SC-002)

**Decision**:
- **Oracle**: a test-only TypeScript port of the C# `ApplyMonthlyBonus`/`IsTripleBonus`/
  `IsDoubleBonus` and the letter-score switch, transcribed line by line with a comment giving the
  source commit.
- **Bonus test**: compare the oracle with the compiled preset's multiplier for every minute from
  2026-01-01T00:00Z to 2026-12-01T00:00Z (480,960 minutes).
- **Callsign test**: compare letter scores over a generated corpus of at least 1,000 synthetic
  calls (prefixes, `/P`, `/M`, `/MM`, prefix designators, numeric suffixes, lower case). The corpus
  uses synthetic calls only, never real entrants.
- **Golden results**: a synthetic three-entrant fixture in `__fixtures__/scrabble-2026` with
  hand-computed results (as for the other presets).

**Rationale**: An oracle written from the original source is independent of the engine's
implementation, as Bingo's fixtures were checked against War Machines.

## R11. Callsign tiles

**Decision**: An optional `leaderboards[].callsignTiles: true`, valid only when the board's points
use `letterValues`. The web component `CallsignTiles` renders `aria-hidden` tiles beside a
visually hidden plain callsign, inside the existing QRZ link. Colours come from theme tokens.
Board JSON gains `tiles: { values }` so the browser needs no rules lookup.

## R12. Versions and ADRs

**Decision**:
- **Engine 0.9.0**: `letterValues`, `secretBonuses` and `withSecrets`, `credit.secretRef`,
  `dayFromMonthEnd`, `callsignTiles`, and the bonus pool `BONUS_POOL_VERSION = 1`.
- **Schema**: stays `contest@1`, with additive optional properties. New document format
  `secret-bonuses@1` with its own JSON Schema in `contests/schema/`.
- **ADR-0023**: letter-value points.
- **ADR-0024**: secret bonuses, the commitment, the private file and the reveal.
- **ADR-0025**: the bonus pool and seeded draw.
- **Migration 0010** `secret_bonuses.sql`.
- **Existing presets**: score unchanged (Constitution VIII), proved by the existing golden suite.
