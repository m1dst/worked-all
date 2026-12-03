# Implementation Plan: Callsign Bingo and Per-Segment Rules

**Branch**: `011-bingo-and-segment-rules` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/011-bingo-and-segment-rules/spec.md`

## Summary

Two generic engine primitives, added as constitution III requires: optional schema fields, engine
0.6.0 and one ADR each.

- **Per-segment rules:** `period.segments[].rules` overrides what counts, how often, points,
  aggregation and bonuses for contacts in that segment. A new `segments` aggregate combines segment
  scores on a whole-contest board (R2).
- **Callsign Bingo:** a top-level `bingo` card definition. Each entrant's card is generated
  deterministically from a secret per-contest seed, their callsign and the rules, with a PRNG
  re-derived from War Machines into radio-kit (R3). A new `bingo` aggregate scores squares, lines
  and a full house (R4).
- **The seed** is created only at publication. Its SHA-256 fingerprint is public from then on, and
  the seed is revealed when uploads close. A verifier page and command check it (R5).
- **Around them:**
  - storage: migration 0007, holding seeds and cards stored once per entrant;
  - pages: cards and months on entrant pages, the verifier;
  - tools: 008's `contest cards`, `contest preview` and amendment guard; 010's playground cards;
  - two presets with hand-computed golden results.

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19 (site); Node 22.12+ (tooling)

**Primary Dependencies**:
- `@worked-all/rules-engine` (extended).
- radio-kit: a new `random` module (cyrb128 + xoshiro128**, from War Machines' game engine), plus
  `ham` and `http`.
- WebCrypto (`crypto.getRandomValues`, `crypto.subtle.digest`) in the Worker and browser.
- No new third-party dependencies.

**Storage**: D1 migration `0007_bingo.sql` (`contest_seeds`, `bingo_cards`).

**Testing**:
- Vitest:
  - engine units, golden presets, the property test, runtime parity (Node, workerd, jsdom);
  - Worker tests (D1): migration, seed, reveal scan, cards, endpoints, amendment, backup;
  - admin command tests;
  - web components.
- Playwright: card and verifier pages, axe, keyboard.
- Benches: workerd and Node.

**Target Platform**: Cloudflare Workers Free plan; evergreen browsers; the organiser's computer

**Project Type**: engine extension, Worker endpoints and migration, web views, CLI

**Performance Goals**: a 500-contact batch for both presets within the budget used for WAE 2027
(SC-005). Cards are computed once per entrant per contest.

**Constraints**:
- Constitution IV: deterministic and injected-seed-only.
- Constitution V: the seed is fixed at publish, and amendments can't change cards.
- Constitution VII: the seed stays secret until close.
- Constitution VIII: golden tests, and existing presets unchanged.
- Constitution IX: the card is an accessible table.

**Scale/Scope**: cards for up to a few hundred entrants per contest; up to 12–24 segments

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Cards are stored once per entrant; per contact a Set lookup; segment rule sets compiled once with the contest; reduce adds an O(size²) check; benches against the existing budget | Pass |
| II. Portable | No installation values. Seeds are per installation, in D1 and in backups | Pass |
| III. Contests Are Data | Two generic primitives with ADRs (0017, 0018), schema optional fields, engine 0.6.0; no contest-specific code; new presets are documents | Pass |
| IV. Deterministic | Cards are pure functions of the injected seed, callsign and rules, using 32-bit integer PRNG arithmetic (identical on every platform, tested). Scores equal a rebuild (property test extended) | Pass |
| V. Frozen / Reproducible | The seed is created at publish and never changed; amendments can't change cards; cards are stored and rebuilds use them; seeds are in backups | Pass |
| VI. Shared Foundations | The PRNG moves to radio-kit `random` (product-neutral); War Machines keeps its copy until its owner adopts the kit's (as with ops in 008/009) | Pass |
| VII. Privacy and security | The seed comes from a CSPRNG and is private until uploads close (every route scanned by test). The fingerprint is a SHA-256 commitment. Cards hold no new personal data and cascade on account deletion | Pass |
| VIII. Test-first | Engine behaviour by failing tests first; two presets with hand-computed goldens; existing goldens unchanged | Pass |
| IX. Accessible | The card is a table with row and column headers, state in text and symbol, a scrollable labelled region on phones; axe and keyboard e2e | Pass |
| Quality gates | Migration forward-only (009 check); rollback note in the PR (migration and scripts) | Pass |

**Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/011-bingo-and-segment-rules/
├── plan.md
├── research.md          # R1–R11
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── engine.md
│   └── http-ui-cli.md
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
radio-kit (local commits)
  src/random/{prng.ts,index.ts} (+ tests); package.json exports "./random"
packages/rules-engine/src/
  schema/{types,spec,json-schema}.ts      # segments[].rules, bingo, aggregates segments|bingo
  validate/semantic.ts                    # segment overrides, Bingo rules (data-model codes)
  compile/compile.ts                      # per-segment rule sets; CompiledBingo
  bingo/{card,lines}.ts                   # bingoCard, cardLines
  score/{map,reduce}.ts                   # segment rule sets; NOT_ON_CARD; segments and bingo aggregates
  explain/explain.ts; rules-text/render.ts
  version.ts                              # 0.6.0
contests/presets/{monthly-2028,bingo-2028}.json (+ __fixtures__)
migrations/0007_bingo.sql
apps/worker/src/
  contests/seed.ts                        # create at publish, fingerprint, reveal rule
  entries/card.ts                         # card for an entrant (stored once)
  entries/context.ts                      # adds card to EntrantContext
  public/{contest,entrant}.ts             # currentSegment, card, segments sections
  http/routes/cards.ts                    # GET /contests/:id/cards
  contests/amend.ts                       # refuse card-changing amendments
scripts/admin/{contest,cards,preview}.ts  # publish creates the seed; contest cards; preview seeds
apps/web/src/
  public/BingoCard.tsx, pages/Entrant.tsx, pages/Contest.tsx, pages/Cards.tsx (verifier, lazy)
  playground/{score.ts,Results.tsx}       # PREVIEW-SEED cards
docs/decisions/0017-per-segment-rules.md, 0018-callsign-bingo.md; docs (Help, guides, budget, traceability)
```

