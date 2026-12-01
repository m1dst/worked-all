# Implementation Plan: Reference Data

**Branch**: `003-reference-data` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-reference-data/spec.md`

## Summary

Keep the data the rules engine scores against correct, current, private and traceable. A pure
package, `packages/refdata`, holds the logic: CSV reading and callsign validation, a pure and
idempotent membership-sync planner over dated periods, list snapshots at any revision, the
country-file change filters, and the shipped lists. The first Worker code in this repository,
`apps/worker`, adds the D1 schema (`migrations/0001_refdata.sql`), a D1 store, and one hourly
scheduled trigger that runs one bounded step per invocation: country-file check, parse, diff and
apply in stages (each ≤ 8 ms CPU), the daily membership sync, invited-club syncs and freezing at
upload close. Re-scoring is *requested* here and *done* by feature 005's scorer. An organiser CLI
(`npm run refdata`) exposes every operation over the club's D1 through the same store, bound with
wrangler's `getPlatformProxy` (parameterised SQL only). Four
shipped lists (88 counties, 49 squares, 20 parishes, 121 postcode areas) come from the club's own
scheme documents and a cited public list, and unblock 002 T081.

## Technical Context

**Language/Version**: TypeScript 5.9 strict, ES2023 (as 002)

**Primary Dependencies**: `@sdarc/radio-kit` (`ham`, `dxcc` incl. diff/update pulled forward from 001 T035/T036/T042/T043, `testing`, and a small `ops` helper that opens a D1 binding through `getPlatformProxy`); `@worked-all/rules-engine` (types, `RefData`). Dev: Vitest 4, `@cloudflare/vitest-plugin`, `fast-check`, `wrangler`, `tsx`. No new runtime dependencies

**Storage**: Cloudflare D1 (tables in [data-model.md](data-model.md)); shipped lists as committed JSON bundled into the Worker

**Testing**: Vitest unit and property tests (`packages/refdata`); Workers integration tests with Miniflare D1 and migrations; fault-injection with fake `fetch`; workerd CPU benchmarks per scheduled step

**Target Platform**: Cloudflare Workers (scheduled handler), Node via `tsx` (CLI), browsers (package only)

**Project Type**: library + Worker service + CLI

**Performance Goals**: each scheduled step ≤ 8 ms CPU in workerd with the real country file (parse 4.9 ms + compile 1.5 ms measured in Node); `refDataFor` ≤ 4 ms cold (compiled table load 3.3 ms), < 0.1 ms warm; sync of 1,000 rows ≤ 2 ms CPU

**Constraints**: Free plan (docs/FREE_TIER_BUDGET.md): 1 of the account's 5 cron triggers; ≤ 45 D1 queries per invocation; ≤ 10,000 rows written on a normal day (SC-006); rows ≤ 2 MB; nothing but callsigns and groups stored from membership sources (constitution VII); the real country file never committed

**Scale/Scope**: ≤ 5,000 members, ≤ 10 invited clubs, ≈15 country-file versions a year, ≈20 open contests

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | One Worker + D1; one cron trigger; one bounded step per invocation with workerd CPU gates; rows-written budget test; heavy fallback runs locally (R1, R2) | Pass |
| II. Portable | URLs and column names are installation secrets/vars; no club data committed; shipped lists are public scheme data any club can replace or ignore | Pass |
| III. Contests Are Data | No contest-specific code: contests declare policies (`referenceData`, `membershipAt`) the engine already models | Pass |
| IV. Deterministic | Snapshots at recorded revisions; pure, idempotent sync planner (property-tested); engine untouched | Pass |
| V. Frozen / Reproducible | Every applied version recorded per contest; freeze at upload close; reproducibility test (SC-004); versions in use never deleted | Pass |
| VI. Shared Foundations | Country diff/update and the D1 binding helper are implemented **in radio-kit** (diff/update pulled forward from 001), not copied; CSV reading stays product-side (generic but trivial; moved out of the importer so there is one copy) | Pass |
| VII. Privacy and security | All SQL parameterised (Worker and CLI share one prepared-statement store, R14); only callsigns/groups stored; sheet discarded in memory; URL a secret; logs carry counts only; lists readable only by signed-in entrants (FR-019) | Pass |
| VIII. Test-first, history | Tests before code per module; full shipped lists make every historical preset score with real lists (002 T081); the final gate includes a Worker production build | Pass |
| IX. Accessible | No UI in this feature (pages in 006) | n/a |

No violations. Re-check after Phase 1: unchanged (design adds no services, no committed secrets, no
contest-specific code). Re-checked after `/speckit-analyze` (2026-12-01): the CLI's database access
was changed from War Machines' literal-SQL adapter to the shared prepared-statement store (VII), and
shipped lists keep their earlier versions (V).

## Project Structure

### Documentation (this feature)

```text
specs/003-reference-data/
├── plan.md
├── research.md          # R1–R15
├── data-model.md        # D1 tables, pure types
├── quickstart.md
├── contracts/
│   ├── refdata-api.md   # package + Worker services + HTTP (004/006)
│   ├── cli.md           # npm run refdata
│   ├── scheduled-jobs.md
│   └── shipped-lists.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/refdata/                 # pure: csv, callsigns, sync planner, snapshots, country filters, shipped lists
├── src/{csv,callsigns,sync,snapshot,country,shipped,index}.ts
└── test/{unit,property}/
contests/lists/*.json             # shipped lists (worked-all/list@1)
contests/schema/list@1.schema.json
apps/worker/                      # first Worker code: scheduled handler only (HTTP arrives in 004–006)
├── src/{index,env}.ts
├── src/refdata/{d1-store,jobs,country-stages,sync-job,contest-policy}.ts
├── test/                         # Workers integration (Miniflare D1, migrations, fake fetch)
├── bench/scheduled.bench-test.ts # ≤ 8 ms per step
└── wrangler.test.jsonc           # test-only config, no real ids
migrations/0001_refdata.sql
scripts/refdata.ts                # organiser CLI (contracts/cli.md)
../radio-kit/src/dxcc/{diff,update}.ts           # 001 T035/T036/T042/T043, local kit
../radio-kit/src/ops/d1-binding.ts               # openD1() via getPlatformProxy (local or remote)
```

**Structure Decision**: follow War Machines' layout (`apps/worker`, root `migrations/`) so feature
009 can reuse the kit's setup/deploy tooling unchanged; keep logic pure in `packages/refdata` so it
is testable in Node and usable by the CLI and the browser.

## Phasing

1. radio-kit pull-forwards (dxcc diff/update with their 001 tests) and the D1 binding helper.
2. `packages/refdata` pure logic, test-first; shipped lists and their schema; 002 T081 fixtures.
3. Migration and D1 store; Worker scheduled jobs (country stages, syncs, freeze, prune) with
   fault-injection and CPU gates.
4. Contest policy, `refDataFor`, reproducibility test; rescore requests (consumed by 005).
5. Organiser CLI; quickstart run; traceability.

## Dependencies and hand-offs

- **005** consumes `rescore_requests` and re-maps affected contacts; FR-004/FR-018 complete there.
- **004/006** implement the HTTP endpoints in `contracts/refdata-api.md` (FR-019 access rules).
- **007/008** call `registerContest`, set `status`, show `changelog_entries`, and fold the CLI in.
- **009** sets the secrets and vars in `contracts/scheduled-jobs.md` and deploys the trigger.

## Complexity Tracking

No constitution violations to justify.
