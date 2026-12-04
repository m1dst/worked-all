# Implementation Plan: War Machines on radio-kit

**Branch**: `017-war-machines-on-kit` (Worked All records); War Machines' work goes on a local War Machines branch, `011-adopt-radio-kit` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/017-war-machines-on-kit/spec.md`

## Summary

War Machines drops its own copies of the shared foundations and uses radio-kit, linked as
`file:../radio-kit` until the owner releases the kit.

**Stage 0: characterise, and open War Machines' own spec.**
- Snapshot War Machines' current output for:
  - its edge-case log;
  - 200 synthetic callsigns;
  - PRNG sequences, and a fleet from a fixed seed;
  - its tools' dry-run outputs.
- Copy the log and callsign snapshots into the kit's tests (research R4).
- Write War Machines' spec `011-adopt-radio-kit`, through its own process, with a Rollback section
  and the owner steps.

**The three stages,** each its own War Machines commit or commits, reverted latest first (R8):
1. **Log reading.**
   - `@war-machines/adif-parser` is deleted.
   - `@war-machines/shared` re-exports the kit's `ham` beside its game-only code (R2).
   - `game-engine` re-exports the kit's `random`.
   - Two accepted differences apply: special-event callsigns, and "RR73" (R3).
2. **Sign-in, the web service and uploads.**
   - The Worker runs on the kit's `http` (`createApiHandler`, `defineErrorCodes`) and `auth`
     (`createAuth(WAR_MACHINES_IDENTITY, policy)`).
   - `POST /imports` becomes the kit's `handleImportBatch` with a War Machines `ImportStore`. The
     wire format is the kit's: `scopes`, `{ index, code }`, no `results[]` (R6).
   - The upload page uses the kit's `sendImport`, then reads the new scores from
     `GET /me/games/:id`.
   - The web `api`, `router`, `rememberedKey` and `KeyDialog` come from the kit (R5).
3. **The organiser's tools.**
   - War Machines' scripts keep their flow but use the kit's `ops` blocks.
   - `lib/d1.ts` becomes `openD1`.
   - Backups use the kit's layout, with magic `WMBAK2`. Old backups are unsupported, by the owner's
     choice (R7).

**Checks.** War Machines' full checks (`npm run ci:local`) run after every stage. The kit's tests
and Worked All's full gate run after any kit commit. Nothing is pushed, tagged, merged or deployed.

## Technical Context

**Language/Version**: TypeScript 5.9, Node 22.12+ (both repositories); React 19; the Worker on
workerd.

**Primary Dependencies**:
- `@sdarc/radio-kit` (local, untagged), its subpaths `ham`, `adif`, `random`, `http`, `auth`,
  `imports`, `web` and `ops`;
