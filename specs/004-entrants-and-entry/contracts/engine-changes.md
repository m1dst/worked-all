# Contract: Rules-engine changes (004)

The engine moves from `ENGINE_VERSION` 0.3.0 to **0.4.0**. ADR 0010 records the change.

## Removed: short-wave listener entry (D12)

- **Schema:** `entry.swl` is removed from the schema (`packages/rules-engine/src/schema/spec.ts` and
  `types.ts`) and from the generated `contests/schema/contest@1.schema.json`.
- **Entrant field:** `swl` is removed from the entrant-field vocabulary, from
  `validate/semantic.ts`'s `ENTRANT_FIELDS` and from `json-schema.ts`.
- **Context:** `EntrantContext.swl` is removed, and with it `map.ts`'s station-check skip for
  listeners.
- **Rules text:** `render.ts` and `describe.ts` drop the listener sentences and the "(short-wave
  listeners welcome)" suffix.
- **Validation:** a document with `entry.swl` (any value), or a predicate on the `swl` field,
  fails with:

  | Code | Path | Message |
  |---|---|---|
  | `ENTRY_SWL_REMOVED` | `/entry/swl` or the predicate's path | "Short-wave listener entry was withdrawn (decision D12). Remove `entry.swl`." / "…Remove the `swl` condition." |

- **Presets:** all 13 presets and 2 test fixtures lose `"swl"`, as do `scripts/make-presets.ts`
  and `scripts/contest.ts`'s template.
- **Goldens:** golden rules text is regenerated and reviewed. Golden scores are unchanged
  (SC-012).
- **Tests:** tests that exercised listeners (`boards.test.ts` "Listeners" board,
  `us7.test.ts` SWL case, `rules-text.test.ts` "including SWLs") are rewritten to assert the
  removal.

## Added: lists-only entry check

```ts
checkEntry(contest: Contest, entrant: EntrantContext, lists: RefData['lists'])
  : { eligible: true } | { eligible: false; rule: string }
```

- When `contest.entry.entrants === 'anyone'`, the result is always eligible.
- Otherwise it compiles `entry.entrants` with `compileEntrantPredicate` over `{ lists }` only, so
  no country table is needed.
- `rule` is `describeEntrantPredicate(contest.entry.entrants)`, the wording used in "Who can enter"
  on the rules page: "You can enter if *rule*."
- It is pure and deterministic, and is exported from the package index.

## Changed: `checkDeclarationChange`

The first parameter becomes `Contest | CompiledContest`; the engine only reads `.entry`. Existing
callers are unchanged. It is used by the Worker (entrant changes) and the CLI (organiser
overrides; the CLI ignores `DECLARATION_LOCKED` but not `DECLARATION_UNKNOWN_OPTION`).

## Changed: `EntrantContext`

The fields are now `{ entrantId, callsign, aliases, group, declarations, lists, firstUploadAt }`.
The test helpers in `packages/rules-engine/test/helpers/pipeline.ts` and the refdata tests are
updated to match.
