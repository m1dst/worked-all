# Data model: Rules reference

No stored data. Generated documents only.

## Spec node additions (`schema/spec.ts`)

- `description?: string` on every node kind, including `const`, `scalar` and `tagged` (new on those
  three).
- `examples?: unknown[]` on any node (new).

## Registry metadata

| Descriptor | Added | Meaning |
|---|---|---|
| `FieldDescriptor` | `adif?: string` | the ADIF field it reads (e.g. `CNTY`), or omitted when derived (e.g. `continent`) |
| `OperatorDescriptor` | `operand: { type: string; description: string }` | what the operator takes, e.g. `{ type: 'list name', description: 'the name of a list the installation has' }` |
| tie-breaks | `TIE_BREAK_DOCS: Record<TieBreakKey, string>` | what each key compares |

## `registry@1.json` (the vocabulary)

```json
{
  "schema": "worked-all/registry@1",
  "fields": [{ "name": "cnty", "type": "string", "group": "references", "description": "the county", "adif": "CNTY" }],
  "operators": [{ "name": "inList", "accepts": ["string"], "operand": { "type": "list name", "description": "…" }, "example": "{ \"cnty\": { \"inList\": \"uk-counties\" } }", "reads": "the county is on the list uk-counties" }],
  "patterns": [{ "name": "portable", "description": "is signed /P (portable)", "examples": ["G0ZZZ/P"] }],
  "dimensions": [{ "name": "modeGroup", "description": "…", "of": "mode", "values": ["CW", "Phone", "Data"] }],
  "aggregates": [{ "kind": "best", "description": "…", "settings": ["per", "take", "times", "groupMultiplier"] }],
  "bonuses": [{ "kind": "eachValue", "description": "…", "settings": ["of", "points", "label"] }],
  "tieBreaks": [{ "key": "reachedAt:asc", "description": "…" }],
  "predicates": { "description": "…", "combinators": ["all", "any", "not"], "shape": "{ \"<field>\": { \"<operator>\": <operand> } }" }
}
```

Every list is sorted by name; the output is deterministic.

## `reference@1.json` (the reference model)

```json
{
  "schema": "worked-all/reference@1",
  "title": "Worked All contest rules reference",
  "format": "worked-all/contest@1",
  "sections": [
    {
      "id": "period",
      "title": "Dates (period)",
      "description": "…",
      "settings": [{ "path": "period.start", "type": "time (UTC)", "required": true, "description": "…", "allowed": null }],
      "example": { "preset": "wae-2027", "json": "{ … }" }
    }
  ],
  "vocabulary": "registry@1.json"
}
```

Settings flatten nested objects (`period.segments[].title`). Shapes with alternatives list each
alternative's form.
