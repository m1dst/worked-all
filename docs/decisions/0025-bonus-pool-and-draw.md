# ADR-0025: A versioned pool of bonus rule templates and a seeded draw

**Status:** Accepted · **Date:** 2026-12-05 · **Spec:** 023 FR-013–FR-015 · **Research:** 023 R8, R9

## Context
Every Scrabble year needs about 22 fresh bonus rules: a double and a triple per month. In 2026
they were written by hand in code. The owner asked for "a collection of rules and select suitable
ones at random", so every game is different. Contest files can't contain code (Constitution III),
and the engine's only allowed randomness is an injected deterministic seed (Constitution IV).

## Decision
- **The pool** is `BONUS_POOL` in `packages/rules-engine/src/bonuses/pool.ts`, versioned by
  `BONUS_POOL_VERSION` (1). It has 12 kinds:
  - fixed minute, and fixed minute on a weekday;
  - whole hour, and hour on a weekday;
  - day of the month, nth weekday of the month, the last day of the month, Friday the 13th;
  - minutes in a set, minutes divisible by n;
  - themed dates;
  - band or mode.
- **Each template** expands its parameters into a condition from the closed vocabulary, a label
  and a plain description. A contest file only ever holds the expanded condition.
- **The draw** is `drawBonuses(contest, spec, seed, opts)`, a pure function that uses radio-kit's
  PRNG seeded with `worked-all-bonus-draw|<contest>|<pool version>|<seed>`. For each scope in
  order, largest multiplier first, it takes the first shuffled candidate that:
  - matches at least one minute of the scope and not every minute (enumerating the scope's
    minutes);
  - has a `when` not already used in the contest;
  - is of a kind not used in this scope, nor in the previous scope while alternatives remain.

  If no candidate qualifies, it throws `POOL_EXHAUSTED`, naming the scope, and returns nothing.
- **Coverage**: the share of a scope's minutes a rule matches, shown to the organiser. Band and
  mode rules show "depends on activity".
- **"The last day of the month"** needs the new time field `dayFromMonthEnd` (1 on the last day).
  The 2026 rule hard-coded the 28th for February.
- **The commands**: `contest bonuses pool|draw|redraw|seal|show`.
  - **Salts**: they come from the tooling's secure random source after the draw, so the same
    seed gives the same rules with new salts.
  - **Where results go**: the secrets file goes to a path git ignores, and the fingerprints go into
    the contest file.

## Alternatives rejected
- **A JSON list of ready-made rules:** whether a rule can happen in a given month (Friday the 13th,
  the 31st, 29 February) and its description need logic. Templates keep that logic in the engine.
- **Randomness at publish time on the server:** the organiser wants to see and adjust the rules
  before publishing, and the draw belongs with the other organiser tooling.

## Consequences
- **Changing the pool** (adding a template, changing a description) bumps `BONUS_POOL_VERSION`.
  Old draws stay reproducible from their recorded pool version only while that version's code
  exists, so the secrets file records the drawn rules themselves, not just the seed.