- otherwise War Machines' existing dependencies;
- no new package. wrangler is ^4.168 in War Machines and ^4.170 in the kit (the kit's peer range
  is `>=4`, so War Machines' version satisfies it).

**Storage**: no change. No migration in either repository. The `imports` columns keep their names
(`replace_games_json`); only the wire names change.

**Testing**:
- War Machines: Vitest projects `shared`, `game-engine`, `adif-parser` (removed with its package;
  its tests move to the kit's characterisation), `scripts`, `web` and `worker`; Playwright e2e; and
  `npm run ci:local`, which mirrors its hosted CI.
- The kit: `npm test` (projects `pure`, `ops`, `workers`, `web`).
- Worked All: its full gate.

**Target Platform**: War Machines' Worker, its browser app, and its Node tooling (Windows locally).

**Project Type**: a cross-repository migration: three local repositories (War Machines, radio-kit,
Worked All).

**Performance Goals**: no change in War Machines' measured budgets. Upload batches stay 500 records
and 40 batches, and the per-batch work is the same.

**Constraints**:
- no push, tag, merge or deploy (FR-014);
- synthetic data only (FR-017);
- each stage reverted alone, latest first (FR-011);
- any new difference stops for the owner (FR-006);
- War Machines' constitution governs its repository.

**Scale/Scope**:
- about 55 War Machines files import `@war-machines/shared`, unchanged thanks to the re-export;
- 4 ADIF callers, 3 PRNG callers;
- 9 Worker files on `http`, 8 on `auth`;
- up to 23 web files across `router`, `api`, `rememberedKey`, `KeyDialog` and `sendImport` (some use several);
- up to 39 script imports of the ops helpers (some files import several).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Worked All's constitution:**

| Principle | How this plan complies | Status |
|---|---|---|
| I. Free-tier first | War Machines' request paths do the same work. The kit claims the import row first, which removes a failure mode without adding queries. | ✓ |
| II. Portable, club-owned | War Machines' product settings stay in War Machines. The kit carries no War Machines installation data. | ✓ |
| III. Contests are data | Not affected: no Worked All contest or engine change. | ✓ |
| IV. Deterministic scoring | PRNG sequences and fleets are characterised and must match. War Machines' replay tests run unchanged. | ✓ |
| V. Frozen rules, reproducible results | Completed War Machines games aren't touched. Accepted differences apply from the switch onwards. | ✓ |
| VI. Shared foundations | The point of the feature: one copy of each foundation. | ✓ |
| VII. Privacy minimisation | Characterisation uses synthetic logs, callsigns and keys. No backup or log of a real player is copied, and nothing leaves the machine. | ✓ |
| VIII. Test-first, verified | Characterisation snapshots come before any move, and War Machines' full CI is the regression suite. | ✓ |
| IX. Accessible | The kit's `KeyDialog` keeps War Machines' focus and labelling (it gains focus handling). War Machines' axe e2e checks run every stage. | ✓ |

**War Machines' constitution (1.2.0), for its repository:**

| Rule | How this plan complies | Status |
|---|---|---|
| Spec Kit workflow; artifacts reflect the code | War Machines' spec `011-adopt-radio-kit` (spec, plan, tasks), kept in step. This Worked All plan is the cross-repository plan of record. | ✓ |
| ADRs for changed decisions | ADR-0020 (adopt radio-kit; the import wire format on the kit's protocol) supersedes ADR-0011's wire format. ADR-0009 (minimal dependencies) is satisfied: one dependency replaces three internal packages' code. | ✓ |
| API versioned under `/api/v1/`, typed contracts, stable error codes | Error codes are unchanged. The import contract changes within v1, by the owner's decision: War Machines isn't in production, and its own page is the only client, shipped in the same deploy. Recorded in ADR-0020 and the new contract. | ✓ (justified: Complexity Tracking) |
| Migrations forward-only, with rollback | No migration. | ✓ |
| Infrastructure or CI changes need review and a rollback path | Stage 3 changes the tooling. It is reviewed by the owner before merge; rollback is reverting stage 3. | ✓ |
| No production deploy without the owner | Nothing deploys (FR-014). | ✓ |

**Re-check after Phase 1:** unchanged, all ✓.

## Project Structure

### Documentation (this feature)

```text
specs/017-war-machines-on-kit/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── import-api.md          # War Machines' /api/v1 import contract on the kit's protocol
│   ├── characterisation.md    # what is snapshotted, where, and how it is compared
│   └── differences.md         # every kit/War Machines difference and the owner's decision
└── tasks.md                   # /speckit-tasks
```

### Source code (three repositories)

```text
L:\Projects\Radio\SDARC\WarMachines  (local branch 011-adopt-radio-kit)
  package.json                         # "@sdarc/radio-kit": "file:../radio-kit"
  vitest.config.ts, apps/*/vite(st).config.ts   # server.fs.allow the kit
  specs/011-adopt-radio-kit/           # its own spec, plan, tasks; Rollback; owner steps
  docs/decisions/0020-adopt-radio-kit.md
  docs/TRACEABILITY.md
  scripts/characterise-shared.ts, scripts/test/__characterisation__/
  scripts/test/characterise-ops.test.ts
  packages/adif-parser/                # deleted (stage 1)
  packages/shared/src/                 # callsign, bands, time, locator, hash, generic qso: deleted;
                                       # index.ts re-exports the kit's ham; errors.ts defineErrorCodes
  packages/game-engine/src/prng.ts     # deleted; index re-exports the kit's random
  apps/worker/src/{index.ts,http/,auth/,routes/auth.ts,routes/imports.ts,identity.ts}   # stage 2
  apps/web/src/lib/{api.ts,router.tsx,remembered-key.ts}, components/{KeyDialog,RememberKey}.tsx,
    features/upload/UploadFlow.tsx      # stage 2
  scripts/lib/{wrangler,cloudflare,git,smoke,manifest,backup-crypto,d1}.ts   # deleted (stage 3)
  scripts/{setup,deploy,doctor,backup,restore,check-*}.ts                   # on the kit (stage 3)

L:\Projects\Radio\SDARC\radio-kit  (local commits)
  test/fixtures/characterisation/war-machines-048f1ea/
  src/ham/war-machines-characterisation.test.ts (and adif, random)
  src/auth/identities.ts               # doc note on the backup magic, if needed (R9)

L:\Projects\Radio\SDARC\WorkedAll
  specs/001-radio-kit-foundations/tasks.md   # War Machines tasks marked; owner steps left open
  docs/TRACEABILITY.md                       # 017 section
```

**Structure Decision:**
- **The plan of record lives in Worked All**, as this workflow's feature. War Machines gets its own
  spec in its own `specs/`, so its constitution's process is followed in its repository too.
- **The move uses re-exports where they spare churn** (R2), and deletes every moved implementation.

## Complexity Tracking

| Deviation | Why needed | Simpler alternative rejected because |
|---|---|---|
| War Machines' import contract changes within `/api/v1` | The owner chose the kit's protocol (spec Clarifications); a second version would keep two wire formats alive | A `/api/v2` with v1 kept: War Machines isn't in production, has one client shipped in the same deploy, and keeping v1 would keep the adapter the owner declined |
| War Machines' checks run locally, not on GitHub | The kit is private and untagged, so hosted CI can't install it | Pushing the branch, or vendoring the kit: the first is an owner step, and the second defeats the feature |
