# Implementation Plan: Go-Live Readiness

**Branch**: `013-go-live-readiness` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/013-go-live-readiness/spec.md`

## Summary

Four pieces make the first real launch (WAE 2027, opening 1 January 2027) a checked, rehearsed
operation that waits for the owner at every outward step:

1. **Launch check** (`npm run launch-check`). It is read only, and it composes checks that already
   exist (009 doctor's Cloudflare, site and secret checks; 008 status's country file, lists,
   contests and backups) with a few new ones:
   - the first contest's state against the date;
   - the backup's age (7 days);
   - the recovery bookmark;
   - the custom domain;
   - the GitHub secrets, by name.

   Each line is ✓, ✗ or !, with a fix. The exit code is 1 when anything blocks.
2. **Season rehearsal** (`npm run rehearse`). A Playwright run with its own config and its own
   fresh local installation. It drives WAE 2027 from install to a restored backup through the real
   CLIs, the site and the server test clock, and writes a step report.
3. **radio-kit 0.1.0** (in `../radio-kit`, local commits only):
   - the version and changelog;
   - `npm run release:check`.

   Worked All gains `npm run kit:switch -- --tag v0.1.0`. It resolves the tag, rewrites the
   dependency, installs, and restores both files on any failure. It is proved against a local bare
   repository standing in for GitHub.
4. **Launch runbook** (`docs/LAUNCH.md`): dated owner steps, with a test that checks the
   commands, approvals and OPERATIONS follow-ups.

No Worker, engine, schema or migration changes.

## Technical Context

**Language/Version**: TypeScript 5.x on Node 22.12+ (scripts), as 008 and 009

**Primary Dependencies**:
- existing: `@sdarc/radio-kit/ops` (wrangler runner, `openD1`, `secretNames`, `findD1`, git
  helpers), Wrangler 4, Playwright, tsx;
- new: none.

**Storage**:
- reads only: D1 (local or remote), the `.wa/installation.json` manifest, the backups folder;
- the rehearsal writes only its own `.wrangler/rehearsal-state-*` and `test-results/rehearsal/`.

**Testing**:
- Vitest `admin-node` for the launch check, the kit switch and the runbook test, using
  `fake-account.ts` and a read-only D1 wrapper;
- Playwright (`playwright.rehearsal.config.ts`) for the rehearsal;
- radio-kit's own Vitest for its release check.

**Target Platform**: The organiser's computer (Windows, macOS, Linux) and GitHub Actions

**Project Type**: Tooling and documentation around an existing web service

**Performance Goals**:
- the rehearsal finishes in under 10 minutes (SC-002);
- the launch check finishes in under a minute against a real account.

**Constraints**:
- FR-010: nothing outward without the owner (009 FR-020);
- tokens and secret values are never read, written or logged;
- synthetic data only;
- Free plan unaffected, because the check reads: one D1 batch plus metadata calls.

**Scale/Scope**:
- about 14 launch conditions;
- 12 rehearsal steps;
- 1 release;
- about 15 runbook steps.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Assessment |
|---|---|
| I. Free-Tier First | Pass. No runtime change. The check costs one read batch and a few metadata calls. |
| II. Portable, Club-Owned | Pass. The check, rehearsal and switch work for any club's installation. SDARC's values (the domain, WAE 2027) are arguments or defaults. The portability scan stays clean. |
| III. Contests Are Data | Pass. No engine or preset changes. The expected contest is named by `--contest`. |
| IV. Server-Authoritative Scoring | Pass. The rehearsal checks results against a full rebuild. |
| V. Results Reproducible | Pass. The rehearsal proves that a restored backup reproduces results and certificates exactly. |
| VI. Shared Foundations, One Copy | Pass, and it *closes* the recorded exception: the kit gets a version (0.1.0), and Worked All gets a tested path to the tag. Only generic pieces (none needed beyond the release check) live in the kit. The launch check stays in Worked All. |
| VII. Security and Privacy | Pass. Secrets and tokens are names only. The token reaches git through environment configuration, never argv, files or logs. The rehearsal uses synthetic callsigns. |
| VIII. Test-First | Pass. Each launch condition has a failing-first test, and the runbook and switch have tests. |
| IX. Accessible | Not affected. The rehearsal reuses the site's existing accessible paths. |
| Workflow gates | One CI change: the e2e job also runs `npm run rehearse`, so `check:workflows` rules are extended, not weakened. No migrations, so no rollback note. |

No violations. Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/013-go-live-readiness/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── cli.md           # launch-check, rehearse, kit:switch, release:check, LAUNCH.md format
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
scripts/
├── launch-check.ts                 # entry point (npm run launch-check)
├── ops/
│   ├── launch-checks.ts            # the conditions; reuses doctor-checks and admin status
│   ├── launch-check.node.test.ts   # passes prepared; each condition broken in turn; read only
│   ├── doctor-checks.ts            # exports its Cloudflare, site and secret checks for reuse (no behaviour change)
│   ├── switch-kit.ts               # npm run kit:switch
│   ├── switch-kit.node.test.ts     # bare-repo stand-in: missing tag refused, rewrite and restore
│   └── launch-runbook.node.test.ts # docs/LAUNCH.md: commands exist, fields, approvals, follow-ups, dates
├── admin/status.ts                 # exports the list-count and settings reads for reuse (no behaviour change)
tests/rehearsal/
├── season.spec.ts                  # the twelve steps, serial
└── report.ts                       # step recorder → test-results/rehearsal/report.{md,json}
playwright.rehearsal.config.ts      # own web server (port 8790, own state folder)
docs/
├── LAUNCH.md                       # the owner's dated runbook
├── OPERATIONS.md                   # follow-ups point to LAUNCH.md
└── TRACEABILITY.md                 # 013 section
.github/workflows/ci.yml            # e2e job also runs npm run rehearse
package.json                        # launch-check, rehearse, kit:switch scripts

../radio-kit/ (local commits only)
├── package.json                    # 0.1.0, "release:check" script
├── CHANGELOG.md                    # "## 0.1.0 — <date>" from Unreleased
├── scripts/release-check.ts
└── test/release-check.test.ts
```

**Structure Decision**: Everything is tooling in `scripts/ops` (alongside 009's doctor, setup and
deploy, sharing `OpsContext` and the fake account) plus a separate Playwright config for the
rehearsal. A separate config keeps the rehearsal's state away from the shared e2e state that
bit 011. The kit work stays in its own repository.

## Complexity Tracking

None.
