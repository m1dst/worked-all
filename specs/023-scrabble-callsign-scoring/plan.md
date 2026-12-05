# Implementation Plan: Scrabble callsign scoring and secret bonuses

**Branch**: `023-scrabble-callsign-scoring` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/023-scrabble-callsign-scoring/spec.md`

## Summary

Three generic engine primitives, added as Constitution III requires: optional schema fields,
engine 0.9.0, and one ADR each.

- **Letter-value points** (R2): `points.value: { fn: "letterValues", of, values, digits, partial }`
  scores the characters of `call` or `baseCall` from a table in the contest file. It sits beside
  `distanceKm` in `pointsOf`, the rules text and explanations. The 2026 game is expressed with
  existing primitives:
  - month segments with their own points;
  - `best` with `take: 1` for the monthly score;
  - a `segments`/`sum` year board;
  - a minute-level `countOncePer`, so the engine's earliest-wins rule can't hide a bonus (R3).
- **Secret bonuses** (R4–R7):
  - **In the public file**: the contest file declares `secretBonuses` (the multipliers, stacking
    and one fingerprint per scope). The fingerprints are inside `rules_json`, so `rules_hash`
    freezes them, and amendments are audited by the existing path.
  - **In private**: the rules and salts live in a private `secret-bonuses@1` file under
    `data/private/contests/`. They are checked when the contest is registered and stored in a new
    table, `contest_secrets` (migration 0011).
  - **Scoring**: the Worker merges them in at compile time (`withSecrets`). Credits carry a neutral
    label and a `secretRef`, so stored rows never hold rule text.
  - **Reveal**: each scope is revealed when its uploads close (with Q2, all at the contest's close).
    The 011 cache-version trick is reused, along with a verifier page and command.
  - **Scores** show bonuses live (Q1).
- **Bonus rule pool and seeded draw** (R8): a versioned pool of ~20 templates in 12 kinds, plus a
  pure `drawBonuses` on radio-kit's PRNG. It skips rules that can't occur, avoids repeats and
  spreads kinds. The new field `dayFromMonthEnd` gives "last day of the month" (R9). Admin commands:
  `contest bonuses pool|draw|redraw|seal|show` and `contest secrets`.
- **Around them**:
  - `scrabble-2026`, the real game with its bonuses public, proved minute by minute against a port
    of the C# calculator (R10);
  - `scrabble-template` for future years;
  - documentation: the rules reference, JSON Schemas, vocabulary and `rules-for-agents.md`;
  - the playground's optional secrets paste, the upload-preview note, and optional callsign tiles
    on boards (R11).

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19 (site); Node 22.12+ (tooling)

**Primary Dependencies**:
- `@worked-all/rules-engine`, extended.
- radio-kit `random` (seeded PRNG, used by Bingo), `ham` (`sha256Hex`, `normalizeCallsign`) and
  `http`.
- WebCrypto (`crypto.getRandomValues`, `crypto.subtle.digest`) in Node, the Worker and the browser.
- No new third-party dependencies, and no radio-kit change.

**Storage**: D1 migration `0011_secret_bonuses.sql` (`contest_secrets`, data-model §4). Secrets
files are private installation data in `data/private/contests/` (gitignored).

**Testing**:
- **Engine units**: Vitest, written test-first:
  - letter values, `withSecrets`, `checkSecrets`, fingerprints, `dayFromMonthEnd`;
  - every pool template's `occurs`/`coverage`;
  - draw determinism and constraints, rules text and explanations.
- **Oracle tests**: the minute sweep and callsign corpus against the C# port (R10).
- **Preset goldens**: `scrabble-2026`.
- **Workers runtime and D1 integration**: register, publish and amend with secrets; scoring with
  secrets; the reveal and cache versions; the privacy sweep; backups.
- **Admin command tests**.
- **Playwright e2e**: the rules page, verifier, playground and tiles, plus the a11y checklist (019).

**Target Platform**: one Cloudflare Worker and D1 (Free plan); evergreen browsers; Node for the
admin tooling.

**Project Type**: a web application (monorepo): engine package, Worker, React site and Node admin
scripts.

**Performance Goals**:
- **Letter values**: O(length of the call) per credit, at most 20 characters. No measurable change
  in the 005 upload bench.
- **Uploads**: one extra statement in the snapshot batch, no new round trip.
- **Draw**: enumeration of at most 44,640 minutes × ~20 templates per scope, under 2 s for a year
  in Node.

**Constraints**:
- Free-plan budgets (`docs/FREE_TIER_BUDGET.md`): 10 ms CPU and 50 D1 queries per invocation. The
  reveal is computed per request (no cron is needed).
- Secrets are never in a public response, log, public backup or tracked file before the reveal.
- The engine stays deterministic (Constitution IV). Salts come from the tooling, outside the
  engine.

**Scale/Scope**:
- One club, 11–12 scopes per contest, 1–10 rules per scope.
- The pool has ~20 templates (version 1).
- Two presets.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Free-tier first | No new Cloudflare product. Secrets are read in the existing batched queries (+1 statement). The reveal is computed per request from timestamps, not by a scheduled job. The draw runs in Node. | ✅ |
| II. Portable, club-owned | Secrets and drawn contests are installation data in the gitignored `data/private/contests/`. The commands refuse non-ignored paths (`files.isPrivate`). The repository holds no club secrets. The `scrabble-2026` preset holds only public, finished rules. | ✅ |
| III. Contests are data | Three generic primitives: `letterValues`, `secretBonuses`/`withSecrets`, and the pool and draw. Each has an ADR (0023–0025), tests and the engine bump to 0.9.0. There is no Scrabble-specific branch. Pool templates expand into conditions from the closed vocabulary. Contest and secrets files contain no code. The rules page is generated, including the secret-bonus paragraph and the revealed rules. | ✅ |
| IV. Server-authoritative, deterministic | The server scores with the secrets. The browser preview and playground state they are previews without secrets. `withSecrets`, compile and draw are pure. The draw's only randomness is the injected seed. Salts are made by the tooling outside the engine, as Bingo seeds are made by the Worker. "Incremental equals rebuild" is tested with secrets. | ✅ |
| V. Frozen rules, reproducible | Fingerprints sit in `rules_json`, so `rules_hash` covers them. Secret changes go through the audited `contest amend`, which records the old and new fingerprints in the public changelog. Revealed scopes are immutable. The verifier lets anyone check them. | ✅ |
| VI. Shared foundations | radio-kit's PRNG and `sha256Hex` are reused unchanged. No copy is made. | ✅ |
| VII. Security and privacy | Salts are 128-bit from a secure source. Secrets are excluded from public routes, logs and public backups, and a privacy sweep test (SC-004) proves it. Inputs are size-bounded (data-model §4 CHECKs). SQL is parameterised. Commands print rules only with `--show`. | ✅ |
| VIII. Test-first, proven against history | `scrabble-2026` becomes the historical scheme, with a golden fixture and an independent oracle (C# port, 480,960 minutes). Tests are written before the code. Every existing preset's golden results are unchanged. | ✅ |
| IX. Accessible, on-brand | Tiles are `aria-hidden`, with a plain-text callsign; tokens only; phone-width wrapping. The verifier's ✓/✗ come with words. The a11y checklist (019) covers the new pages. | ✅ |

**Engineering constraints**:
- **Migration**: 0011 is forward-only, with the rollback note (restore the backup), checked by
  `check:rollback-note`.
- **API**: `/api/v1/` additions only, with stable error codes.
- **ADRs**: 0023 (letter values), 0024 (secret bonuses), 0025 (pool and draw).
- **Traceability**: `docs/TRACEABILITY.md` gains FR-001–FR-022 → tests.

**Re-check after Phase 1 design**: there are no violations. The one judgement call is research R4:
the organiser tooling, not the Worker at publish, generates the salt. It is recorded in ADR-0024
and spec FR-007, and it doesn't weaken Principle IV or V. The fingerprint is frozen at publish
either way, and the organiser already knows the rules (spec Assumptions).

## Project Structure

### Documentation (this feature)

```text
specs/023-scrabble-callsign-scoring/
├── plan.md              # This file
├── research.md          # Phase 0: R1–R12
├── data-model.md        # Phase 1: contest file additions, secrets file, engine types, D1, states
├── quickstart.md        # Phase 1: validation runs
├── contracts/
│   ├── engine.md        # letterValue, secrets API, rules text, pool and draw
│   └── http-ui-cli.md   # routes, pages, admin commands
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/rules-engine/
├── src/points/letter-values.ts         # new: letterValue(), table checks
├── src/secrets/                        # new: types, validateSecretsFile, checkSecrets, secretFingerprint, withSecrets, revealAt
├── src/bonuses/pool.ts                 # new: BONUS_POOL, BONUS_POOL_VERSION, templates
├── src/bonuses/draw.ts                 # new: drawBonuses, coverage (minute enumeration)
├── src/compile/compile.ts              # pointsOf: letterValues; secretRef; MULTIPLIER_FIELD_OUTSIDE_SLOT warning
├── src/registry/fields.ts              # dayFromMonthEnd
├── src/rules-text/render.ts            # letter table + example; secret-bonus paragraph; revealed rules
├── src/explain/explain.ts              # per-character breakdown; secret labels by reveal state
├── src/schema/{spec,spec-docs,json-schema}.ts  # letterValues, secretBonuses, callsignTiles, secret-bonuses@1
├── src/score/map.ts, src/types.ts      # Credit.secretRef
├── src/version.ts                      # 0.9.0
└── test/{unit,runtime}/…               # letter-values, secrets, pool, draw, oracle-2026 (C# port), presets
migrations/0011_secret_bonuses.sql      # new (repository root, beside 0001–0010; 0010 is 024's organisers)
apps/worker/
├── src/contests/secrets.ts             # new: store/load/check rows, revealed scopes, REVEALED_SECRETS_SQL
├── src/contests/{store,amend}.ts       # draft/amend with secrets; publish guard
├── src/scoring/{contest-cache,snapshot}.ts  # load secrets, compile withSecrets, cache key
├── src/public/{contest,secrets,snapshot,boards}.ts  # rules payload, verifier JSON, explanations, tiles
├── src/http/routes/public.ts           # GET /contests/:id/secrets; cache versions
└── test/…                              # integration: secrets lifecycle, privacy sweep, backups
apps/web/src/
├── public/rules-view.tsx               # secret paragraph, revealed rules
├── pages/Secrets.tsx                   # new, lazy: the verifier (like Bingo's pages/Cards.tsx)
├── frame/CallsignTiles.tsx             # new: tiles, used by pages/Leaderboard.tsx and frame/League.tsx
├── pages/Upload.tsx, upload/           # preview note
└── pages/Playground.tsx, playground/   # secrets paste box, scoring with pasted secrets
scripts/admin/
├── bonuses.ts                          # new: pool|draw|redraw|seal|show
├── secrets.ts                          # new: contest secrets [--verify] [--show]
├── contest.ts, commands.ts, help.ts, amend.ts, preview.ts, status.ts, backup.ts
└── no-private-files.node.test.ts       # extended for secrets files
contests/
├── presets/scrabble-2026.json, scrabble-template.json
├── presets/__fixtures__/scrabble-2026/  # synthetic logs, expected.json, rules.expected.md
└── schema/secret-bonuses@1.schema.json  # generated (gen:schema)
docs/
├── decisions/0023-letter-value-points.md, 0024-secret-bonuses.md, 0025-bonus-pool-and-draw.md
├── rules-reference.md, rules-for-agents.md (recipe row), TRACEABILITY.md
└── (apps/web/public/schema/, llms.txt regenerated by gen:schema)
```

**Structure Decision**: The existing monorepo layout is kept. Engine primitives go in
`packages/rules-engine`, persistence and routes in `apps/worker`, pages in `apps/web`, and
organiser commands in `scripts/admin`, as features 011 and 016 did. No new package.

## Phasing (for /speckit-tasks)

1. **Foundation** (blocks all):
   - ADRs 0023–0025;
   - engine 0.9.0 types and schema additions;
   - `dayFromMonthEnd`;
   - migration 0011.
2. **US1, letter values (P1, MVP)**:
   - engine `letterValues`, with its rules text and explanation;
   - the R3 checks of the existing `best` and tie-break behaviour.
3. **US4a, scrabble-2026 (P2, but the proof for US1)**: the C# oracle, the minute sweep, the
   corpus and the golden fixture.
4. **US2, secret bonuses (P1)**:
   - engine: secrets, then the Worker's storage, scoring, reveal and verifier;
   - privacy sweep;
   - admin `contest secrets` and the draft/amend/publish flags;
   - playground and upload note.
5. **US3, the pool and draw (P2)**: templates, the draw, the admin `bonuses` commands, and the
   template preset (US4b).
6. **US5, tiles (P3)**.
7. **Polish**:
   - docs (rules reference, agents recipe, traceability);
   - `gen:schema` outputs;
   - the full test, typecheck, lint and build gate;
   - the a11y checklist.

## Complexity Tracking

No constitution violations. The table is intentionally empty.
