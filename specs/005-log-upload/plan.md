# Implementation Plan: Log Upload and Multi-Contest Scoring

**Branch**: `005-log-upload` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-log-upload/spec.md`

## Summary

Entrants' logs become scores.
- **Browser:** a Web Worker reads the ADIF with radio-kit (station resolution and operator
  credit, fingerprints), maps it with the rules engine against every contest open to the entrant,
  and shows a preview built from the same versions and winners as the server.
- **Sending:** contacts go up in idempotent, resumable batches of 250 through radio-kit's import
  protocol, extracted from War Machines into the local kit.
- **Server:** stores minimal contacts, re-maps them, and keeps only the **winning** credit per key
  (earliest, then fingerprint), so any upload order or split equals a rebuild. A separate,
  idempotent **finish** call reduces scores per contest; ranks are computed at read time.
- **Removing credits** (replace, a country-file or list change, an alias, group or declaration
  change, a custom value change) is handled by **scoring jobs** that rebuild one entrant's contest
  in chunked steps, keeping their progress in one row. The browser runs the steps for its own
  replace; the scheduled job runs them for 003/004 re-score requests.
- **Cron:** the single cron moves from hourly to every 5 minutes for capacity (ADR-0013).
- **Daily writes:** a daily rows-written ledger stops uploads before D1's allowance runs out.
- **Organiser:** rebuilds a contest locally and byte for byte with `npm run scoring`.
- **Pages:** the upload, my-contacts and hand-entry pages use 004's frame.

## Technical Context

**Language/Version**: TypeScript 5.9 strict; React 19 for pages

**Primary Dependencies**:
- `@sdarc/radio-kit` `adif`, `ham` (normalisation, `resolveStation`, `qsoFingerprint`), `dxcc`,
  `auth`, `http`, `web`, and **`imports`** (new, local, 001 T064/T069).
- `@worked-all/rules-engine`, `@worked-all/refdata`.
- No new runtime dependencies.

**Storage**: D1 migration 0003 (`contacts`, `contact_exclusions`, `credits`, `scores`,
`scoring_jobs`, `rescore_scans`, `usage_daily`, the kit's `imports`/`import_batches`, and the
`job_state` rebuild; `scores` record versions, engine version and rules hash); browser caches for the immutable country table and lists

**Testing**:
- Unit and property tests: incremental = rebuild (fast-check, ≥ 200 runs), job merge and diff.
- Workers integration tests: batches, finish, jobs, re-score scans, quota guard, privacy scan.
- radio-kit `imports` tests ported from War Machines.
- jsdom page tests, Playwright e2e and axe.
- Workerd benches with cold starts; `bench:preview` at 4× slowdown.

**Target Platform**: Cloudflare Workers (fetch and scheduled), evergreen browsers (Web Worker),
Node (CLI)

**Project Type**: web application (Worker API, scheduled jobs and SPA), plus a kit module and a CLI

**Performance Goals**:
- Batch ≤ 8 ms CPU and ≤ 20 queries, cold included.
- Finish ≤ 8 ms per contest; job step ≤ 8 ms with ≤ 1,000 maps.
- Preview of 20,000 contacts < 10 s at 4× slowdown.
- Re-score capacity ≈ 144,000–288,000 contact-contest maps a day (measured, T050; SC-005 restated).

**Constraints**:
- Free plan: 10 ms CPU and 45 queries per invocation; 100,000 rows written a day, guarded at
  70,000/90,000; one cron trigger.
- Constitution IV: server-authoritative, byte-identical rebuild.
- Constitution VII: minimal contact fields, no raw logs.

**Scale/Scope**: ≤ 200 entrants, ≤ 20 open contests, ≤ 100,000 contacts per log, about 50,000
contacts per entrant per year

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Parsing and preview run in the browser. Every request and step is bounded (batch, finish, job step) with cold-start gates. One cron trigger (its frequency changes, not the count). The daily write guard covers the allowance. Large rebuilds run locally | Pass |
| II. Portable | No new secrets. The cron expression is in the generated config (009). Fixture logs are synthetic | Pass |
| III. Contests Are Data | The engine maps and reduces from rules documents. No contest-specific code | Pass |
| IV. Deterministic, server-authoritative | The browser previews only and the server re-maps everything. Winner merging is order-independent (property-tested). The local rebuild compares byte for byte | Pass |
| V. Frozen / Reproducible | Scores record their versions. Re-scoring follows 003's policies, frozen contests aren't touched, changelog counts are filled in, and final contests are never altered | Pass |
| VI. Shared Foundations | The import protocol moves **into radio-kit**, not copied; the ADIF, ham and dxcc code is reused | Pass |
| VII. Privacy and security | Minimal fields; the raw ADIF never leaves the browser; contacts are deleted with the account; lists stay signed-in only; origin checks, size limits and parameterised SQL (`json_each`) throughout | Pass |
| VIII. Test-first, history | Tests before code; property tests for incremental = rebuild; preset goldens unchanged; the gate includes builds, e2e and benches | Pass |
| IX. Accessible | Pages in 004's frame with axe and keyboard e2e; progress announced | Pass |

No violations. **Re-check after Phase 1:** still passing. The cadence change to 003's cron is
recorded in a superseding ADR (0013), as the workflow rules require.

## Project Structure

### Documentation (this feature)

```text
specs/005-log-upload/
├── plan.md
├── research.md          # R1–R15
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── kit-imports.md
│   ├── scheduled-jobs.md
│   ├── cli.md
│   └── pages.md
└── tasks.md
```

### Source Code

```text
../radio-kit/src/imports/            # protocol: parse, handleImportBatch, status, browser sendImport (+ tests from WM)
migrations/0003_scoring.sql
apps/worker/src/
├── scoring/{contest-cache,map-batch,winners,finish,jobs,rescore-scan,usage,standings,contacts}.ts
├── scoring/store.ts                 # ImportStore for radio-kit imports (contacts, exclusions, credits)
├── http/routes/{imports,scoring,refdata,contacts}.ts
└── refdata/jobs.ts, registry.ts     # + `scoring` job; cron */5
apps/worker/test/                    # imports, finish, replace, jobs, rescore-*, quota, privacy-005, property
apps/worker/bench/                   # batch-cold, finish, job-step, busy-day, rescore-capacity
apps/web/src/upload/{preview.worker.ts,preview.ts}, src/pages/{Upload,MyContacts,NewContact}.tsx   # sending uses radio-kit's sendImport
tests/e2e/{upload,replace,custom-values,contacts}.spec.ts
scripts/scoring.ts, scripts/scoring/commands.ts (+ tests), scripts/make-test-log.ts
docs/decisions/0013-cron-every-five-minutes.md, 0014-winners-and-scoring-jobs.md
```

**Structure Decision**: scoring logic sits in `apps/worker/src/scoring`, close to D1. It is pure
where possible (winner merging and job state are plain functions, unit- and property-tested), so
the CLI rebuild reuses it in Node. The browser preview reuses the engine and kit directly.

## Phasing

1. **radio-kit `imports`:** port War Machines' tests, then extract.
2. **Migration 0003, then the scoring core:** the contest cache, map-batch and winner upsert;
   finish; the property test against a full rebuild.
3. **US1:** upload API, entry hooks and quota guard; the preview Worker and the upload page; e2e.
4. **US2:** scoring jobs, re-score scans, the cron cadence, changelog counts; the CLI rebuild.
5. **US3:** replace (exclusions and job), with the browser stepping the job.
6. **US4:** custom values and hand entry. **US5:** history and explanations.
7. **Polish:** benches into `docs/FREE_TIER_BUDGET.md`, privacy scan, traceability, docs and the
   full gate.

## Dependencies and hand-offs

- **003:** `rescore_requests` and `changelog_entries` are consumed and completed here. ADR-0009's
  partial items (FR-004, FR-018, FR-031, SC-001 of 003) become covered.
- **004:** `ensureEntry`, `markFirstUploadStmt`, `entrantContextFor` and `activeEntries`; FR-013,
  FR-018, FR-020, FR-028 and FR-030 of 004 become covered.
- **006:** reads `scores` and ranks with `rankBoard` (005 provides `standings()`); progress views.
- **007:** freezing and finalising; late logs and adjudication; retention.
- **009:** the generated wrangler config's cron `*/5 * * * *`; a CI token for the private radio-kit
  (the owner issues tokens).

## Complexity Tracking

No constitution violations to justify.
