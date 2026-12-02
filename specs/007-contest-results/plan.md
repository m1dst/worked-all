# Implementation Plan: Contest Lifecycle and Results

**Branch**: `007-contest-results` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-contest-results/spec.md`

## Summary

The end of a contest's year, built on 002–006:
- **Lifecycle:** a cheap step on every scheduled tick moves contests through published → open →
  closed → judging on their dates, audited and on the changelog. From judging, entry changes and
  amendments are refused (research R1, R2).
- **Segment deadlines:** the engine refuses contacts that arrived (005's `contacts.created_at`)
  after their segment's uploads closed. That's one engine change, made test-first (R3).
- **Adjustments:** disallowing a contact reuses 005's exclusions and re-scoring, so the next contact
  takes its place and a rebuild agrees (R4). Points and disqualifications are applied at read time
  by one pure function, on top of the engine's scores (constitution V; R5).
- **Awards:** the engine's allocation gains a decision log for the organiser's preview (R6).
- **Final record:** the organiser's command ranks, allocates and writes the results locally, then
  publishes them in one last batch (R7). A final contest reads only its record (R8). A correction
  publishes a new revision and keeps the old ones (R9).
- **Public:** a Results tab, the Hall of Fame's winners, printable A4 certificates with random
  verification references, and a verification page (R10–R12).
- **Organiser:** a new `npm run results` command (R13).

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19

**Primary Dependencies**:
- `@worked-all/rules-engine`: `rankBoard`; `allocateAwards`, which gains a decision log; and
  `mapQso`, which gains `receivedAt`.
- `@sdarc/radio-kit`: `http`, `web`, `ham` (callsign validation for R14) and `ops` (CLI and D1
  access).
- No new runtime dependencies. Certificates are HTML and CSS print.

**Storage**: D1 migration 0005:
- **New tables:** `adjustments`, `result_revisions`, `result_rows`, `award_results` and
  `certificates`.
- **New column:** `contact_exclusions.adjustment_id`. Segment deadlines use the existing
  `contacts.created_at`.

**Testing**:
- Vitest engine tests: segment deadlines and the award decision log, written failing first; the
  goldens are unchanged.
- Workers integration: transitions, freezes, adjustments with a rebuild property test,
  finalisation, the frozen record, corrections, certificates and the privacy scan.
- jsdom page tests; Playwright e2e and axe, including the A4 print check; workerd benches.

**Target Platform**: Cloudflare Workers (fetch, scheduled); evergreen browsers; Node (CLI)

**Project Type**: web application (Worker API, SPA) plus a CLI

**Performance Goals**:
- Results, certificate and verification requests ≤ 10 ms CPU and ≤ 45 queries; ≤ 3 rows read on a
  cache hit.
- The lifecycle step adds ≤ 1 query a tick when nothing is due.
- Finalisation writes about 3,800 rows for 200 entrants × 17 boards (≤ 10% of the daily allowance).

**Constraints**:
- Free plan; constitution I: heavy work (finalising, correcting) runs in local Node.
- Constitution V: adjustments layered on computed scores; published revisions never rewritten.
- Constitution VII: no contact-level data or private notes in public.
- CSP: no other origins, so no web fonts for certificates.

**Scale/Scope**: ≤ 200 entrants, ≤ 17 boards, ≤ 50 awards, ≤ 100 adjustments and ≤ 10 revisions
per contest

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Transitions are a guarded update per due contest. Finalising and correcting run in local Node and publish with one batch. Public results are cached as in 006; a hit reads ≤ 3 rows. Finalisation ≈ 3,800 rows. Benches gate the endpoints | Pass |
| II. Portable | No new services or secrets; the club name comes from settings; certificates use the system font stack | Pass |
| III. Contests Are Data | Dates, segments, boards and awards come from the rules document; no contest-specific code | Pass |
| IV. Deterministic, server-authoritative | Ranks and awards come from the engine, run by the Worker or the organiser's own command against the club's database (never an entrant's device). Segment deadlines are judged in the engine from stored arrival times, so incremental scoring equals a rebuild. Adjustments are a pure function on stored scores; a property test compares them with a rebuild | Pass |
| V. Frozen / Reproducible | Adjustments are explicit, audited, reasoned records layered on computed results (R4, R5). The final record stores versions and is never rewritten; corrections add revisions, as constitution 1.1.1 states. Final standings survive account deletion and contact retention | Pass |
| VI. Shared Foundations | Uses radio-kit `ops`, `http`, `web` and `ham`; nothing duplicated | Pass |
| VII. Privacy and security | Public reasons are checked for other callsigns (R14). Private notes never leave the CLI. Participation certificates are visible only to their entrant. References are random 60-bit values. A privacy scan covers every new endpoint | Pass |
| VIII. Test-first, history | Engine changes (segment deadline, award decisions) start as failing tests; the twelve historical presets' goldens must still pass | Pass |
| IX. Accessible | 004's frame; axe and keyboard e2e for the Results, certificate and verification pages; the certificate reads in black and white | Pass |

No violations. **Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/007-contest-results/
├── plan.md
├── research.md          # R1–R15
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── pages.md
│   └── cli.md
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
migrations/0005_results.sql
packages/rules-engine/src/score/map.ts          # receivedAt and segment-uploads-closed (R3)
packages/rules-engine/src/score/awards.ts       # decision log (R6)
apps/worker/src/lifecycle/{transitions,freeze}.ts            # R1, R2
apps/worker/src/results/{adjust,apply,finalise,revisions,certificates,awards-preview}.ts
apps/worker/src/public/{results,certificates}.ts             # read models (R8, R11, R12)
apps/worker/src/public/{boards,entrant,contest,hall-of-fame}.ts   # final contests read the record; adjust()
apps/worker/src/scoring/{store,jobs,contacts,rebuild,map-batch}.ts   # receivedAt, exclusions, final guard
apps/worker/src/entries/service.ts, refdata/jobs.ts               # freezes; the lifecycle step
apps/worker/src/http/routes/{results,certificates}.ts
apps/web/src/pages/{Results,Certificate,Verify}.tsx; Contest.tsx, Account.tsx, Entrant.tsx, Home.tsx, HallOfFame.tsx
apps/web/src/print.css (or a print section of styles.css)
scripts/results.ts, scripts/results/commands.ts (+ tests)
tests/e2e/results.spec.ts; a11y.spec.ts and keyboard.spec.ts extended
apps/worker/bench/results.bench-test.ts (or public.bench-test.ts extended)
docs/results.md (organisers)
```

