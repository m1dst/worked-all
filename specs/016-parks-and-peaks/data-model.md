# Data Model: Worked All Parks & Peaks

## Stored (D1)

### `contacts`: three new columns (migration `0009_own_refs.sql`)

| Column | Type | Rule |
|---|---|---|
| `my_pota_ref` | TEXT, nullable | `CHECK (my_pota_ref IS NULL OR length(my_pota_ref) <= 32)` |
| `my_sota_ref` | TEXT, nullable | same, ≤ 32 |
| `my_wwff_ref` | TEXT, nullable | same, ≤ 32 |

- **Existing rows** read as NULL: no own reference (FR-014).
- **A repeat upload of the same contact** (same fingerprint) fills a NULL column and never
  overwrites a value: `COALESCE(contacts.my_x, excluded.my_x)` (research R2).
- **Rollback:** forward-only. The PR's rollback note says to restore the backup taken before
  applying it. The columns are nullable and unread by earlier code, so the previous release still
  runs on the migrated database.

### `credits`: no schema change; a new kind of row

A **bonus credit** is stored like any winning credit:

| Field | Value |
|---|---|
| `board` | the leaderboard |
| `key` | `#<bonus index>\|<encodeURIComponent(value)>` (always starts with `#`) |
| `fingerprint`, `qso_at`, `call` | the earliest contact giving that value (earliest wins, ADR-0003) |
| `points` | 0 |
| `dims_json` | `{ "<of>": "<value>" }`, for example `{ "activated": "GB-0002" }` |
| `bucket`, `multiplier_label` | NULL |

- **At most one row** per entrant, leaderboard, bonus and distinct value.
- **Readers** that mean "references collected", or that are public, exclude `key LIKE '#%'`
  (research R5).

## Rules document (contest@1, additive)

### Dimension: new `firstOf` shape

```json
"dimensions": {
  "ref":       { "firstOf": ["potaRef", "wwffRef", "sotaRef"] },
  "activated": { "firstOf": ["myPotaRef", "myWwffRef", "mySotaRef"] }
}
```

- **`firstOf`:** 2–8 distinct names. Each is a field, `custom.<id>` or another dimension, with no
  cycle and the same value type.
- **No mixing:** `of`, `map` and `else` are not allowed alongside it.
- **Value:** the first listed name that has a value, or none.

### Bonus: new `eachValue` kind

```json
{ "kind": "eachValue", "of": "activated", "points": 5, "label": "Places activated" }
```

| Property | Rule |
|---|---|
| `of` | a field or dimension (not `entity`); required |
| `points` | integer, 1–100,000 |
| `label` | 1–80 characters |

Refused with the `segments` and `bingo` aggregates (research R4).

### Engine fields (registry)

| Field | Group | Type | Description | Source |
|---|---|---|---|---|
| `myPotaRef` | own | string | your own POTA park reference | `extra.myPotaRef`, first of a list |
| `mySotaRef` | own | string | your own SOTA summit reference | `extra.mySotaRef`, first of a list |
| `myWwffRef` | own | string | your own WWFF reference | `extra.myWwffRef`, first of a list |
| `potaRef`, `sotaRef`, `wwffRef` | references | string | as before | now the first of a list (R3) |

## Engine values

- **`CandidateCredit`:** unchanged in shape. A bonus credit is recognised by its key
  (`isBonusKey(key)`: it starts with `#`).
- **`BonusAward`:** for `eachValue`, it is `{ kind: 'eachValue', label: '<label>: <n>', points:
  n × points, at }`, where `at` is the latest first time among the counted values.
- **`Score`:**
  - `entities` and `credits` count ordinary credits only;
  - `total` includes the award.

## radio-kit (`@sdarc/radio-kit`)

| `QsoInput` key | ADIF field | `QsoExtras` key | Normalisation |
|---|---|---|---|
| `myPotaRef` | `MY_POTA_REF` | `myPotaRef` | trimmed, upper-cased; absent if empty |
| `mySotaRef` | `MY_SOTA_REF` | `mySotaRef` | same |
| `myWwffRef` | `MY_WWFF_REF` | `myWwffRef` | same |

They are read only with `{ extended: true }`, like the other extended fields.

## Preset

- **`contests/presets/parks-peaks-2028.json`:** described in [contracts/preset.md](contracts/preset.md).
- **`contests/presets/__fixtures__/parks-peaks-2028/`:** the synthetic logs and expected scores.
- **The golden rules text:** kept alongside the other presets' golden texts.
