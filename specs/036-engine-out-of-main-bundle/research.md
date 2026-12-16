# Research: Rules engine out of the main bundle (036)

All measurements were taken on 2026-12-16 from production builds of `036-engine-out-of-main-bundle`
(cut from `main` at f2eb0cb, radio-kit v0.9.0), with `vite build --sourcemap` written to a scratch
folder. Sizes are gzipped. "Main chunk" means the entry chunk `index-*.js` that `index.html` loads.

## R1. What puts the engine in the main chunk

**Finding**: 35 engine source files are in the main chunk, covering version, schema, validate,
registry, secrets, bonuses, compile, bingo, enrich, score, rules-text, explain, fun and wrapped
figures. Of the 56 web source files in the main chunk, only one imports engine code:
`apps/web/src/frame/CallsignTiles.tsx` imports `charValue` from the root entry
`@worked-all/rules-engine`. The leaderboard, entrant page, certificate and My Contacts use the tiles.

**Experiment**: importing `charValue` straight from `packages/rules-engine/src/points/letter-values.ts`
took the main chunk from 150.0 KB to **109.0 KB**. Only two engine files were left in it:
`points/letter-values.ts` and its helper `validate/issues.ts`, about 1.1 KB together. Nothing else
in the main chunk uses the engine.

**Decision**: give the engine a second, narrow entry, `@worked-all/rules-engine/letters`, that
exports `charValue`, `letterValue` and the `LetterValues` type. `CallsignTiles` imports from it.
The root entry stays as it is for every other importer (Worker, scripts, lazy pages).

**Rationale**: it is one import away from the target. The letter values keep one source (FR-005),
since the new entry re-exports the same module the scorer uses. A named entry is a public,
type-checked path, which a relative path into another package's `src/` is not.

