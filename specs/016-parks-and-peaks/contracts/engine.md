# Contract: Engine vocabulary additions (engine 0.8.0, ADR-0022)

## 1. `firstOf` dimensions

```json
"dimensions": { "ref": { "firstOf": ["potaRef", "wwffRef", "sotaRef"] } }
```

| Case | Result |
|---|---|
| `potaRef` = GB-0001, `wwffRef` = GFF-0001 | `ref` = GB-0001 |
| only `sotaRef` = G/LD-001 | `ref` = G/LD-001 |
| none of them | no value: as the entity, FIELD_MISSING naming the dimension |

**Validation:**

| Document | Issue |
|---|---|
| `firstOf` with 1 name, or more than 8 | `OUT_OF_RANGE` at `/dimensions/<name>/firstOf` (the structural check, as for any list) |
| an unknown name | `UNKNOWN_FIELD` at `/dimensions/<name>/firstOf/<i>`, with a "did you mean" suggestion |
| `firstOf` together with `of`, `map` or `else` | `UNKNOWN_PROPERTY` at `/dimensions/<name>/map` (and so on): a dimension is either a classification or `firstOf` |
| a name repeated, or a cycle through other dimensions | `INVALID_VALUE` |
| names of different types (string and number) | `TYPE_MISMATCH` |

## 2. Own-reference fields

`myPotaRef`, `mySotaRef` and `myWwffRef` (group "own"). They are usable wherever fields are:
- in conditions;
- in `firstOf`;
- as a dimension source;
- as the `of` of `eachValue`.

## 3. Reference lists

`potaRef`, `sotaRef`, `wwffRef`, `myPotaRef`, `mySotaRef` and `myWwffRef` give the first item of a
comma-separated value, trimmed:
- `"GB-0001, GB-0002"` gives GB-0001;
- `"GB-0001"` gives GB-0001;
- `","` gives no value.

## 4. `eachValue` bonus

```json
"bonuses": [{ "kind": "eachValue", "of": "activated", "points": 5, "label": "Places activated" }]
```

- **Which contacts:** it is credited from every contact that passes:
  - eligibility;
  - the period and the segment's upload deadline;
  - bands, modes, propagation and station;
  - required custom fields;
  - conditions;
  - and has a value for `of`.

  The entity, `countOncePer` and the valid set are **not** required.
- **Its credits:** `mapQso` returns the board's ordinary credit, if any, plus one bonus credit per
  `eachValue` bonus:
  - its key is `#<index>|<encodeURIComponent(value)>`;
  - its points are 0;
  - its dims are `{ [of]: value }`.
- **`reduceBoard`:** ordinary credits reduce exactly as before. Then, for each `eachValue` bonus
  with `n > 0` distinct values, it adds one `BonusAward`:
  `{ kind: 'eachValue', label: '<label>: <n>', points: n × points, at: latest first-seen }`.
- **`Score.entities` and `Score.credits`** exclude bonus credits.
- **Exported** `isBonusKey(key: string): boolean`.
- **Validation:**
  - `of` must be a known field or dimension, not `entity`;
  - it is refused with the `segments` or `bingo` aggregate: `INVALID_VALUE`, "eachValue isn't
    available with the <kind> aggregate".

**The invariant (property test):** for random logs and random upload orders and batch splits,
incremental scoring with bonus credits equals a full rebuild (014 AC4's harness, extended).

## 5. Explanations

| Contact | Text (en-GB) |
|---|---|
| counted for a `firstOf` entity | "Counts: GB-0001 (park), 1 point." (the existing "Counts: …" form). The kind comes from the supplying field: park, WWFF area, summit. |
| no value for any `firstOf` field | "This contact has no park reference (POTA_REF), WWFF reference (WWFF_REF) or summit reference (SOTA_REF), so it can't count." |
| it also earns a bonus credit | appended: "Also counts towards Places activated (GB-0002)." |
| the bonus value was already credited earlier | appended: "Places activated: GB-0002 already counted from 1 May 2028 at 12:00 UTC." |

## 6. Rules text (en-GB)

- **A `firstOf` entity:** "Each contact counts for its park reference (POTA_REF); if it has none,
  its WWFF reference (WWFF_REF); if none, its summit reference (SOTA_REF). Contacts with none of
  these don't count. Each reference counts once."
- **`eachValue`:** "Places activated: you earn 5 points for each different value of your own park
  reference (MY_POTA_REF), or if none your own WWFF reference (MY_WWFF_REF), or if none your own
  summit reference (MY_SOTA_REF), from contacts that meet the contact rules above. Each counts
  once."
- **Where a reference field is used:** "If a reference field lists more than one reference, the
  first one counts."

The exact wording is fixed by the golden `rules.expected.md` (contracts/preset.md).

## 7. Compatibility

- Every existing preset validates and scores to its `expected.json` unchanged.
- Every existing preset renders its `rules.expected.md` unchanged, except `parks-2028` and
  `summits-2028`. Those two gain the reference-list sentence and the notes pointing to
  `parks-peaks-2028` (spec FR-013), both reviewed.
- The cache key changes with `ENGINE_VERSION` only.
