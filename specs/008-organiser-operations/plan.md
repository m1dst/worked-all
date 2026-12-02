# Implementation Plan: Organiser Operations

**Branch**: `008-organiser-operations` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-organiser-operations/spec.md`

## Summary

The organiser's tooling, joined up and completed:
- **Front door:** `npm run admin` runs the six existing commands in-process (each runner exports
  `main(argv)`) and adds a read-only `status` overview (research R1–R3).
- **Contests:** `contest new` moves a preset by whole years into a git-ignored
  `data/private/contests/` file (installation data, constitution II); `check`, `rules`, `draft` and
  `publish` complete the path to a published contest (R4).
- **Preview:** scores a rules document locally against ADIF files or the entrants' stored contacts
  with the 005–007 pipeline, writing nothing. A preview of current rules equals the live board (R5).
- **Amendments:** validated against the contest's status, shown as a diff with projected standings,
  applied in one audited batch with a public changelog entry and the amendment record. Every
  entry, withdrawn included, is re-scored by jobs, and the rules page lists amendments (R6;
  constitution V).
- **Backup and restore:** move into radio-kit `ops`, product-neutral (manifest, encryption, guarded
  restore with foreign-key drop order, "newer site" judged by migrations, recovery instructions on
  a part-way failure). Worked All uses them with private backup files, warning on unencrypted live
  backups (R7).
- **Runbook:** `docs/OPERATIONS.md` (R9).

## Technical Context

**Language/Version**: TypeScript 5.9 strict (Node 22 for the CLI)

**Primary Dependencies**:
- `@worked-all/rules-engine`: validation, rules text, mapping, reducing and award explanations.
- `@sdarc/radio-kit`: `ops` (`openD1`, and new backup, restore and crypto), `adif` and `ham`.
- Wrangler (`d1 export`, `d1 execute`, `d1 migrations apply`).
- Node's `crypto` (scrypt, AES-256-GCM). No new runtime dependencies.

**Storage**: D1 migration 0006 adds `contest_amendments`. Backups are local files under
`data/private/backups/`; new club contests under `data/private/contests/` (both git-ignored).

**Testing**:
- Vitest:
  - Worker integration for amendments, rules page and status queries;
  - command tests over the test D1 (delegation, status, new/check/preview/amend, a read-only guard);
  - radio-kit unit and integration tests for backup, restore and crypto, with a fake Wrangler
    runner plus one local round trip.
- Playwright: the rules page's amendment, and a restored database served.

**Target Platform**: Node (organiser's computer); Cloudflare Workers for the rules page and
re-scoring

**Project Type**: CLI and library (radio-kit), plus a small Worker change

**Performance Goals**:
- `status` about 10 queries.
- A preview of 100,000 stored contacts reads them once, in pages.
- A backup of a season under 2 minutes, reading under 10% of the daily allowance.
- An amendment is one batch plus normal re-scoring.

**Constraints**:
- Constitution I: previews, amendment projections, backups and restores run in local Node.
- Constitution II: no new services or secrets.
- Constitution V: amendments audited with both hashes and a public changelog.
- Constitution VI: backup and restore in the kit, one copy.
- Constitution VII: backups hold personal data, so they stay in `data/private/` (git-ignored, checked)
  and encryption is offered; manifests hold none.
- War Machines read only; radio-kit committed locally, not pushed.

**Scale/Scope**: ≤ 200 entrants, ≤ 20 contests, about 100,000 contacts a season

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | Heavy work runs in the organiser's command. Status is about 10 queries. A remote backup reads the database once (under 7% of a day). Restore warns when its writes exceed the day's remaining allowance. An amendment is one batch plus bounded jobs | Pass |
| II. Portable | Uses the installation's wrangler config. Backups and a club's new contests go to git-ignored local folders (contests are installation data, not committed; only the historical presets are). No new services, secrets or accounts. Restore is guarded by a typed name | Pass |
| III. Contests Are Data | `contest new` and amendments work on rules documents. The diff and preview use the engine; no contest-specific code | Pass |
| IV. Deterministic | Previews use the same pipeline as scoring; the stored preview of current rules equals the board. Amendments re-score through 005, and a rebuild agrees | Pass |
| V. Frozen / Reproducible | Amendments are allowed in published, open or closed contests only, through an audited command recording the reason and both hashes (plus the old document), with a public changelog entry on the rules page; results re-scored. A frozen contest's uploads-close time can't change. Judging and final are refused | Pass |
| VI. Shared Foundations | Backup, restore and crypto move into radio-kit `ops`, product-neutral; Worked All adopts them. War Machines keeps its copy until its owner adopts the kit's (a documented, temporary duplicate outside this repository, a follow-up in the runbook). Using the kit before a tagged release is a recorded exception (see Complexity Tracking) | Pass, with a recorded exception |
| VII. Privacy and security | Backup files only in a git-ignored private folder (checked); optional AES-256-GCM with scrypt, with a warning on every unencrypted live backup; passphrases never stored; manifests without personal data; restore guarded by a typed name and a pre-restore backup | Pass |
| VIII. Test-first | Tests before code for every command and kit function; the rebuild agreement test after amendments | Pass |
| IX. Accessible | The only page change (amendments on the rules page) is covered by the existing axe and keyboard checks | Pass |

No unjustified violations. **Re-check after Phase 1:** still passing. **Re-check after
/speckit-analyze:**
- II now writes new contests to a git-ignored folder; they were committed before.
- VI's unreleased-kit exception is recorded below.

## Project Structure

### Documentation (this feature)

```text
specs/008-organiser-operations/
├── plan.md
├── research.md          # R1–R9
├── data-model.md
├── quickstart.md
├── contracts/
│   └── cli.md
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
radio-kit (L:\Projects\Radio\SDARC\radio-kit, local commits)
  src/ops/{backup,restore,backup-crypto,drop-order,wrangler-runner}.ts (+ tests); src/ops/index.ts exports

