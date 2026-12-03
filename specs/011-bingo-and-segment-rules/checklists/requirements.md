# Specification Quality Checklist: Callsign Bingo and Per-Segment Rules

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-03
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Validation iteration 1 (2026-12-03): all items pass, with no clarification markers.
- **Scope:** both primitives in one feature, as the owner chose on 2026-12-03 (AskUserQuestion:
  "Both primitives").
- **Terms used:** "seed", "fingerprint (a cryptographic hash)" and the rules-document field names
  (`countOncePer`) are the domain's own vocabulary, already used in WORKED_ALL_SPEC §5 and §6 and in
  War Machines. They are not implementation choices.
- **Decisions taken as defaults** (in Assumptions), each open to `/speckit-clarify`:
  - diagonals count by default;
  - the seed is revealed when uploads close;
  - one card draws from one valid set (mixed kinds are out of scope);
  - a monthly contest's whole-contest board sums the months;
  - card sizes are 3×3, 4×4 and 5×5; the free square is centre-only on odd sizes;
  - cards are public, like progress.
- **Left to the plan:** whether the schema change is `@1` with optional fields or `@2`
  (constitution III, 002's schema ADR).

## Implementation evidence

- **T004 (baseline, 2026-12-03):** before any behaviour change, `packages/rules-engine/test/golden/presets.test.ts`
  (all 13 presets) and `apps/worker/test/scoring/property.test.ts` passed unchanged.
- **T009, T016 (engine):** every existing golden (`expected.json`, `rules.expected.md`) is unchanged
  after per-segment rules and Bingo. The engine suites pass in Node, workerd and jsdom.
- **T013 (SC-002):** 1,000 cards from one seed give the same pinned digest (`25fe5a2f`) in Node,
  workerd and jsdom.
- **T017–T019 (presets):** `monthly-2028` and `bingo-2028` score their fixtures to the hand-computed
  `expected.json` at the first run of the hand-written numbers; the working is in each fixture's
  README. One correction was to the hand-written file's format, not its numbers: vacant award
  places are listed as `null`. The Bingo cards were checked twice, independently of the engine: a
  separate Python implementation (which also reproduces War Machines' pinned PRNG vector) and War
  Machines' own `prng.ts`, imported read-only. Both rules texts were generated with `UPDATE_GOLDEN=1`
  and read; reading them led to three renderer fixes:
  - a period whose contacts are narrowed now gets its own "What counts in" section when periods are
    scored separately; August's satellite-only rule had been stated nowhere;
  - "At a glance" and "What counts" say that periods can differ;
  - Bingo wording: the score line, no points-per-contact example, and "first full house".
- **Free square (finding while hand-computing T018):** the free square counts only once a real
  square is marked. Before this, an entrant with no contacts scored 1 and could take an award
  whose minimum is 1. Contract and research R3 are updated, with a unit test in
  `bingo-score.test.ts`.
- **T038 (quickstart scenarios, 2026-12-03):** each scenario runs end to end, through the real
  command functions, Worker routes and the e2e server, on local databases only:
  1. **Monthly:**
     - `contest new --from monthly-2028` validates (`scripts/admin/contest-new.test.ts`);
     - `contest preview` ranks each month on its own rules, and the year sums them
       (`scripts/admin/preview.test.ts`);
     - the playground matches the golden results (`apps/web/src/playground/score.test.ts`).
  2. **Bingo:**
     - `contest cards` refuses a draft;
     - `contest publish` prints the fingerprint (`scripts/admin/cards.test.ts`);
     - the rules page shows the fingerprint, and uploads mark the cards with completed lines named
       (`apps/worker/test/public/bingo-pages.test.ts`, `tests/e2e/bingo.spec.ts`).
  3. **Reveal:**
     - before the close no route holds the seed (`apps/worker/test/privacy-011.test.ts`);
     - after it, `/rules` and `/cards` show the seed through the cache, "Check the fingerprint" says
       ✓ in the browser (`tests/e2e/bingo.spec.ts`), and `contest cards --verify` exits 0.
  4. **Amend:** changing `bingo.size` is refused (`apps/worker/test/contests/amend-bingo.test.ts`).
  5. **Restore:** seeds and cards are identical after backup and restore into a fresh local
     database (`scripts/admin/backup-bingo.node.test.ts`). `--verify` recomputes them from the
     stored members (`scripts/admin/cards.test.ts`).

  Also, through the CLIs by hand: `npm run contest -- validate` passes for both presets, and
  `npm run admin -- help contest` lists `contest cards`. The offline `npm run contest -- score`
  can't score these presets, because it has no members list or seed (as for `wam-2022`).
  `contest preview` is the tool for them. While trying it, that CLI was given the shipped lists,
  which list-based presets need.

