# ADR-0039: The rules engine stays out of the main chunk

**Status:** Accepted · **Date:** 2026-12-16 · **Spec:** 036 · **Research:** 036 R1–R7

## Context

Every visitor downloads the main chunk (`index-*.js`) before the first page appears. On
2026-12-16 it was 149.5 KB gzipped, at its 150 KB limit (since raised to 200 KB, ADR-0038). A
source-map build showed about 44 KB of it was the rules engine: rules text, checking, building,
scoring and explanations, in 35 files. The home, contest, leaderboard, results and My Contacts
pages use none of it. Their scores come from the server.

One import put the engine there. The callsign tiles (`frame/CallsignTiles.tsx`), drawn on the
leaderboard, entrant page and My Contacts, import the one-line `charValue` from the engine's root
entry, and that brought the whole barrel along. Marking the engine `"sideEffects": false` saved
only about 2 KB with the bundler (Vite 8, Rolldown). The pages that score in the browser were
already lazy.

The work also showed a gap that predates it: nothing handled a lazy chunk that failed to load. A
tab left open across a deploy asks for chunk files that are gone, and the page went blank.

## Decision

- **A narrow engine entry.** `@worked-all/rules-engine/letters` re-exports `charValue`,
  `letterValue` and `LetterValues` from the same module the scorer uses. First-page code imports
  letter values from it. Everything else keeps the root entry.
- **The build guards it.** A Vite plugin (`apps/web/tooling/main-chunk-guard.ts`) fails every
  production build whose entry chunk has code from any engine file other than
  `points/letter-values.ts` and `validate/issues.ts`. It names the files, for example:

  ```text
  The main chunk carries rules engine code: bingo/card.ts, bonuses/pool.ts, compile/compile.ts, …
  and 13 more.
  First pages must not load the engine. Import letter values from '@worked-all/rules-engine/letters',
  or load the page that needs the engine lazily. (spec 036, ADR-0039)
  ```

- **The report names the main chunk.** `scripts/check-bundle.ts` prints
  `Main chunk: index-…js, N KB`, because the largest chunk is now a lazy one (the code editor's).
  The limit stays where ADR-0038 put it, on the largest chunk.
- **A missing chunk doesn't blank the page.**
  - On `vite:preloadError`, the page reloads once. A `sessionStorage` time stops a loop within
    60 s.
  - Each lazy page sits in a `LazyRoute`: its loading state plus a `LazyBoundary`. That shows
    "This page didn't load" with a **Reload** button, and passes any other error on.

## Measured

| | Before | After |
| --- | --- | --- |
| Main chunk | 149.5 KB | 109.6 KB |
| Engine files in the main chunk | 35 (about 44 KB) | 2 (about 1 KB) |
| Largest chunk | the main chunk, 149.5 KB | `score-*` (code editor, lazy), 130.1 KB |
| Engine chunk for Cards, Secrets and similar pages | in the main chunk | `src-*`, 40.4 KB, lazy |

The measurement is from `036-engine-out-of-main-bundle` on `main` before 035. It is to be
re-measured after rebasing on 035 and ADR-0038.

## Consequences

- A visitor with an empty cache downloads about 40 KB less script before any page.
- Pages that use the engine load it beside their own chunk, preloaded in parallel. Their total
  hardly changes.
- Adding a name to `./letters` must keep the guard passing. Anything that needs more of the engine
  on a first page must load lazily, or change this ADR.
- The owner may now set a limit on the main chunk itself, or lower ADR-0038's 200 KB. This ADR
  doesn't.

## Alternatives considered

- **`"sideEffects": false` on the engine**: saved about 2 KB.
- **Copying `charValue` into the web app**: two sources for letter values could drift from the
  scorer's.
- **Lazy-loading the tiles**: an extra round trip on the most visited page, for about 1 KB.
- **An ESLint import rule instead of the guard**: catches a direct import, not one through another
  module.
- **Source-map analysis in `check-bundle.ts`**: needs source maps in every build. The plugin reads
  the bundler's own module list.
