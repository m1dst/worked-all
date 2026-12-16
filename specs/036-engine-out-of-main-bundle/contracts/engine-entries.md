# Contract: rules engine entries

`packages/rules-engine/package.json`:

```json
"exports": {
  ".": "./src/index.ts",
  "./letters": "./src/letters.ts"
}
```

## `@worked-all/rules-engine` (unchanged)

Everything the engine exports today, with the same names and behaviour.

## `@worked-all/rules-engine/letters` (new)

```ts
export { charValue, letterValue, type LetterValueResult } from './points/letter-values.js';
export type { LetterValues } from './schema/types.js';
```

- `src/letters.ts` only re-exports. It has no code of its own and imports nothing beyond these two
  modules (and what they import: `validate/issues.ts`).
- The root entry keeps exporting the same names, so `charValue` from either entry is the same
  function (tested).
- Who may use it: code on the first-page path. Code that is already lazy keeps using the root
  entry.
- Stability: within this repository only (the package is private). Adding a name here means
  checking that its imports keep the main chunk inside the guard ([build-guard.md](build-guard.md)).