**Alternatives considered**:
- *`"sideEffects": false` on the engine package*: measured 150.0 → 147.8 KB only. The cause wasn't
  established (the bundler still kept most of the barrel's modules). It isn't needed once the tiles stop
  importing the barrel, so it isn't pursued.
- *Copy `charValue` into the web app*: two sources for letter values could drift. That is the
  edge case the spec names.
- *Lazy-load the tiles*: the tiles are on the leaderboard's first paint, so this would add a round
  trip to the most visited page for 1 KB.

## R2. Where the engine goes instead, and the "largest chunk" check

**Finding**: after the change, Rolldown's default chunking puts the engine in two lazy chunks:

| Chunk | Size | Loaded by |
| --- | --- | --- |
| `index-*` (main) | 109.0 KB | every page |
| `score-*` | 129.8 KB | Playground and OrganiserContest: the code editor plus the engine parts they use |
| `src-*` | 40.4 KB | Cards, Secrets and the other engine pages without the editor |
| `playground.worker-*` | 39.5 KB | the playground's worker |
| `preview.worker-*` | 27.9 KB | the upload preview's worker |

The main chunk lists `score-*` only in Vite's preload map for lazy pages. It doesn't import it at
load. Cards statically imports only `index-*` and `src-*`.

`scripts/check-bundle.ts` checks the **largest** chunk against 200 KB (ADR-0038). After the change,
the largest chunk is `score-*` (129.8 KB), not the main chunk. So the check no longer says
anything about the first page.

**Decision**: `check-bundle.ts` finds the main chunk from `dist/index.html` and reports it by name,
alongside the largest chunk. The 200 KB limit on the largest chunk stays (ADR-0038). Whether to add
a separate, lower limit for the main chunk is the owner's decision once the measured result is in
(spec FR-010, US3 scenario 2). The plan records the numbers for that decision and doesn't set one.

**Alternatives considered**: `manualChunks` to keep the editor apart from the engine. Not needed:
Rolldown already gives Cards a chunk without the editor, and pages that load `score-*` use both.

## R3. Guarding against regressions (FR-007, SC-004)

**Decision**: a small Vite plugin, `mainChunkGuard`, in `apps/web/tooling/main-chunk-guard.ts`,
registered in `apps/web/vite.config.ts`.
- In `generateBundle`, for the entry chunk, it lists the modules that have rendered code
  (`renderedLength > 0`) under `packages/rules-engine/src/`.
- Anything other than the allowed set (`points/letter-values.ts`, `validate/issues.ts`, and
  type-only `schema/types.ts`) fails the build. The message names each file and says to import
  from `@worked-all/rules-engine/letters` or lazy-load the page.
- The pure check (module list in, offending files out) is a separate exported function, so a unit
  test can cover it without a build.

**Rationale**: every build runs it: `npm run build`, CI validate, and the e2e server's
production build. It needs no source maps and works from the bundler's own module list, so it can't be
fooled by minified names. The failure says exactly which file got in (US3 scenario 1).

**Alternatives considered**:
- *Source-map analysis in `check-bundle.ts`*: needs source maps in every build and is slower.
- *An ESLint import rule*: catches a direct import but not a transitive one (a first-page
  component importing a web helper that imports the engine).
- *Size-only*: a size limit catches growth, not which code caused it.

## R4. Proving the first pages don't fetch the engine (US1, SC-002)

**Decision**: a Playwright spec, `tests/e2e/first-page-weight.spec.ts`, which records script
requests while it opens:
- home, a contest, its leaderboard, an entrant page and My Contacts: only the main chunk;
- the contest's Results tab: only the main chunk plus the Results chunk.

Any other `.js` request fails the test with its file name. It runs on the e2e server's production
build. With the guard (R3) this covers both halves: the main chunk carries no engine, and first
pages load nothing else.

## R5. A chunk that fails to load (spec edge cases, FR-006)

**Finding**: the web app has no handler for a failed dynamic import. There is no
`vite:preloadError` listener and no error boundary around the lazy routes. After a deploy, a tab
still on the old version that opens a lazy page asks for an old chunk file that no longer exists.
React's `lazy` then throws, and nothing catches it, so the screen goes blank. This already affects
every lazy page today. This spec makes more of the site lazy, so it fixes it.

**Decision**:
- A `vite:preloadError` listener in `main.tsx` reloads the page once. A `sessionStorage` flag
  holding the time stops a reload loop.
- A `LazyBoundary` error boundary in `apps/web/src/frame/` wraps the route `Suspense`. If the
  reload has already been tried, it shows the site's usual error summary: "This page didn't load.
  It may have been updated." It has a **Reload** button. The boundary is keyboard operable and
  announced (Principle IX).
- Unit tests cover the boundary and the once-only reload. The e2e spec routes a lazy chunk to a
  404 and checks the message and the button.

## R6. Scoring parity and the Worker (FR-004, FR-008)

**Finding**: the change touches only the web app's imports, the engine's `package.json` exports
and one new entry file. No engine code changes, so the historical golden tests (Principle VIII),
the Worker suite and the parity tests are the regression check, unchanged.

**Decision**: no engine version bump. Behaviour is unchanged, so neither `ENGINE_VERSION` nor the
rules hash moves.

## R7. radio-kit

**Finding**: radio-kit is about 13 KB of the old main chunk and 7.9 KB of the new one (web helpers,
flags, a little `ham`). v0.11.1 already removed the one piece of work it did at import. Nothing in
036 needs a kit change (FR-009).

## Measured outcome to record (FR-010)

| | Before (T003) | After (T007–T015) |
| --- | --- | --- |
| Main chunk | 149.5 KB | 109.6 KB (109.1 before the LazyBoundary, which adds 0.5) |
| Engine in the main chunk | 35 files, about 44 KB | 2 files, about 1 KB |
| Largest chunk | main, 149.5 KB | `score-*` (code editor, lazy), 130.1 KB, the same size as before |
| Engine chunk for Cards, Secrets and similar | in the main chunk | `src-*`, 40.4 KB, lazy |
| A leaderboard with an empty cache | 149.5 KB of script | 109.6 KB of script (about 40 KB less) |

Correction to R2: the engine does not move into `score-*`. That chunk is the code editor and is
unchanged. The engine goes into the new lazy `src-*` chunk. The 150.0 KB and 109.0 KB figures in R1
came from a source-map build; the table above is the plain `npm run build`.

These are re-measured after rebasing on `main` with 035 (radio-kit v0.11.1) and ADR-0038 (T021), and
the result is written into ADR-0039.
