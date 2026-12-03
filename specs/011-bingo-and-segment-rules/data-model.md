# Data model: Callsign Bingo and Per-Segment Rules (011)

## Rules document additions (`worked-all/contest@1`, all optional)

```text
period.segments[].rules?: {
  entity?: Entity                  // of, validSet, label, labelPlural, displayAs
  countOncePer?: string[]
  points?: Points
  aggregate?: Aggregate            // sum | best | count (not segments, not bingo)
  bonuses?: Bonus[]                // completeSet | workedList (firstToComplete stays contest-wide)
}

bingo?: {
  size: 3 | 4 | 5
  freeCentre?: boolean             // odd sizes only; default false
  diagonals?: boolean              // default true
  points: { square?: number (0–100, default 0), line: number (0–1000), fullHouse: number (0–10000) }
}

leaderboards[].aggregate (new kinds):
  { kind: 'segments', combine?: 'sum' | 'entered' }   // whole-contest board of a contest with segment rules
  { kind: 'bingo' }                                    // default (and only) kind for a Bingo contest
```

### Validation rules (errors unless noted)

| Rule | Code |
|---|---|
| A segment override is checked by the same structure and semantic rules as the contest's own fields | existing codes, path `/period/segments/n/rules/...` |
| A whole-contest board where any segment has rules must use `segments` | `SEGMENT_RULES_NEED_SEGMENTS_AGGREGATE` |
| `segments` aggregate only where some segment has rules; never on a per-segment board | `SEGMENTS_AGGREGATE_MISPLACED` |
| `bingo.size` is 3, 4 or 5 | `BINGO_SIZE` |
| `freeCentre` needs an odd size | `BINGO_FREE_CENTRE_EVEN` |
| `bingo` needs an enumerable `entity.validSet` with at least size² (size² − 1 with a free centre) members | `BINGO_SET_TOO_SMALL` (names the shortfall) |
| The set is within 20% of the card's size | `BINGO_SET_BARELY_BIGGER` (warning: cards will look alike) |
| A Bingo contest's boards use `bingo` (or no aggregate) | `BINGO_AGGREGATE` |
| `bingo` aggregate without `bingo` | `BINGO_AGGREGATE_WITHOUT_CARD` |
| `bingo` together with segment `rules` | `BINGO_WITH_SEGMENT_RULES` (out of scope) |

## Engine types (new or changed)

| Type | Change |
|---|---|
| `EntrantContext` | `card?: string[]` (size² canonical targets; `FREE` where free) |
| `ExplanationCode` | `NOT_ON_CARD` |
| `Score.breakdown` | for `bingo`: `{ squares, lines, fullHouse }`; for `segments`: one key per segment id |
| `CompiledContest` | `segmentRules: Record<segmentId, CompiledRuleSet>`; `bingo: CompiledBingo \| null` |
| New `bingoMembers(cc): string[]` | the valid set's members, sorted canonically: what is frozen with the seed |
| New `bingoCard(members, cc, seed, callsign): string[]` | pure, deterministic, from the frozen members (research R3) |
| New `cardLines(card, marked, size, diagonals)` | rows, columns, diagonals completed |
| `ENGINE_VERSION` | `0.6.0` |

## Database: migration `0007_bingo.sql`

| Table | Columns | Notes |
|---|---|---|
| `contest_seeds` | `contest_id` PK FK, `seed` (32 hex), `members` (JSON: the frozen, sorted draw set), `fingerprint` (64 hex, over the seed and members), `created_at` | created once, when a Bingo contest is first published; never updated or deleted while the contest exists |
| `bingo_cards` | `contest_id`, `player_id` (FK), `callsign`, `targets` (JSON), PK (`contest_id`, `player_id`) | written once per entrant per contest on first need |

No personal data beyond the callsign, which `players` already holds. Account deletion (004) keeps
the `players` row, so `deleteAccount` deletes the entrant's `bingo_cards` rows itself.

## HTTP (new and changed)

| Route | Change |
|---|---|
| `GET /contests/:id/rules` | adds `bingo: { fingerprint, seed \| null, revealedAt \| null }` for Bingo contests |
| `GET /contests/:id/cards` (new) | `{ size, freeCentre, diagonals, members, fingerprint, seed \| null, revealsAt }`; public, cached (version includes "revealed") |
| `GET /contests/:id/entrants/:callsign` | adds `card` (Bingo: targets, marked + band, lines; never a worked call or time) and `segments` (per-segment) sections |
| `GET /me/contests/:id/card` (new) | the signed-in entrant's own card with each square's marking contact (call, time, band) |
| `GET /contests/:id` | adds `currentSegment` (id, title, what counts) for per-segment contests |

## Fixtures

| File | Holds |
|---|---|
| `contests/presets/monthly-2028.json`, `bingo-2028.json` | the presets |
| `contests/presets/__fixtures__/monthly-2028/` | `entrants.json`, `log-*.adi`, `expected.json`, `rules.expected.md`, `lists/` |
| `contests/presets/__fixtures__/bingo-2028/` | the same, plus `seed.txt` (fixture seed) and `cards.expected.json` (hand-checked cards) |
