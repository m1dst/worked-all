# Data Model: Product Acceptance Audit

There is no database change. The model is TypeScript shapes and one JSON file.

## Criterion (`scripts/acceptance/criteria.ts`)

| Field | Type | Rule |
|---|---|---|
| `id` | `'AC1'`…`'AC9'` | unique; exactly nine |
| `claim` | string | §13's wording |
| `method` | `('automated' \| 'measured' \| 'manual')[]` | at least one |
| `cites` | string[] | existing test files (repository paths); each must exist |
| `checks` | `Check[]` | what `npm run acceptance` runs; may be empty only if `method` is `manual` alone |

`Check`:
- `{ kind: 'vitest'; project: string; files: string[] }`
- `{ kind: 'playwright'; specs: string[] }`
- `{ kind: 'private'; runner: 'wae-2025' }`

## Records (`docs/acceptance/records.json`)

```json
{
  "manual": [
    { "criterion": "AC8", "date": "YYYY-MM-DD", "by": "maintainer", "tools": "NVDA 2026.x + Firefox, keyboard only", "result": "pass", "notes": "…" }
  ],
  "exceptions": [
    { "criterion": "AC2", "reason": "…", "substitute": ["packages/rules-engine/test/real-data/scrabble-2026.test.ts"], "followUp": "…", "acceptedBy": null, "acceptedOn": null }
  ]
}
```

Rules:
- `result` is `pass` or `fail`;
- `acceptedBy` and `acceptedOn` are both null or both set;
- every `substitute` path exists;
- no callsigns or personal data.

## Check result and status

`CheckResult`: `{ check, outcome: 'passed' | 'failed' | 'unavailable' | 'not run', ms, detail? }`.

Each criterion's status:

| Status | When |
|---|---|
| `met` | every check passed. If the criterion has a manual method, a `pass` record exists. |
| `met-exception` | an accepted exception exists, and no check that ran failed (`unavailable` is allowed). |
| `gap` | any check failed; or `unavailable` without an accepted exception; or a manual method with no passing record; or an exception not yet accepted. |
| `not-run` | `--only` or `--no-browser` excluded its checks. It isn't a gap, and the table says so. |

The **stale** warning appears when a manual record's date is older than the last commit to
`apps/web/src/`. It is a warning, not a status.

## Status report (`test-results/acceptance/status.json`)

`{ ranAt, commit, machine: { os, cpus, node }, criteria: [{ id, claim, status, checks: CheckResult[], warnings: string[] }], gaps: number }`