**Structure Decision**:
- The engine stays pure: callers inject the card into `EntrantContext`, as they do group and lists.
- The Worker owns the seed and the stored cards.
- Every other path (preview, playground, goldens) computes cards from a seed it names.

## Phasing

1. **Foundation:**
   - the kit's `random` (with War Machines' PRNG test vectors);
   - schema and types;
   - engine version 0.6.0;
   - existing goldens re-run unchanged.
2. **US1 per-segment rules (engine):** validation, compile, map, reduce `segments`, explain,
   rules text, the property test.
3. **US2 Bingo (engine):** validation, `bingoCard`/`cardLines`, map `NOT_ON_CARD`, reduce `bingo`,
   explain, rules text, cross-runtime card parity, the property test.
4. **US4 presets:** `monthly-2028`, `bingo-2028`, fixtures, hand-computed goldens.
5. **US3 Worker:** migration 0007, the seed at publish, cards on context, endpoints, the reveal
   scan, the amendment guard, backup round trip, standings.
6. **Web:** card view, months, current segment, verifier page.
7. **Tools:** `contest cards`, preview seeds, playground cards.
8. **US5 docs:** Help, organiser guide, ADRs, rules text checks.
9. **Polish:** benches (SC-005), e2e, budget and traceability, the full gate, kit committed
   locally.

## Dependencies and hand-offs

- **002:** engine, golden harness, presets.
- **003:** valid sets and lists.
- **005:** scoring pipeline and property test.
- **006:** public pages, `serve()`.
- **007:** awards and lifecycle (`uploads_close_at`).
- **008:** publish, amend, preview, backup.
- **010:** playground.
- **009:** migration check and rollback notes.
- **Owner:** radio-kit's `random` is a local commit, like 008/009's ops. War Machines can adopt it
  later.

## Complexity Tracking

| Deviation | Why | Simpler alternative rejected because |
|---|---|---|
| VI: unreleased kit use (carried from 008/009) | The PRNG belongs in the kit; no kit tag yet | As in 008 |
