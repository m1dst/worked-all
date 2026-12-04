# Specification Quality Checklist: War Machines on radio-kit

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-04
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

- **Validation iteration 1** (2026-12-04): every item passes, with no clarification markers.
- **Scope:** the War Machines half of 001 (radio-kit foundations). The owner picked it on
  2026-12-04, approving changes to the War Machines repository, which was read-only until then.
  001's War Machines tasks (T017, T026–T028, T054, T071, T074–T082) are this feature's work. T090
  (production adoption) and every push, tag, merge and deploy stay with the owner.
- **Names kept from the product:** ADIF, Cloudflare, Spec Kit, `ci:local`, ADR-0018 and the stage
  order are existing names or decisions, cited and not designed here.
- **Survey (2026-12-04)**: a read-only comparison of War Machines (`048f1ea`) with the kit
  (`8e5e1aa`) found five differences: callsigns, "RR73", the backup layout, the upload wire names
  and two error hints. They are listed in Edge Cases. FR-003a (War Machines' API unchanged) was
  added, and FR-006 now cites where the two accepted differences are recorded.
- **Analysis (2026-12-04)**: 6 findings, all applied.
  - **I1:** stages revert latest first, in FR-011, SC-005 and US4.
  - **I2:** the stage contents match the plan: random is in stage 1, the web plumbing in stage 2.
  - **I3:** T019 allows the D5 hint assertions.
  - **I4:** SC-002 covers tests that move with their code.
  - **C1:** T024 names the `setup` and `doctor` checks.
  - **A1:** T002 states how War Machines' Spec Kit steps are covered.

  The spec also no longer calls War Machines live (it isn't in production yet).
- **Defaults** (in Assumptions):
  - every kit difference is put to the owner. Accepted (2026-12-04):
    - the two recorded club decisions (special-event callsigns, "RR73");
    - the kit's backup layout (old backups unsupported; War Machines isn't in production yet);
    - the kit's import protocol (FR-003a);
    - the kit's generic hint wording.

    A difference found later keeps War Machines' behaviour until the owner decides;
  - checks run on this computer until the kit is released;
  - War Machines' own spec for this change is `011-adopt-radio-kit`, in its own repository.
- **Implementation (2026-12-04)**: T001–T030 done.
  - **Baseline** (War Machines `048f1ea`, `ci:local -- --skip-docker`): green.
  - **Commits** (local only): War Machines `011-adopt-radio-kit`: `0a1caa9` spec, `af494eb` and
    `2217101` stage 0, `ad3a9c6` stage 1, `7bcc063` stage 2, `20d0e82` stage 3, `cad174b` docs.
    radio-kit: `00434d4` characterisation, `c576a3f` browser-safe subpaths, `0c4201a` changelog.
  - **War Machines after stage 3**: unit 247, integration 65, scripts 84, e2e 14; lint, format,
    typecheck, build, migrations, portability and audit pass; `deploy:dry-run` succeeds. Unit
    went from 264 to 247 because 17 tests moved to the kit, where identical copies run.
  - **Rollback proof** (T025): stage 3, then 2, then 1 reverted in a throwaway worktree, with
    `ci:local` green after each; the worktree was removed. The rollback-note check passes with a
    draft PR body and fails without its Rollback section.
  - **Differences**: D1–D19 all put to the owner and accepted
    ([contracts/differences.md](../contracts/differences.md)); none open.
  - **SC-001**: `git grep -l "packages/adif-parser\|from './callsign\|lib/d1"` in War Machines finds
    only earlier specs and decision records (history), and `scripts/lib/d1.ts` with its users. That
    file is War Machines' statement builder over the kit's `openD1`, not a copy, so it stays.
  - **Kit**: 375 tests and typecheck pass. **Worked All gate**: typecheck, lint, build and
    `check:kit-link` pass; tests 1765 passed, 1 skipped; acceptance unchanged (AC2 and AC8 owner
    gaps; AC5 not run without a browser).
  - **001**: T017, T026–T028, T071, T074, T075, T077, T079 and T082 marked done (some superseded,
    with notes). Still open: T054 (kit-pin, an owner step with T059), T076 (no identity-clash check
    in the kit yet) and the identity rule in T080. T059, T073, T083/T084 and T090 stay with the
    owner.
- **Owner steps** (mirrored from War Machines' spec 011; checked 2026-12-04: nothing pushed, tagged
  or deployed):
  1. release the kit: `npm run release:check` in radio-kit, then tag `v0.1.0` and push the tag;
  2. point War Machines at `"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"`, `npm install`,
     with a read token for the private repository in CI's secrets;
  3. turn on `check:kit-pin` in War Machines' hosted CI;
  4. push `011-adopt-radio-kit`, open the PR with spec 011's Rollback section, and merge when green;
  5. deploy in a quiet week, away from a month's end or grace period;
  6. take a fresh backup straight after the deploy (D3);
  7. compare players, scores and leaderboards before and after (001 T090).