**Structure Decision**: The organiser's operations live in `apps/worker/src/results`:
- adjustments, applying them, finalising, revisions and certificate references;
- they're plain functions over D1, so the CLI and the Worker share them, as `scoring` and `archive`
  already do;
- finalising and correcting are called only from the CLI.

Public read models stay in `apps/worker/src/public`. `adjust()` is pure and shared by every read
path.

## Phasing

1. **Foundation:**
   - migration 0005;
   - the engine changes (segment deadline, award decisions), written failing first;
   - `created_at` passed as `receivedAt` on every scoring path;
   - the pure `adjust()`, and the final guard in jobs.
2. **US1 (lifecycle):** the transition step in the scheduled tick; freezes and messages; `results
   status` and `advance`.
3. **US2 (adjustments):** the adjustments store; disallow via exclusions and re-scoring; points and
   disqualify via `adjust()` in every read model; explanations; undo; the rebuild property test.
4. **US3 (awards and the final record):** the award preview; finalise (chunked writes, then the
   publish batch); the frozen read source; corrections and revisions.
5. **US4 (results pages):** the results endpoints and the Results tab; the Hall of Fame, home and
   entrant page for final contests.
6. **US5 (certificates):** references, the certificate and verification endpoints and pages, the
   print stylesheet and "Your certificates".
7. **US6 (CLI):** completes the command, with JSON output, warnings and confirmations (built up
   alongside US1–US3).
8. **Polish:**
   - the privacy scan;
   - benches and finalisation rows in `docs/FREE_TIER_BUDGET.md`;
   - a11y, keyboard and A4 print e2e;
   - `docs/results.md`, README and TRACEABILITY;
   - the quickstart and the full gate.

## Dependencies and hand-offs

- **002:** the engine gains `receivedAt` handling and the award decision log (new engine version).
- **003:** contest store, changelog and audit; the scheduled tick gains the lifecycle step;
  amendments are refused from judging.
- **004:** entries are frozen from judging; the account page lists certificates. Deletion leaves
  final results unchanged (already so).
- **005:** exclusions (`adjustment_id`), re-scoring jobs (cause `organiser`, final guard),
  explanations and the rebuild (all pass `created_at` as `receivedAt`).
- **006:** read models call `adjust()` and read the record once a contest is final; the cache
  version is bumped by adjustments, finalising and corrections; the Results tab and Hall of Fame
  winners.
- **008:** extends the organiser tooling; this feature's `results` command is its start.

## Complexity Tracking

No constitution violations to justify.
