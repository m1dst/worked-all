# Data model: Bonus detail in period tables

## Migration `0020_period_detail.sql`

```sql
ALTER TABLE scores ADD COLUMN detail_json TEXT
  CHECK (detail_json IS NULL OR (json_valid(detail_json) AND length(detail_json) <= 2048));
ALTER TABLE result_rows ADD COLUMN detail_json TEXT
  CHECK (detail_json IS NULL OR (json_valid(detail_json) AND length(detail_json) <= 2048));
```

- The migration is forward-only and additive. Older Workers never read the columns.
- Rollback: deploy the earlier Worker and leave the columns in place, which is harmless. Or restore
  the backup taken before the migration.
- `NULL` means not worked out yet. The views then show no detail for that row.
- Only boards with a `segment` in a points contest get a value. Every other board stays `NULL`.

## The detail value (`PeriodDetail`)

```ts
interface PeriodDetail {
  /** Counted contacts in the period; equal to scores.credits. */
  contacts: number;
  /** Per bonus size ≥ 2 the period can give, or that occurs: how many counted contacts earned it. Zeros kept. */
  bonuses: Record<string, number>; // e.g. { "2": 4, "3": 1 }
  /** The highest-scoring counted contact; ties → earliest, then smaller fingerprint. Absent when no contacts. */
  best?: {
    call: string;   // the worked station, as stored on the credit
    points: number;
    times: number;  // 1 when no bonus applied
    label?: string; // the bonus label as in the rules (or "Secret bonus ×N"); absent when times = 1
  };
}
```

Validation:

- `contacts` ≥ 0, and equals the number of the board's credits.
- Each bonus count is ≥ 0 and ≤ `contacts`. Keys are integer strings ≥ 2.
- `best.points` ≥ every other credit's points on the board.
- No other contact field is stored (FR-004).

## The period's bonus list (`PeriodBonuses`, worked out per request from the rules, not stored)

```ts
type PeriodBonuses =
  | { kind: 'none' }                                   // the period has no bonuses
  | { kind: 'listed'; items: { times: number; label: string; when: string }[] } // largest first
  | { kind: 'secret'; revealsAt: string };             // ISO UTC; unrevealed secret scope, contest not final
```

## Redaction (public views only)

| Board state | Row `bonuses` | `best.times` / `best.label` | Board `bonuses` |
|---|---|---|---|
| Points contest, period with public bonuses | shown | shown | `listed` |
| Period with no bonuses | omitted | omitted (times = 1) | `none` |
| Unrevealed secret scope, contest not final | **omitted** | **omitted** | `secret` |
| Revealed, or contest final | shown | shown, with the revealed rule's name instead of "Secret bonus ×N" | `listed` |
| Not a points contest, or a whole-contest board | no `detail` field | none | no `bonuses` field |

## Flow

```text
upload / rescore ─▶ reduceAll (credits in memory) ─▶ periodDetail per segment board ─▶ scores.detail_json
finalise / correct ─▶ result_rows.detail_json ◀─ copy from scores
results detail --apply ─▶ fills NULL/different scores.detail_json and NULL result_rows.detail_json (current revision)
boardView / resultsBoardView ─▶ read detail_json ─▶ redact (R7) ─▶ JSON
```

## Audit

- `results.detail` records the contest, the reason, and the number of rows filled in `scores` and
  in `result_rows`.
