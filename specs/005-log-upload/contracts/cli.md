# Contract: Organiser scoring CLI (005)

```text
npm run scoring -- <command> [options]
```

The common options are those of `npm run entrants`: `--env local|remote`, `--as`, `--config`,
`--persist-to`, `--json` and `--yes`. Audit rows use `organiser:<name>`. Exit codes are 0 for
success, 1 for a refusal or differences found, and 2 for a usage error.

| Command | Effect |
|---|---|
| `scoring rebuild <contest>` / `--all` | Recomputes every entrant's credits and scores from the stored contacts, rules and versions in force, in Node. It compares the result with the stored results using canonical JSON and prints "identical", or each difference (entrant, board, key or total). Exits 1 when they differ |
| `scoring rebuild <contest> --apply --reason "…"` | Writes the differences in batches of ≤ 500 statements, records `scoring.rebuild` in the audit log, and marks the contest's pending scoring jobs and re-score requests done |
| `scoring requests` | Lists pending re-score requests with their scan progress and job counts, and an estimate of the steps left |
| `scoring jobs [--contest <id>] [--status …]` | Lists scoring jobs with progress |
| `scoring step [--max <n>]` | Runs up to n pending steps locally (no CPU limit), e.g. to finish a large re-score at once |
| `scoring explain <contest> <CALL> <fingerprint>` | Prints the engine's explanation of one contact |
