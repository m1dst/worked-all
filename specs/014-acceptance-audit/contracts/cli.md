# CLI contract: Product Acceptance Audit

## `npm run acceptance -- [--only AC1,AC5] [--no-browser] [--json]`

It runs the automated checks behind WORKED_ALL_SPEC §13's criteria and prints the register's
status.

| Option | Meaning |
|---|---|
| `--only <ids>` | run only these criteria; the others are "not run" |
| `--no-browser` | skip Playwright checks (AC5, AC8's sweep, AC7's print check); they are "not run" |
| `--json` | print the status report instead of the table |

Output:

```text
Acceptance (WORKED_ALL_SPEC §13) at a8efeb6, 2026-12-04

  ✓ AC1  Twelve historical schemes score their golden fixtures        met
  ~ AC2  WAE 2025 matches the published table                         met with a stated exception (accepted 2026-12-04)
           not available here: no WAE 2025 data on this computer (D4; 002 T082)
  ✓ AC3  A new contest, created, previewed and opened with no code change  met
  …
  ✓ AC8  WCAG 2.2 AA, every view, both themes, phone to desktop        met
           ! the manual pass (2026-12-04) is older than the last change to the site's pages (2026-12-06)
  ✗ AC9  A fresh installation with no source edits                     gap
           failed: scripts/acceptance/fresh-install.node.test.ts

1 gap. Details: test-results/acceptance/status.md
```

Exit codes:
- 0: no gap ("not run" and stale warnings are allowed);
- 1: any gap;
- 2: a usage error.

It writes `test-results/acceptance/status.{md,json}`. It never writes to the repository's tracked
files, a real account, or `data/private/` (except AC2's own comparison when its data exists).

## `npx tsx scripts/acceptance/wae-2025.ts`

AC2's runner, also run by the command.
- **Without `data/private/wae-2025/`:** it prints "not available here: …" and exits 0, with the
  outcome `unavailable`.
- **With the data:** it writes `data/private/wae-2025/comparison.md` and exits 1 if any difference
  is unattributed.
