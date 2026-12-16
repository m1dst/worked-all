# Data model: Rules engine out of the main bundle (036)

No stored data changes: no migration, table, setting or API shape. The objects below exist only at
build time and in the browser.

## Main chunk

The entry chunk that `dist/index.html` loads (`assets/index-*.js`). Every visitor downloads it.

- **Allowed engine modules** (rendered code): `packages/rules-engine/src/points/letter-values.ts`,
  `packages/rules-engine/src/validate/issues.ts`. Type-only modules render no code and don't count.
- **Rule**: no other module under `packages/rules-engine/src/` may have rendered code in it
  (FR-001, FR-002). Breaking the rule fails the build ([contracts/build-guard.md](contracts/build-guard.md)).

## Engine entries

| Entry | Exports | Used by |
| --- | --- | --- |
| `@worked-all/rules-engine` | everything (unchanged) | Worker, scripts, lazy web pages |
| `@worked-all/rules-engine/letters` | `charValue`, `letterValue`, `LetterValues` | first-page web code (callsign tiles) |

Both entries reach the same module (`points/letter-values.ts`), so letter values have one source
(FR-005). See [contracts/engine-entries.md](contracts/engine-entries.md).

## Bundle report

What `scripts/check-bundle.ts` prints after `vite build`:
- every chunk with its gzipped size;
- the **main chunk** by name and size;
- the **largest chunk** by name and size, against the 200 KB limit (ADR-0038).

## Reload-once marker (browser)

`sessionStorage["wa.reloadedForUpdate"]`: the time (ms) of the last automatic reload after a chunk
failed to load.
- **Set** just before reloading.
- **Read**: if a chunk fails again within 60 s of it, the page shows the error state instead of
  reloading again.
- **Cleared** by nothing. A new tab starts with an empty `sessionStorage`, and the 60 s window ends
  on its own.

It holds no personal data (Principle VII).
