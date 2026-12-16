# Contract: main-chunk guard and bundle report

## `apps/web/tooling/main-chunk-guard.ts`

```ts
/** Engine files whose code may be in the main chunk. */
export const MAIN_CHUNK_ENGINE_ALLOWED: readonly string[]; // 'points/letter-values.ts', 'validate/issues.ts'

/**
 * Engine source files (relative to packages/rules-engine/src/, forward slashes) that have rendered
 * code in a chunk and are not allowed. Module ids may be absolute, Windows or POSIX; a module with
 * renderedLength 0 doesn't count.
 */
export function engineModulesIn(modules: Record<string, { renderedLength: number }>): string[];

/** Vite plugin: fails the build if the entry chunk carries disallowed engine code. */
export function mainChunkGuard(): import('vite').Plugin;
```

**Behaviour**
- `generateBundle`: for each output chunk with `isEntry`, it calls `engineModulesIn(chunk.modules)`.
- If the list isn't empty, it calls `this.error()` with this message:

  ```text
  The main chunk carries rules engine code: compile/compile.ts, score/reduce.ts, …
  First pages must not load the engine. Import letter values from '@worked-all/rules-engine/letters',
  or load the page that needs the engine lazily. (spec 036, ADR-0039)
  ```

- The list is sorted, and at most 20 files are named, followed by "and N more".
- It applies to production builds (`apply: 'build'`), not to the dev server. Every `vite build`
  runs it: `npm run build`, CI validate and the e2e server.

## `scripts/check-bundle.ts` output

```text
<chunk>: <n> KB gzipped              (every chunk, largest first, as today)
Main chunk: index-XXXX.js, 109.0 KB gzipped
Bundle budget OK: largest chunk score-XXXX.js 129.8 KB ≤ 200 KB.
```

- The main chunk is the `<script type="module" src>` in `apps/web/dist/index.html`. If it can't be
  found, the check fails and says so.
- The limit and the exit code stay as they are (ADR-0038). A main-chunk limit is added only if the
  owner decides on one.

## `tests/e2e/first-page-weight.spec.ts`

| Page | Script files it may request |
| --- | --- |
| `/` (home) | the main chunk |
| a contest page | the main chunk |
| its leaderboard | the main chunk |
| an entrant page | the main chunk |
| My Contacts (signed in) | the main chunk |
| the contest's Results tab | the main chunk and the Results chunk |

Any other `.js` request fails the test and names the file.

The test also covers a lazy chunk that fails: a lazy route's chunk is routed to 404. The page then
reloads once and, when that fails too, shows "This page didn't load" with a **Reload** button. The
axe scan passes at 320 and 1280 px.
