# Implementation Plan: Rules Playground

**Branch**: `010-rules-playground` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-rules-playground/spec.md`

## Summary

The playground lets anyone try a rules document against logs, entirely in the browser:
- **The page:** `/playground`, its own chunk, at `/playground` on the club's site. It edits a
  draft as JSON with live validation located in the text (R3), and shows the engine's rules page.
- **Scoring:** logs are scored in a dedicated Web Worker by a pure core that reuses the engine and
  005's preview pipeline. It is tested equal to every preset's golden results (R2).
- **Comparison:** the draft against a baseline (R6).
- **Keeping drafts:** in the browser (R8) and in share links that carry the document (R7).
- **Endpoints:** two new public, cached ones give the site's current reference-data versions and
  published contests' documents (R4, R5).
- **Locally:** `npm run playground` serves the same page from the organiser's computer, with a
  local country file and their private drafts folder (R9).
- **Shared helpers:** 008's `lineDiff` and `moveContest` move into the engine package, and two
  pure helpers out of D1-bound Worker modules, so the Worker, 008 and 010 share one copy.

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19 (the site); Node 22.12+ (the local server)

**Primary Dependencies**:
- `@worked-all/rules-engine`: validate, compile, enrich, evaluate, reduce, rank, awards,
  explain, rules text.
- `@worked-all/refdata`: shipped lists, `assembleRefData`.
- radio-kit `adif`, `ham` and `dxcc` (and `compileCountryTable` locally), `http` on the Worker,
  `web` router.
- The browser's `CompressionStream` and `DecompressionStream`, and Web Workers.
- No new dependencies.

**Storage**: none on the server (no migrations). In the browser, `localStorage` for one draft.
Locally, `data/private/contests/*.json` (git-ignored).

**Testing**:
- Vitest:
  - the scoring core in `web` (jsdom), plus `rules-engine-workers`-style runtime parity;
  - the editor helpers, share links and comparison;
  - the endpoints in the `worker` project;
  - the local server in `admin-node`.
- Playwright: the page at desktop and phone widths, axe, keyboard, request interception.
- A Node bench.

**Target Platform**: evergreen browsers (desktop, tablet, phone); the club's Worker on the
Cloudflare Free plan; the organiser's computer (Windows, macOS, Linux) for the local server.

**Project Type**: web page plus two small read-only endpoints, and a local CLI server

**Performance Goals**:
- 20,000 contacts in 5 logs under 10 s on a mid-range phone and under 5 s on a laptop (SC-002).
- Validation and the rules page within 1 s of an edit (SC-003).
- Other pages grow by ≤ 1 KB gzipped (SC-006).

**Constraints**:
- No Worker CPU per contact.
- No request carries log data (FR-017).
- No site writes (FR-018).
- Documents are never executed (FR-019).
- WCAG 2.2 AA (FR-022).

**Scale/Scope**: a handful of logs (warn above 50 logs or 100,000 contacts); documents up to 256
KB.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Scoring runs in the visitor's browser. Two new GETs: 3 and 1 queries, cached. The country table is the existing immutable endpoint | Pass |
| II. Portable | No hostnames or ids in code. The local playground needs no account. Drafts are saved locally only under the git-ignored folder | Pass |
| III. Contests Are Data | The playground adds no scoring behaviour. It uses the engine's validator, compiler and renderer unchanged. Documents are parsed and validated, never executed | Pass |
| IV. Server-Authoritative | The playground is a preview: nothing it computes is sent or stored. Golden parity tests prove it uses the engine's results | Pass |
| V. Frozen / Reproducible | Read only. Published rules are fetched, never changed. Drafts can't be registered from the page | Pass |
| VI. Shared Foundations | `lineDiff` and `moveContest` move into the engine package, and the pure ranking and reduce helpers into dependency-free modules: one copy each. Nothing generic is duplicated from radio-kit | Pass |
| VII. Privacy and security | Logs stay in the browser (`postMessage` to its own worker only; tested by request interception). Lists need a sign-in as before; typed members are never sent. Share links live in the fragment. The local server binds to 127.0.0.1 and checks Host and Origin. Draft contests are not exposed | Pass |
| VIII. Test-first | Tests before code: the scoring core against the golden results, then the locator, share links, comparison, endpoints, local server, page and e2e | Pass |
| IX. Accessible | A native textarea and buttons, live status regions, symbols and words alongside colour, axe in both themes, keyboard e2e, phone layout | Pass |
| Quality gates | Lint, typecheck, tests, build budget, e2e and CI checks (009). Scripts changes carry a rollback note | Pass |

**Re-check after Phase 1:** still passing.

## Project Structure

### Documentation (this feature)

```text
specs/010-rules-playground/
├── plan.md
├── research.md          # R1–R12
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http.md
│   ├── ui.md
│   └── cli.md
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
packages/rules-engine/src/
  rules-text/diff.ts            # lineDiff (moved from scripts/admin/amend.ts)
  schema/move.ts                # moveContest (moved from scripts/admin/contest-new.ts)
apps/worker/src/
  public/rank.ts                # pure rankScores (from public/boards.ts)
  scoring/reduce-all.ts         # pure reduceAll (from scoring/finish.ts)
  http/routes/playground.ts     # GET /playground, GET /contests/:id/document
apps/web/src/
  pages/Playground.tsx          # lazy route; the three regions
  playground/
    score.ts                    # scorePlayground (pure) + explain
    playground.worker.ts        # Web Worker entry
    run.ts                      # worker client: progress, cancel, in-thread fallback (jsdom)
    locate.ts                   # JSON Pointer → offsets; JSON.parse error → line/column
    share.ts                    # share links (deflate-raw, base64url)
    storage.ts                  # the one stored draft
    compare.ts                  # comparison join + rules diff
    refdata.ts                  # /playground, the country table, lists, typed members
    sources.ts                  # presets, sample logs (import.meta.glob ?raw), contests, files
    Editor.tsx, Issues.tsx, Logs.tsx, Results.tsx, Compare.tsx
scripts/
  playground.ts                 # npm run playground (local server)
  playground/server.ts          # request handling (tested)
tests/e2e/playground.spec.ts
apps/web/bench/playground.bench-test.ts
docs/playground.md              # the organiser's guide; Help and README links
```

**Structure Decision**:
- The scoring core is pure and runs in the worker, in Node tests and in workerd (as 005's
  preview does).
- The page components only render state from small hooks over the modules above.
- The local server is a function over a request, so it's tested without a socket.

## Phasing

1. **Foundation:**
   - move `lineDiff` and `moveContest` into the engine package, and the pure `rankScores` and
     `reduceAll` into their own modules (008, 005 and 006 tests stay green);
   - the two endpoints.
2. **US2 core first** (the risk): `scorePlayground` against every preset's golden results, then
   the worker and its client.
3. **US1:** sources, the editor, the locator, issues, the rules page, the lazy route.
4. **US2 UI:** logs, members, results, explanations, date fitting.
5. **US3:** the comparison.
6. **US4:** storage, share links, download.
7. **US5:** the local server and `npm run playground`.
8. **US6:** signed-out behaviour and typed members (most of it falls out of US2).
9. **Polish:**
   - e2e (axe, keyboard, request interception);
   - the bench;
   - the bundle check;
   - docs (`docs/playground.md`, Help link, README, TRACEABILITY, FREE_TIER_BUDGET, an ADR);
   - quickstart timing (SC-004);
   - the full gate.

## Dependencies and hand-offs

- **002:** the engine, presets, fixtures, golden results and rules text.
- **003:** the country file, list versions and snapshots.
- **004:** frame, theme and sign-in.
- **005:** the preview pipeline (`couldCount`, `windowOf`, station resolution) and the worker
  pattern.
- **006:** `RulesView`, `serve()` caching and ranking.
- **008:** `contest check`/`draft` as the hand-over, `isPrivatePath`, `lineDiff`, `moveContest`.
- **009:** the cross-platform guard (one reviewed `process.platform` branch for opening the
  browser), the rollback-note rule, portability.

## Complexity Tracking

No deviations from the constitution.
