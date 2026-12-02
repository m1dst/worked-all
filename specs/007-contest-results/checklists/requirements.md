# Specification Quality Checklist: Contest Lifecycle and Results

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

- Validation iteration 1 (2026-12-02): all items pass with no clarification markers. Decisions taken
  as defaults (listed in Assumptions), each open to `/speckit-clarify`:
  - segments close for uploads separately but the contest is judged and finalised once;
  - adjustments carry a public reason and an optional private note; the site warns when a public
    reason looks like it names another station;
  - participation certificates are private to the entrant; award certificates and verification
    are public;
  - "immutable" final results are kept by publishing corrections as new revisions, never rewriting
    a published one; deletion after final leaves published results unchanged (004, constitution V);
  - no email notifications; the organiser interface is the command line.
- A few platform terms appear because they are constitution-mandated constraints (the Free plan's
  CPU, query and daily allowances; "no requests to other sites"), not implementation choices.
- Scope boundaries: a web admin interface and wider organiser tooling are feature 008.

## Implementation evidence (T048), 2026-12-02

Quickstart against a fresh local database (migrations 0001–0005 on an empty scratch state;
`qs-2026`, a copy of WAE 2027 with its dates moved into 2026 so the real clock is past them; two
synthetic entrants with scores), using only `npm run results`:

| Scenario | Evidence | Result |
|---|---|---|
| 1. Lifecycle | `status`: "published … next open (overdue)"; `advance`: "published → open, open → closed, closed → judging"; freezes: `apps/worker/test/lifecycle/freeze.test.ts` | pass |
| 2. Adjustments | `adjust … points G0QSB overall 5`: "+5 points"; a public reason naming DL1ABC refused under `--yes` with the R14 warning; disallow and rebuild: `apps/worker/test/results/adjust.test.ts`, `rebuild-property.test.ts` | pass |
| 3. Awards and finalising | `awards`: "Overall Winner 1st: G0QSB (43)", the club awards "not awarded (no eligible entrant)"; `finalise --yes`: "revision 1: 2 table rows, 1 award place, 3 certificates. qs-2026 is final."; frozen against later changes: `results/frozen.test.ts` | pass |
| 4. Results page | `tests/e2e/results.spec.ts` (podiums, final table, every request on this site) | pass |
| 5. Certificates | `tests/e2e/results.spec.ts`: one A4 landscape PDF page, black on white in print; verification; "Your certificates" | pass |
| 6. Correction | `adjust … disqualify G0QSA` → "pending correction"; `correct --yes`: "overall: G0QSA removed … 1 certificate will be superseded … revision 2"; `adjustments --all`: published in revisions 1 and 2 | pass |

SC-005: the whole sequence above took 28 seconds of command time (plus reading the output); well
under 10 minutes with the command and its help alone.

## Full gate (T049), 2026-12-02: one open item

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 140 files, 843 tests pass. (The web tests' async wait was raised from 1 s to 5 s; the
  005 upload test had timed out twice under the parallel load of the full suite.)
- `npm run test:e2e`: 58 pass, 2 skipped (phone-only checks on the desktop project).
- `npm run build`: largest chunk 94.6 KB gzipped (budget 150 KB).
- `npm run bench:preview`: passes; radio-kit: 17 files, 275 tests pass, kit unchanged.
- `git status`: nothing under `data/private/`, no country file, logs, secrets or generated state.
- **Benches: open.** The 007 and 006 benches pass. Three CPU-time benches on the real country file
  (engine `map500x3`, its 20% regression check, and `refdatafor` cold load) fail by 0.3–1.3 ms
  while this machine is busy (CPU ≈ 40% from other work). With 007's engine change reverted they
  give the same times (workerd map500x3 4.8–5.25 ms), so this is load, not a regression. To re-run
  on an idle machine before closing T049.
