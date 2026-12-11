# Implementation Plan: Re-run a Finished Contest from Members' Logs

**Branch**: `025-rerun-past-contest` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/025-rerun-past-contest/spec.md`

## Summary

A new organiser command, `npm run admin -- contest rerun`, imports logs the club holds into a
contest that has finished, starting with Scrabble 2026.

- **Same checks as an upload:** the command parses ADIF in Node with the same functions the
  browser uses. A new worker service, `rerun/`, applies the upload path's own record checks and
  contact writes. The one difference: records are checked against the target contest's window
  instead of "contests open now" (research R1).
- **Contacts are never late:** each contact's received time is its own contact time (R2).
- **Past contests use the existing steps:** a contest whose dates have passed is registered as
  `open`, which records its list and country-file versions, then moved to judging with the existing
  lifecycle (R3).
- **Entries during judging:** the import adds entries through an audited `enterForRerun`. Unlike an
  organiser's `entries add`, it always checks eligibility. It is the one exception to "no entry
  changes in judging" (R4).
- **No usable keys:** entrants without an account get a record with no credential, claimable only
  through the existing recovery flow (R5).
- **The daily write budget:** writes go in chunks of 125 contacts under the upload budget
  (70,000 rows a day). Scrabble 2026's 41,153 contacts take two runs on two UTC days; the second
  run carries on where the first stopped (R6).
- **Scoring:** a full rebuild scores the contest when every contact is in. No activity lines are
  written (R7).
- **Checked before writing:** a dry run scores the same way in memory and compares the result with
  the published table (R11).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12

**Primary Dependencies**: no new packages.
- radio-kit: `parseAdif`, `recordToQsoInput`, `normalizeQso`, `resolveStation`, `qsoFingerprint`,
  `openD1`.
- Worker modules: the scoring store's record checks, `upsertContactsStmt`, `rebuildContest` and
  `applyRebuild`, the entries service, `usage.ts`, `auditStmt`.
- The web app's pure `previewRecords`.

**Storage**: D1, with migration `0012_reruns.sql`: tables `contest_reruns` and `rerun_entrants`
([data-model.md](data-model.md)). The audit allow-list gains `rerun.import`.

**Testing**: Vitest:
- **worker:** the rerun service on the synthetic Scrabble fixture: dry run equals real run,
  refusals, idempotence, budget stop and resume, no credentials, no activity.
- **admin-node:** the command's options, report, exit codes and live confirmation.
- **web:** the re-run note.
- **Private-data acceptance** (`scripts/admin/rerun.real-data.node.test.ts`): skipped unless
  `data/private/scrabble-2026` exists. It runs the dry run against `league.json` and expects 147 of
  147. It lives beside the command, because the rules engine mustn't depend on worker code.
- **Playwright:** the note on a contest page, and an imported record claimed by recovery.

**Target Platform**: the organiser's computer (Node) against local Miniflare or the live D1
through `openD1`; the site on Cloudflare Workers (Free plan).

**Project Type**: CLI + worker services + a small SPA change, in the existing monorepo.

**Performance Goals**:
- A dry run of Scrabble 2026 (41,153 contacts) finishes in under 2 minutes on the organiser's
  computer.
- A real run writes up to the day's budget in under 20 minutes against the live site (chunks of
  125 contacts in `db.batch` calls).

**Constraints**:
- Free plan: at most 70,000 rows written a day by uploads and imports together (R6).
- No raw ADIF is stored (constitution VII).
- Commands run locally, never in a Worker request (`docs/FREE_TIER_BUDGET.md`).
- Results that are final are never touched (constitution V).

**Scale/Scope**: one-off imports of a few contests' logs, each of tens of entrants and up to
about 50,000 contacts.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I. Free-tier first | No new product or binding. Writes stay inside the upload budget, and a run stops cleanly at it (R6). The import runs on the organiser's computer, not in a request. | ✅ |
| II. Portable | Nothing club-specific in code. The Scrabble files stay in `data/private/`, and the note is installation data. | ✅ |
| III. Contests are data | The contest is the committed `scrabble-2026` preset; the import adds no scoring logic. | ✅ |
| IV. Server-authoritative | Scores come only from stored contacts through the existing rebuild. Scores in the files are never read. The received time comes from the logs, so a re-run is byte-identical (R2). | ✅ |
| V. Frozen rules, reproducible results | The rules and the recorded versions are the existing registration's. The import refuses a final contest. Removal on request uses adjustments or a correction (R4). Entries added during judging are the one audited exception to 007 FR-003, which is a feature rule, not a constitution one (R4). | ✅ (recorded) |
| VI. One copy | The record checks and the contact upsert are the upload path's own, shared. The ADIF parsing is the kit's, and no kit behaviour is patched. | ✅ |
| VII. Privacy | No raw files are stored, only their fingerprints. No credential is created, and claiming needs organiser-issued recovery (R5). Public entrant pages are as for any entrant (the owner's clarification). | ✅ |
| VIII. Test-first | Service tests (synthetic) come before the service. The real-data acceptance (147 of 147) is in the existing private-data suite. | ✅ |
| IX. Accessible | The only UI change is a note on contest pages: text, in the house style, checked by the 019 checklist and axe. | ✅ |

Post-design re-check (after Phase 1): unchanged, all ✅. The design adds no runtime surface beyond
two tables and a field on the public contest response.

## Project Structure

### Documentation (this feature)

```text
specs/025-rerun-past-contest/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── cli.md         # admin contest rerun
└── tasks.md           # /speckit-tasks
```

### Source Code (repository root)

```text
migrations/0012_reruns.sql                  # contest_reruns, rerun_entrants
apps/worker/src/
├── rerun/
│   ├── source.ts          # QsoInput records per entrant (from the command), file fingerprints
│   ├── plan.ts            # checks: contest state, eligibility, unmatched files, own entries, other contests
│   ├── store.ts           # chunked contact writes under the budget; imports rows; rerun_entrants
│   ├── run.ts             # dryRun() and runImport(): plan → entrants → contacts → rebuild → audit
│   └── compare.ts         # --expect comparison (R11)
├── scoring/store.ts       # record checks factored so the target window can be given (R1)
├── entries/service.ts     # + enterForRerun (R4)
├── refdata/audit.ts       # + 'rerun.import'
└── public/contest.ts      # + rerun note in the contest response (R10)
scripts/admin/
├── rerun.ts               # the command: read the folder, parse ADIF, call rerun/run.ts, report
└── help.ts                # + contest rerun (writes: true)
apps/web/src/pages/Contest.tsx              # the note on Overview and Results
apps/worker/test/rerun/*.test.ts
scripts/admin/rerun.node.test.ts
apps/web/src/pages/contest-rerun.test.tsx
scripts/admin/rerun.real-data.node.test.ts   # private data only: 147 of 147 against league.json
tests/e2e/rerun.spec.ts
docs/OPERATIONS.md (+ "Re-running a past contest"), docs/FREE_TIER_BUDGET.md (+ the import's writes)
```

**Structure Decision**: this extends the existing monorepo with no new package. The new worker
area `rerun/` sits beside `scoring/` and `entries/`, whose functions it calls. The command is a thin
script in `scripts/admin/`, like the other organiser commands.

## Complexity Tracking

No constitution violations. One recorded exception to a feature rule: the import adds entries
while a contest is in judging (007 FR-003), only through `enterForRerun`, audited, and never once
results are final (research R4).
