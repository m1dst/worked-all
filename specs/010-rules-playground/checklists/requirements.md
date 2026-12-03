# Specification Quality Checklist: Rules Playground

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-03
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Validation iteration 1 (2026-12-03): all items pass, with no clarification markers.
- JSON, ADIF and `npm run playground` appear because they are what organisers handle and type:
  the rules document's format (constitution III), the log format entrants already upload, and the
  command organisers run. They are the user interface here, not implementation choices.
- Decisions taken as defaults (in Assumptions), each open to `/speckit-clarify`:
  - The playground is public on the site (it reads only public data and runs in the visitor's
    browser); member lists need a sign-in, as elsewhere.
  - The draft is edited as JSON text; a form-based editor is out of scope.
  - Drafts persist only in the visitor's browser or in a share link; no server stores them.
  - Draft contests on the site are never offered as starting points.
- Scope boundaries:
  - Not a web admin: registering, publishing and amending stay 008's commands (WORKED_ALL_SPEC §1
    non-goals).
  - New engine primitives (§6's ★ ideas: Bingo, per-segment rules) are not in this feature.

## Implementation evidence (010 T033, T034; 2026-12-03)

Nothing touched a real Cloudflare account. The site-hosted playground ran on the e2e server
(local D1, the synthetic `cty-newer.dat`); the local one with `npm run playground`.

| Quickstart scenario | Evidence |
|---|---|
| 1 A preset, then a mistake (US1) | `tests/e2e/playground.spec.ts` (desktop and phone): WAE 2027 is "Valid" with its rules page; an award on a missing leaderboard gives "1 error" within 1.5 s, the issue button selects `"nope"` in the editor, and the rules page is marked out of date; fixing it gives "Valid" |
| 2 Score (US2) | Sample logs give standings equal to `expected.json` (`apps/web/src/pages/playground.test.tsx`); an entrant's explanation; a change re-scores without re-adding. The core equals all 15 fixtures' golden results and the 14 rules texts (`apps/web/src/playground/score.test.ts`), also in workerd |
| 3 Compare (US3) | Compared with the loaded version: tables with both ranks and totals, and "+ added" / "− removed" rules lines (jsdom and e2e) |
| 4 Keep and hand over (US4) | Reload restores the draft; a share link opens the same document in a new page; the downloaded `wae-2027.json` passes `npm run admin -- contest check` unchanged (e2e), as does a changed draft (`scripts/admin/playground-handover.test.ts`) |
| 5 Locally (US5) | A real `npm run playground -- --no-open --port 8797`: built the site, served `/playground` (200), refused a foreign Host (421), used `.cache/cty.dat` (VER20261130); server rules in `scripts/playground/server.node.test.ts` (drafts folder only, names, 256 KB, Origin, git-ignore check) |
| 6 Signed out (US6) | The members rule asks for a sign-in or typed members; with the samples' typed members the logs score; signed in, the lists are fetched (jsdom) |
| 7 Timing (SC-004) | The automated walk-through (preset → changed → scored → compared → downloaded → `contest check`) takes about 5 s in Chromium. A timed run by a person new to the engine is left to the owner (target under 15 minutes) |

**Full gate:**
- lint and typecheck clean;
- `npm test` 1,155 passed (176 files);
- e2e 71 passed, 3 skipped (8.8 min; 61 before plus the 10 playground tests);
- the build is within budget, with the main chunk at 95.0 KB gzipped (+0.4 KB; SC-006), the playground page 17.9 KB and its worker 28.7 KB;
- `check:migrations`, `check:portability` (775 files, with every new file counted), `check:kit-link` and `check:workflows` pass;
- `npm audit --audit-level=high` reports 0;
- `npm run deploy -- --dry-run` passes.

**SC-002:** 20,000 contacts in 5 logs against WAE 2027 scored in 250 ms in Node here; about 1.2 s on
a phone by 005's 5× factor (an estimate; check on a real phone when one is at hand).

**Found and fixed during the gate:** 009's `scripts/ops/checks.node.test.ts` seeded `workers.dev`
addresses literally. 009's gate ran while the file was untracked, so `check:portability` never saw
it, and CI would have failed. The test now builds them at run time.
