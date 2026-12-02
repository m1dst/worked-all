# Specification Quality Checklist: Public Site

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
  - public entrant pages show credits-level progress (entities and dimensions worked), never
    contacts, worked callsigns or times; activity names entities, not worked stations;
  - movement is against a weekly snapshot (8 kept);
  - archived past schemes are published standings tables, shown as published, loaded from
    `data/private/` by an organiser command (owner's decision 2026-12-02); removal of a person on
    request is the only edit;
  - the site stays a single-page app with 004's noscript notice unless the plan finds
    server-rendered public pages fit the Free plan better.
- A few platform terms appear because they are constitution-mandated constraints or the project's
  budget document (the Free plan's CPU, query and daily allowances; "no requests to other sites"),
  not implementation choices.
- Scope boundaries: final results, certificates, adjustments and awards are feature 007; the
  organiser CLI beyond the archive import is feature 008.
- Archive content depends on the owner supplying the original results pages' URLs; the feature can
  be built and tested with synthetic archive files before then.

## Implementation evidence (T039, T040), 2026-12-02

Quickstart scenarios, run against a fresh local database (migrations 0001–0004 applied to an empty
scratch state) and through the e2e suite's fresh server:

| Scenario | Evidence | Result |
|---|---|---|
| 1. Leaderboard: ranks, breakdown, search; a withdrawal disappears | `tests/e2e/public.spec.ts` (search "1 of N entrants"; `entries withdraw` then a fresh browser no longer lists the entrant); `apps/worker/test/public/boards.test.ts` | pass |
| 2. Movement after a snapshot | `npm run scoring -- snapshot --contest wae-2027` and `snapshot` on the fresh database ("Weekly snapshot taken for 1 contest(s)"); `apps/worker/test/public/snapshot.test.ts` (up, down, same, new) | pass |
| 3. Home and contest tabs: countdown, top five, activity, rules equal `renderRules`, changelog | `apps/worker/test/public/home-contest.test.ts`; `apps/web/src/pages/home-contest.test.tsx`; e2e home → leaderboard | pass |
| 4. Entrant page: score card, grid, map, no contact data; own page adds "What you need next" | `tests/e2e/public.spec.ts` (visitor sees grid and map, not "What you need next"); `apps/worker/test/public/entrant.test.ts`; `apps/worker/test/privacy-006.test.ts` | pass |
| 5. Hall of Fame: bad file refused; import; rows equal the file; remove-row | `npm run archive -- validate …/bad.json`: 5 located problems, exit 1, nothing stored. `import …/wac-2015.json`: "Imported … 2 table(s), 12 row(s)"; again: "Replaced …". `remove-row wac-2015 1 M0ZAA`: removed, `show` lists the other rows. Audit trail: `archive.import` ×2, `archive.remove-row`. `delete`: "Deleted wac-2015". `tests/e2e/hall-of-fame.spec.ts` | pass |
| 6. Help: sections and in-page links | `apps/web/src/pages/hall-of-fame.test.tsx` (every TOC link has a target); `tests/e2e/a11y.spec.ts` (axe, 24 px targets) | pass |

Full gate (T040):

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 119 files, 758 tests pass. On one earlier run, two 005 web tests (`upload.test.tsx`,
  `custom-values.test.tsx`) timed out under parallel load; they pass alone and on the rerun.
- `npm run test:e2e`: 48 pass, 2 skipped (phone-only checks on the desktop project). SC-001: the
  leaderboard showed 274 ms after one click from home, 335 ms on a full load, on the throttled phone.
- `npm run build`: main bundle 92.0 KB gzipped, within the budget.
- Benches, serially: 11 files, 36 tests pass, including `public.bench-test.ts` (every public page
  ≤ 8 ms median CPU and ≤ 45 queries; ≤ 3 queries on a hit; a day of 10,000 views and 200 writes
  ≤ 3.5 million rows read, 70% of the allowance). `npm run bench:preview`: 2.16 s (target 10 s).
- radio-kit: 17 files, 275 tests pass; the kit is unchanged.
- `git status`: nothing under `data/private/`, no country file, logs, secrets or generated state.

Found and fixed while implementing T036–T040:

- An entrant page answered for any active entry, so an entrant who had entered but not scored was
  findable by callsign (004 FR-035). It now exists only for entrants on a public leaderboard.
- Entrant pages re-ranked every board after any score write in the contest (14,015 rows a rebuild
  in the 17-board contest); now they share cached standings and keep their own progress (19 rows).
  Details in `docs/FREE_TIER_BUDGET.md`.
- Accessibility at 320 px and on phones: visually hidden grid text widened the page (585 px), the
  Help contents links and narrow sort buttons were under 24 px, and the scrolling grid and
  archived tables weren't reachable by keyboard. All fixed; axe passes in both themes.
