# Data Model: Contest Rules Engine

**Feature**: [spec.md](spec.md) · **Contracts**: [rules-document](contracts/rules-document.md), [engine-api](contracts/engine-api.md)

All entities are in-memory values. Persistence belongs to feature 005, whose storage must keep
**candidate credits** (all of them, for replace-mode deletions) and may cache winners and scores.

## Contest

The validated rules document (contract `rules-document.md`). Identity: `rulesHash` = SHA-256 of
canonical JSON. Immutable once a contest opens, except through an audited amendment, which
creates a new hash (constitution V).

## RefData

`{ countryTable: CountryTable (kit), countryVersion: "YYYY-MM-DD", lists: { [name]: ListSnapshot } }`
**ListSnapshot**: `{ name, version, entries: [{ value, group?, validFrom?, validTo? }] }`.
Membership "at QSO time" uses `validFrom ≤ qsoAt < validTo`.

## CompiledContest

`{ contest, rulesHash, cacheKey (rulesHash + countryVersion + list versions), boards: CompiledBoard[], needs: Set<Field>, validSetSize: number|null }`.
**CompiledBoard**: `{ id, title, entrantTest(EntrantContext), contactTest(EnrichedQso) → pass | failure code, keyOf(eq) → string, pointsOf(eq) → {points, multiplierLabel?}, aggregate, segment?, breakdown }`.

## EntrantContext

`{ entrantId, callsign, aliases[], swl: bool, group: string|null, declarations: {id: value}, lists: string[] (memberships now), firstUploadAt: epoch|null }`.

## EnrichedQso

The kit's normalised QSO (worked call, station resolution, `qsoAt`, band, mode, grid, extended
ADIF fields) plus the derived fields the contest `needs` (research R5). Absent fields are
`undefined`, never placeholder values.
Identity: `fingerprint` (kit `qsoFingerprint`).

## CandidateCredit

| Field | Notes |
|---|---|
| `board` | leaderboard id |
| `key` | canonical credit key (research R3) |
| `qsoAt`, `fingerprint` | ordering (`compareCredits`) |
| `points` | after multipliers |
| `dims` | values of `countOncePer` and `breakdown` dimensions (for reduce and display) |
| `bucket` | for `best` aggregates |

The **winner** per `(entrant, board, key)` is the minimum under `compareCredits`.

## Score

`{ entrantId, board, total, breakdown: {[dimValue]: number}, entities: number (distinct), bonuses: [{kind, label, points, at}], reachedAt: epoch|null, credits: number, completedAt?: epoch }`.

## Standing

`{ entrantId, board, rank (competition ranking), score: Score, tieBreakValues: [...] }`.

## AwardResult

`{ awardId, title, board, place, entrantId | null ("not awarded"), score }`.

## Explanation

`{ board, outcome: "counted" | "not-counted", code (contracts/explanations.md), message, credit?: {key, label, points}, supersededBy?: {call, qsoAt} }`.

## Issue (validation)

`{ severity: "error" | "warning", code, path (JSON Pointer, e.g. "/awards/1/leaderboard"), message, suggestion? }`.

## ChangeEntry

`{ at: epoch, kind: "amendment" | "reference-data", summary, fromHash?, toHash?, fromVersion?, toVersion? }`.
Supplied by feature 007 to `renderRules` for the public Changes section (constitution V).

## RulesView

`{ title, tagline, sections: [{ id, heading, blocks: Block[] }] }`, where `Block` is
`Paragraph | List | Table {caption, head, rows} | Example {rows: [contact, countsAs, points]} | Callout`.

## Lifecycle notes (for features 005/007)

- Upload: `enrich → map` → store candidates → recompute winners for touched keys → `reduceBoard` for touched boards.
- Country-file update (`follow`): for each stored QSO with a call affected by the diff
  (kit `continentMoves` and prefix changes), `reclassify`; re-map only those → recompute.
- Close: freeze reference versions; final `rankBoard` and `allocateAwards`.
