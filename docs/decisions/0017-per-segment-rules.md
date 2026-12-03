# ADR-0017: A period can have its own counting rules, and a board can add the periods up

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 011 FR-001–FR-006, FR-020 · **Research:** 011 R1, R2, R9

## Context
WORKED_ALL_SPEC §6 lists "Monthly Mini-Challenges": a different target each month, and a year
table adding the months up. Before 011 a segment could narrow contacts (bands, modes, a
condition), but every segment counted the same entity with the same points. A monthly scheme would
have needed twelve contests, with no year table.

## Decision
- **`segments[].rules`** (optional) overrides, for that period only:
  - the entity and its valid set;
  - `countOncePer`;
  - points;
  - the aggregate;
  - bonuses.

  Anything left out comes from the contest. A contest-wide `firstToComplete` bonus isn't inherited
  by a period.
- **Credits** of a period with rules carry `dims.segment` and are keyed on it, so the same entity
  can count in two periods.
- **The `segments` aggregate** (`combine: 'sum' | 'entered'`) on a whole-contest board reduces each
  period with that period's rules, then adds the totals or counts the periods scored in. A period
  that would inherit a `segments` or `bingo` aggregate sums its points instead.
- **Precedence:** a leaderboard's own `countOncePer` and aggregate beat its period's.
- **The rules page** has a "What counts in <period>" section for each period with rules. When the
  periods are added up, it also has one for each period whose contacts are narrowed, so no
  period's restriction goes unstated.
- **`contest@1`** gains only optional fields, and the engine version goes to 0.6.0. Every earlier
  document scores exactly as before (ADR-0006 precedent; every golden is unchanged).

## Alternatives rejected
- **Twelve contests and a hand-made year table:** there would be no year board, no shared entry,
  and twelve publishes.
- **`contest@2`:** the change is additive, and a new schema version would force every document to
  migrate.
- **Free-form per-segment code:** it breaks the closed vocabulary (ADR-0004) and can't produce
  rules text.

## Consequences
- `monthly-2028` is a preset with a hand-computed fixture. Every month uses an entity the engine
  already had, so the preset proves the override, not new fields.
- A period's rules are validated like a contest's, and the same errors are reported with the
  period's path.
