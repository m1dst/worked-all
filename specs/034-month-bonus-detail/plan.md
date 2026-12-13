# Implementation Plan: Bonus detail in period tables

**Branch**: `034-month-bonus-detail` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/034-month-bonus-detail/spec.md`

## Summary

In a points contest, each period's table gets the following per entrant:

- contacts counted;
- a count for each bonus size (×2, ×3…);
- the best contact: the worked callsign, its points and its bonus.

Above the table, an introduction lists the period's bonuses.

The figures are worked out by the score writer when it reduces an entrant's credits, which it
already holds in memory. It keeps them in a new `scores.detail_json` column. The rules engine
gains two pure functions:

- `periodDetail`: credits → detail. A bonus's size comes from its label and the rules, so the 80,000
  stored credits need no new column.
- `periodBonuses`: the multipliers that can apply in a segment, described with the rules page's
  existing wording.

Finalising and correcting copy each row's detail into `result_rows.detail_json`, so a revision
keeps its detail after raw contacts are purged.

A new admin command, `results detail`, fills both columns from the stored credits for contests
scored before this feature. It is a dry run unless `--apply` is given. It writes only detail and
never touches a total, rank, award or certificate. Scrabble 2026 gets its detail this way, without
a new revision.

The public board and results-board views return the detail, without the bonus parts for a period
whose secret bonuses are unrevealed. The web tables add the columns; the period heading adds the
introduction.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: no new packages. The rules engine's `describePredicate` (rules text) and
compiled `when` tests are reused.

**Storage**: D1 migration `0020_period_detail.sql` adds two nullable TEXT columns:
`scores.detail_json` and `result_rows.detail_json`. NULL means "not worked out yet", and the
tables then show no detail for that row. It is additive and forward-only, with a rollback note.

**Testing**:

- Vitest for the rules engine: `periodDetail` (counts, ties, stacked labels, secret labels, no
  bonus) and `periodBonuses` (month-limited, whole-contest, segment-scoped secret, none).
- Vitest in the Workers pool:
  - the score writer stores detail;
  - finalise and correct copy it;
  - the views redact unrevealed secret periods;
  - the backfill command plans, applies and refuses to change totals;
  - the statement counts per view are unchanged.
- A real-data node test that recounts Scrabble 2026 from a local backup copy (SC-001, SC-002).
- Web tests for the columns and the introduction.
- Playwright: a period table at 320 px and desktop with axe, plus a secret-bonus sweep (SC-003).

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the
React SPA.

**Project Type**: a web application (Worker API and React SPA) in the existing monorepo, plus the
rules engine package and the admin CLI.

**Performance Goals**:

- A period table is the same one cached view: one extra column read and no extra statement (SC-005).
- The writer's added work is one pass over credits it already holds (Scrabble's largest entrant is
  about 6,000 credits a year, under 1 ms).
- The backfill is one request per entrant for one contest. Scrabble 2026 reads about 80,000 credit
  rows once and writes 240 `scores` rows and 240 `result_rows` rows.

**Constraints**:

- 10 ms CPU per request, and the D1 Free daily row limits.
- No worked callsign other than one best contact per entrant per period (FR-004).
- Nothing about an unrevealed secret bonus in any public response (023 FR-008).
- Contests without points per contact are unchanged (FR-010).
- WCAG 2.1 AA, and the CSP (no inline styles).

**Scale/Scope**: 20 entrants × 11 months on the live site today. The design holds for the
largest expected contest: about 200 entrants × 12 periods, which is 2,400 detail rows of a few
hundred bytes each.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | No new product. The views add no statement. The writer adds no statement, because detail goes into the same upsert. The one-off backfill for Scrabble 2026 reads about 80k rows and writes about 480, well inside a day's limits. | Pass |
| II. Portable deployments | Nothing club-specific. Any points contest gets the detail. | Pass |
| III. Contests are data | Generic: it works from the rules' `points.multipliers` and segments. No contest id is named in code. | Pass |
| IV. Deterministic scoring | Detail is derived from the winning credits by a pure engine function, with ties broken by `(qsoAt, fingerprint)`. Scores are unchanged. | Pass |
| V. Published results frozen | Standings, awards and certificates are untouched. Detail is a display annotation of a revision, derived from that revision's own credits. The backfill fills only NULL detail, never replaces it, and is audited. See Complexity Tracking. | Pass (justified) |
| VI. Shared foundations | The engine functions sit in the rules engine, next to the rules text they reuse. Nothing goes to radio-kit, because nothing is radio-generic. | Pass |
| VII. Security and privacy | One worked callsign per entrant per period, by the owner's decision (spec, decision 1). Secret periods are redacted on the server, never in the browser. | Pass |
| VIII. Test-first | Failing engine, view and redaction tests come first. A real-data recount checks Scrabble 2026. | Pass |
| IX. Accessible, on-brand | Headers in words, a table that scrolls at 320 px, colours as tokens, axe in e2e. | Pass |
| Engineering constraints | One additive migration with a rollback note, additive `/api/v1/` fields, an audited admin command, and ADR-0033. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Steps that need the owner at the time:

- applying migration 0020 to the live database (part of the deploy);
- running `results detail scrabble-2026 --apply --reason …` against the live site (a live write);
- merging, which deploys.

## Project Structure

### Documentation (this feature)

```text
specs/034-month-bonus-detail/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: columns, detail shape, redaction
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # board and results-board view fields
│   ├── cli.md           # results detail
│   └── ui.md            # columns, introduction, secret wording
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
migrations/0020_period_detail.sql