Worked All
  migrations/0006_amendments.sql
  apps/worker/src/contests/amend.ts                # validate, diff summary, apply statements
  apps/worker/src/public/contest.ts                # rulesView passes amendments to renderRules
  scripts/{contest,refdata,entrants,scoring,archive,results}.ts   # export main(argv); isMain guard
  scripts/admin.ts, scripts/admin/{args,help,status,contest-new,preview,amend,backup,restore}.ts (+ tests)
  scripts/lib/is-main.ts
  package.json: admin, backup, restore scripts
  docs/OPERATIONS.md; README; TRACEABILITY
```

**Structure Decision**:
- The amendment's validation, diff and statements live in the Worker's source (`contests/amend.ts`),
  pure where possible, so they're testable over the test D1, like 007's `results/` modules.
- The command orchestrates.
- Previews live in `scripts/admin/preview.ts` because they only ever run locally.

## Phasing

1. **Foundation:**
   - migration 0006;
   - runners export `main(argv)`;
   - `admin` dispatch and help;
   - the shared argument parser.
2. **US1:** `status`.
3. **US2:** `contest new`, `check`, `rules`, `draft` and `publish`.
4. **US3:** preview (logs and stored), with the read-only guard.
5. **US4:** amendments (validation, diff, projection, apply, rules page).
6. **US5:** radio-kit backup, restore and crypto (test-first, local commits), then Worked All's
   `backup` and `restore`.
7. **US6:** the runbook.
8. **Polish:**
   - the privacy check (no files in version control);
   - e2e (rules page amendment, restored database served);
   - docs and TRACEABILITY;
   - the quickstart and the full gate (including 007's open T049 benches on an idle machine).

## Dependencies and hand-offs

- **002:** `validateContest`, `renderRules` (changelog), `rulesViewToMarkdown`, and the mapping,
  reducing, ranking and award functions.
- **003:** `registerContest` (policy), the contest store, the changelog and audit.
- **004:** entrants commands (delegated), `buildContext`.
- **005:** `engineQsoOf`, `mapForContest`, `reduceAll`, `createJobsStmts`, rebuild, and usage
  counters.
- **006:** `bumpScoresStmt`, rules cache, `rankScores`.
- **007:** `adjust()`, `explainAwards`, `nextTransition`, results commands (delegated).
- **009:** setup, deploy and CI build on the same kit `ops` module.

## Complexity Tracking

| Deviation | Why | Simpler alternative rejected because |
|---|---|---|
| VI: Worked All uses radio-kit's backup and restore before the kit has a tagged release (`file:` link, local commits) | The kit repository is private and the owner decided to keep the `file:` link until the first tag (memory: radio-kit-repo-private). Pushing, tagging and releasing need the owner's approval | Copying the code into Worked All would break VI's "one copy" outright; waiting for a release would block US5. When the first tag exists, Worked All pins it |
