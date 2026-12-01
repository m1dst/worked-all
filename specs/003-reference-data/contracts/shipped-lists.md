# Contract: shipped list files `contests/lists/<name>.json`

```json
{
  "$schema": "../schema/list@1.schema.json",
  "schema": "worked-all/list@1",
  "name": "uk-counties-2015",
  "version": 1,
  "title": "Counties on the 2015 Worked All Counties progress form",
  "source": "SDARC Worked All UK Counties Progress Form 2015",
  "sourceUrl": "http://m1dst.blob.core.windows.net/sdarc-media/2015/01/SDARC-Worked-all-UK-Counties-Progress-Form-2015.docx",
  "retrieved": "2026-12-01",
  "licence": "Facts from the club's own scheme documents",
  "note": "Spellings normalised: …",
  "entries": [{ "value": "ANGLESEY", "group": "WALES", "label": "Anglesey" }],
  "history": []
}
```

Rules:
- `name` matches the file name; `version` is a positive integer bumped on any change (FR-023);
  the engine sees `<name>@<version>`.
- `value` is what the engine compares: upper case, trimmed, unique within the list. `label` is the
  display form for pages and forms. `group` is optional (counties use the nation; it can feed a
  breakdown).
- **Earlier versions are kept** (FR-023): changing the entries bumps `version` and appends the
  previous version's record to `history`:
  `{ "version": 1, "retrieved": "2026-12-01", "note": "…", "sha256": "<hash of v1's sorted values>", "added": [<entries new in v2>], "removed": [<entries dropped in v2>] }`.
  `shippedSnapshot(name, v)` rebuilds version `v` by undoing the later records in order. The
  validator refuses a file whose `history` versions aren't 1…version−1 in order, or where a
  rebuilt version doesn't hash to its recorded `sha256` (so an edited record is caught).
- Validated by `npm run contest -- validate` alongside presets; every preset's `validSet.list` or
  custom-field list must name a shipped list or a runtime list (`members`, `invited`).

Initial lists (research R12):

| Name | Entries | Source |
|---|---|---|
| `uk-counties-2015` | 88 | 2015 progress form |
| `uk-ei-squares` | 49 | 2018 progress form (used for 2016 too) |
| `parishes-2023` | 20 | 2023 score sheet, official spellings |
| `uk-postcode-areas` | 121 | Wikipedia list (rev. 1385804367), geographic areas of GB and NI |