packages/rules-engine/src/score/period-detail.ts     # periodDetail, bonusFactor (pure)
packages/rules-engine/src/rules-text/period-bonuses.ts # periodBonuses: list + wording per segment
packages/rules-engine/src/index.ts                   # exports
packages/rules-engine/test/score/period-detail.test.ts
packages/rules-engine/test/rules-text/period-bonuses.test.ts

apps/worker/src/scoring/reduce-all.ts      # detail per segment board beside each score
apps/worker/src/scoring/finish.ts          # detail_json in the scores upsert
apps/worker/src/results/finalise.ts        # copy detail into result_rows (finalise, correct)
apps/worker/src/results/detail.ts          # backfill plan/apply (shared with the CLI)
apps/worker/src/public/period-detail.ts    # redaction and the board's bonus introduction
apps/worker/src/public/boards.ts           # boardView: detail + bonuses (live and final)
apps/worker/src/public/results.ts          # resultsBoardView: the same
apps/worker/src/public/cache.ts            # PUBLIC_VIEWS_FORMAT bump
apps/worker/test/public/period-detail.test.ts
apps/worker/test/results/detail.test.ts

scripts/results/detail.ts, scripts/results/commands.ts, scripts/admin/help.ts
scripts/admin/detail.real-data.node.test.ts         # Scrabble 2026 recount (skipped without data)

apps/web/src/public/PeriodDetail.tsx        # columns' cells and the introduction
apps/web/src/pages/Leaderboard.tsx, apps/web/src/pages/Results.tsx
apps/web/src/styles.css
apps/web/src/public/period-detail.test.tsx

tests/e2e/period-detail.spec.ts             # 320 px + axe; secret sweep before/after reveal
docs/decisions/0033-period-detail.md
docs/OPERATIONS.md (results detail), docs/results.md, docs/TRACEABILITY.md, docs/FREE_TIER_BUDGET.md
```

**Structure Decision**: the existing layout. The arithmetic is pure and lives in the rules engine,
so the browser playground could use it later. Storage and redaction live in the Worker, and
presentation in one web component shared by the Leaderboard and Results tables, so FR-006 holds by
construction.

**Migration numbering**: 0020 and ADR-0033 are the next free numbers. If 031 (newsletter) merges
first and takes them, renumber when rebasing.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| `detail_json` on `result_rows` (frozen with each revision) | Final tables must keep their detail after raw contacts are purged (constitution V), and must match the revision shown (FR-008) | Working it out from `credits` on each request breaks once credits are purged, costs ~6,000 rows read per entrant per uncached view, and wouldn't follow a correction's revision |
| Backfilling revision 1 of Scrabble 2026 | The owner wants the detail on the finished contest without republishing (FR-009) | A correction revision would publish a new results version and certificates for a display-only change; the backfill only fills NULL detail, derived from that revision's own credits, audited |
| Bonus size from the label, not a stored factor | Avoids rebuilding the 80,000-row `credits` table | A `times` column on `credits` needs a table rebuild (it is WITHOUT ROWID) and a re-score of every contest |
