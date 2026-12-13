# CLI contract: `results detail`

```text
npm run admin -- results detail <contest>|--all [--apply --reason "…"] [--env remote]
```

- Without `--apply`, it is a dry run. Per contest it prints:
  `scrabble-2026: 240 period scores to fill, 240 result rows to fill (revision 1); totals unchanged`.
- With `--apply` and `--reason`, it fills them, writes one audit row (`results.detail`) per contest,
  bumps the contest's scores version, and prints the same counts as done.
- `--apply` needs `--reason`. As with other writing commands, it asks for confirmation, and `--yes`
  skips the question where there is no terminal.
- It works one entrant per request, so a large contest stays inside the per-request budget.
- It never changes a total, rank, award, certificate or revision. It sets `result_rows.detail_json`
  only where it is NULL.
- It refuses a contest with a pending or running scoring job (exit 3, "Scoring is in progress; try
  again when it finishes").

Exit codes: 0 done or nothing to do; 2 usage; 3 refused; 4 the day's write budget was reached (run
again after 00:00 UTC).
