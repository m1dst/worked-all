# Data model: Rules Playground (010)

No new database tables or migrations. Everything below lives in the visitor's browser: in the
page's memory, the playground's Web Worker, or (only the draft) local storage. The local
playground's drafts are files under `data/private/contests/` (git-ignored, 008 FR-023).

## Draft (page state)

| Field | Type | Notes |
|---|---|---|
| `text` | string | the editor's content, at most 256 KB (engine `LIMITS.bytes`) |
| `source` | `{ kind: 'preset' \| 'contest' \| 'file' \| 'link' \| 'local' \| 'blank'; id?: string; name?: string }` | shown as "Started from …" |
| `parse` | `{ ok: true; doc: unknown } \| { ok: false; line: number; column: number; message: string }` | |
| `validation` | the engine's `ValidationResult` | errors and warnings with JSON Pointer paths |
| `lastValid` | `{ contest: Contest; hash: string; view: RulesView } \| null` | shown, marked out of date, while the text is invalid |
| `loaded` | string | the text as first loaded: the default baseline |

Stored in `localStorage['wa.playground.draft']` as `{ v: 1, text, source, savedAt }`. Nothing else
is stored.

## Playground log (memory only)

| Field | Type | Notes |
|---|---|---|
| `id` | string | random per page |
| `name` | string | the file name, or "Sample: G0TST" |
| `callsign` | string | the entrant it belongs to; `^[A-Z0-9/]{3,20}$`, upper-cased |
| `bytes` | ArrayBuffer | the file; transferred to the worker, never fetched or stored |
| `aliases` | string[] | other callsigns the entrant operated as (004 rules); contacts made as any other station are "not this station" |
| `group` | string? | invited club or member group, for list rules |
| `declarations` | `Record<string, string>` | entry declarations, e.g. power, where the draft has them |
| `custom` | `Record<fingerprint, Record<field, string>>` | values supplied for fields ADIF lacks |

Logs with the same callsign are one entrant (spec edge case).

## Reference data (memory only)

| Field | Source |
|---|---|
| `countryVersion`, country table | `GET /playground` then `GET /refdata/country/:version` (local: the local server) |
| shipped lists | `@worked-all/refdata` `shippedSnapshot` (bundled in the chunk) |
| synced lists (`members`, `invited`) | `GET /refdata/lists/:name/:rev` when signed in; else the typed "playground members" |
| typed members | `{ list, value, group? }[]`, never sent |

## Playground result (worker output)

```text
PlaygroundResult {
  contestHash, countryVersion, listVersions, datesMovedBy (years), synthetic (bool)
  boards: { id, title, standings: { rank, callsign, total, tieBreak, breakdown }[] }[]
  awards: { id, title, winners: { callsign, board, place }[], skipped: { reason }[] }[]
  entrants: { callsign, logs: string[], contacts, inPeriod, scores: Record<board, number>,
              credits: { board, key, label, at }[], needsValue: { fingerprint, field }[],
              reasons: { code, count }[] }[]
}
```

Explanations are fetched per contact on demand: `explain(callsign, fingerprint)` returns the
engine's `explainQso` text for each board.

## Comparison (derived)

```text
Comparison {
  boards: { id, status: 'both' | 'added' | 'removed',
            rows: { callsign, draft: { total, rank } | null, baseline: { total, rank } | null, change }[] }[]
  rules: { op: ' ' | '+' | '-', text }[]   // lineDiff of rulesViewToMarkdown
}
```

## Share link

`/playground#d=<base64url(deflate-raw(minified JSON))>`, at most 8,000 characters in total.

## HTTP (new)

| Route | Response | Access | Cost |
|---|---|---|---|
| `GET /api/v1/playground` | `{ local: false, country: { version } \| null, lists: { name, version }[], contests: { id, title, status }[] }` | public | 3 queries, cached |
| `GET /api/v1/contests/:id/document` | `{ id, title, status, rules }` for status published or later; `NOT_FOUND` for drafts and unknown ids | public | 1 query, cached by rules hash |

Local server only (`npm run playground`):

| Route | Response |
|---|---|
| `GET /api/v1/playground` | as above with `local: true`, `synthetic: boolean`, `contests: []` |
| `GET /api/v1/refdata/country/:version` | the locally compiled table |
| `GET /api/v1/playground/drafts` | `{ drafts: { name, title?, modifiedAt }[] }` from `data/private/contests/` |
| `GET /api/v1/playground/drafts/:name` | the file's text |
| `PUT /api/v1/playground/drafts/:name` | writes the text (≤ 256 KB) there; `{ saved: name }` |
