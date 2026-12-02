# Specification Quality Checklist: Entrants and Entry

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-02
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

- Validation iteration 1 (2026-12-02): all items passed except two clarification markers: how
  short-wave listeners become eligible under a list-based entry rule (003 lists hold callsigns
  only), and which entrant-facing pages this feature delivers.
- Validation iteration 2 (2026-12-02): both resolved by the product owner.
  - SWL support is withdrawn from contests. This is recorded as decision D12 in
    WORKED_ALL_SPEC.md and supersedes the SWL part of D2. US5 (SWL entrants) was replaced by the
    removal requirements FR-024 and FR-025, and SC-012 confirms that preset scores are unchanged.
  - The full styled pages are delivered now. This adds US3 (site frame and theme) and FR-036 to
    FR-040, plus SC-011 for accessibility; feature 006 builds on the frame.
  - All items pass.
- References to radio-kit's shared auth, War Machines' ADR-0004 and ADR-0018, Cloudflare Turnstile
  and `docs/FREE_TIER_BUDGET.md` name dependencies, the constitution's mandated shared code and
  the project's budget document. They are not implementation choices. Cookie properties and key
  entropy restate constitution VII. WCAG 2.2 AA and CSS-pixel widths are the constitution's
  measurable accessibility standard (IX).
- FR-024 changes the rules vocabulary from feature 002. Constitution III requires such a change to
  be generic, recorded in an ADR and covered by tests. The plan decides how the schema version is
  handled; nothing has been deployed yet.
- The scope boundaries with later features:
  - Feature 005 owns uploads, contacts, re-scoring and the operator credit for club calls.
  - Feature 006 owns the home page, contest pages, leaderboards and progress views.
  - Feature 007 owns retention and finalisation.
  - Feature 008 owns the complete organiser CLI.

## Implementation evidence (T084, T085; 2026-12-02)

Every scenario in [quickstart.md](../quickstart.md) was run against a fresh local database:

- **CLI scenarios** (`npm run dev -- --setup-only`, then the CLIs with
  `--config wrangler.dev.generated.jsonc`):
  - `contest register wae-2027 --status open` registered the contest;
  - `registration show` reported `lists` and the club name;
  - `registration mode open` changed it;
  - `allowlist add MOIEP` was refused with the letter-O hint (exit 1);
  - a command without `--reason` exited 2.
- **Site scenarios** (1–9) are the Playwright suite, run against a fresh database on each run
  (`npm run test:e2e`, 19 passed, desktop and 360 px phone):
  - register, sign in elsewhere and sign out everywhere;
  - a member enters WAE 2027 and a non-member is refused in the rules page's words;
  - recovery through the CLI and `/recover`;
  - account download and deletion (callsign reserved);
  - keyboard-only journeys;
  - axe in light and dark (no serious or critical violations);
  - no overflow at 320 px;
  - CSP and same-origin requests;
  - the WAE 2027 dress rehearsal (each scripted journey well under 2 minutes).
- **Not done here:** the manual register-and-enter walk-through on a real phone (SC-001's "without
  help") needs a person and a phone. The organiser should do it before the first live contest.

Gate (T085):

| Check | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run lint` | clean |
| `npm test` | 82 files, 623 tests passed |
| `npm run build` | site JS 75.8 KB gzipped (≤ 150 KB); Worker 208 KiB, 51 KiB gzipped |
| `npm run test:e2e` | 19 passed |
| radio-kit `vitest run` | 15 files, 259 tests passed |
| radio-kit `tsc` | clean |
| Benches | 004's endpoint bench passes (0.37–0.70 ms CPU, ≤ 10 queries) |

Two benches outside 004 still fail when the machine is busy:

- 003's cold country-table load measured 4.2 ms against a 4 ms budget (radio-kit 001 T045).
- 002's engine regression check fails under load (see 002 SC-003).

No forbidden files are pending in either repository, and War Machines is unchanged.
