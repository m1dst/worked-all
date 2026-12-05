# ADR-0023: Letter-value points: a callsign scores the values of its characters

**Status:** Accepted · **Date:** 2026-12-05 · **Spec:** 023 FR-001–FR-004, FR-017 · **Research:** 023 R1–R3

## Context
SDARC ran Scrabble 2026 on its old scoring service (m1dst/SdarcFunctions at
`ebfab189c68d9d37cb5b77a36ead1fb53a67fda5`). Each worked callsign scores like a Scrabble word,
digits score their face value, and an entrant's month is their single best contact. Constitution
III forbids contest-specific code, so the next Scrabble year must be a rules document. The engine
could only give a credit a fixed number of points or a distance.

## Decision
- **The setting:**

  ```
  points.value: { fn: "letterValues", of: "call" | "baseCall", values, digits?, partial? }
  ```

  It sits beside `distanceKm` and `distanceBands`.
  - `values` maps single characters `A`–`Z` and `0`–`9` to whole numbers 0–100.
  - `digits: "face"` (the default) scores digits at face value. With `"table"`, digits come from
    `values`, and an absent digit scores 0.
  - `partial: false` (the default) requires all 26 letters. With `true`, an absent letter scores 0.
  - Any other character scores 0.
- **Which field is scored**: whatever `of` names, after radio-kit's normalisation (trim and upper
  case). `call` keeps `/P` and `/M`, as the 2026 service did. `baseCall` drops them.
- **Explanations** show each character's part. The rules page groups the table by value and works
  an example.
- **The 2026 game needs no other new primitive** (research R3):
  - eleven month segments, each with its own points and multipliers;
  - `aggregate { kind: "best", per: ["segment"], take: 1 }` for the month's single best contact;
  - a `segments`/`sum` year board;
  - `ranking.tieBreak ["score:desc"]` for joint places.
- **The counting rule**: the engine keeps the **earliest** credit in each `countOncePer` slot
  (002 R2). With a slot of callsign and month, an early unbonused contact would beat a later
  bonused one with the same call, and the month's best would be wrong. Scrabble therefore uses
  `countOncePer ["entity", "date", "hour", "minute", "band", "mode"]`. Every multiplier depends
  only on the contact's time, band and mode, so all credits in one slot have the same value.
  - **The warning**: `MULTIPLIER_FIELD_OUTSIDE_SLOT`, raised when a `best` contest's multiplier
    uses a field that isn't in (or derived from) the slot.
  - **Fields derived from `date`** count as in the slot: `month`, `day`, `weekday`,
    `nthWeekdayOfMonth`, `dayFromMonthEnd` and `weekOfYear`.

## Alternatives rejected
- **A hard-coded "scrabble" function:** it's contest-specific code (Constitution III), and other
  games want other tables.
- **A `list@1` of values:** lists hold membership, not numbers per character.
- **A "keep the highest credit" dedupe mode:** it would change the engine's order-independent
  minimum (002 R2) for one game. The narrower slot gives the same answer with existing machinery.
- **Summing every contact, as the 2026 rules page implies:** it doesn't match the published 2026
  table, which the old service built from each month's best contact.

## Consequences
- **Engine 0.9.0.**
- **`scrabble-2026` is a historical preset (Constitution VIII).** It is proved three ways:
  - against a line-by-line port of the 2026 C# for every minute of the contest;
  - against a callsign corpus;
  - against a hand-worked fixture.

  Locally, it is also checked against the published 2026 league table using the private replay
  logs.
