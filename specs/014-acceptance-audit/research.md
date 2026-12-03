# Research: Product Acceptance Audit

## R1. What already proves each criterion

The inventory, 2026-12-03. "As stated" means the evidence uses the criterion's own conditions.

| AC | Existing evidence | As stated? | Missing |
|---|---|---|---|
| 1 | `packages/rules-engine/test/golden/presets.test.ts` and `test/runtime/presets.runtime.test.ts` (every preset, in three runtimes) | Yes, for every preset. | A check that the twelve historical ids are exactly the ones §5.9 names, each with a hand-computed `expected.json`. |
| 2 | `packages/rules-engine/test/real-data/scrabble-2026.test.ts` (002 T087): 41,859 real 2026 contacts, every difference attributed (skipped on a computer without `data/private/scrabble-2026/`; the data is on the development computer). TRACEABILITY (002 section) says "blocked: no historic contest data exists (T082)". | No (substitute evidence) | A runner that compares WAE 2025 only when `data/private/wae-2025/` exists, and the owner-accepted exception. |
| 3 | 008 `scripts/admin/contest-new.test.ts`, `preview.test.ts`, `contest-check.test.ts`; 007 lifecycle tests | In pieces only | One end-to-end check: a hand-written new contest, then check, preview against a log, draft, publish and open, with the tracked files unchanged. |
| 4 | `apps/worker/test/scoring/property.test.ts`, `apps/worker/test/results/rebuild-property.test.ts` (fast-check) | To confirm that both orders and batch splits are randomised (T003) | None, if confirmed. |
| 5 | `tests/e2e/upload.spec.ts` previews large logs on desktop without throttling. `tests/e2e/public.spec.ts` throttles 4× only for the leaderboard. The 005 benches put each batch within 8 ms. | No | A browser check of a 20,000-contact preview at 360 px with 4× CPU throttling, median of 3 runs. Cite the batch benches. |
| 6 | The presets golden test compares `rules.expected.md` for each preset | Yes | A check that every preset (all 24) has a `rules.expected.md`. |
| 7 | `packages/rules-engine/test/unit/award-decisions.test.ts`, `rank-awards.test.ts` (oneAwardPerEntrant); `tests/e2e/results.spec.ts` (an achievement certificate on one A4 page) | Partly: one certificate kind | A one-page check for the participation certificate as well. |
| 8 | `tests/e2e/a11y.spec.ts`: axe (WCAG 2.2 AA tags), both colour schemes, desktop and phone projects, target size | No: 7 routes of about 20 | A maintained view list covering every route `App.tsx` serves, a test that fails when a route is missing from it, axe over every view in both themes at both widths, and the manual pass record. |
| 9 | `scripts/ops/setup.node.test.ts` (the fake account: twelve steps, idempotent) | Partly: no "no source edit" proof | A check that the tracked files hash the same before and after setup, deploy and doctor on the fake account. |

## R2. The register is a document plus data

**Decision.**
- **`docs/ACCEPTANCE.md`** is the human register: nine sections, each with the claim, method,
  evidence and status.
- **`scripts/acceptance/criteria.ts`** is the machine side. Each criterion has:
  - an id and claim;
  - the automated checks: a Vitest project and file list, a Playwright spec, or a private-data
    runner;
  - the cited existing tests.
- **`docs/acceptance/records.json`** holds what people decide: manual checks (date, who,
  assistive technology, result, notes) and exceptions (reason, substitute evidence, follow-up,
  `acceptedBy` and `acceptedOn`, empty until the owner accepts).
- **`scripts/acceptance/register.node.test.ts`** keeps the three consistent:
  - nine criteria, and the document has one section per id;
  - every cited file exists;
  - every exception names its substitute evidence.

**Alternatives.** Generating the document from the data loses its prose. Pure prose can't be
checked by the command.

## R3. `npm run acceptance`

**Decision.** `tsx scripts/acceptance.ts [--only AC5,AC8] [--no-browser]` runs, in order:
1. one Vitest run across the projects the criteria name, passing their files;
2. `playwright test -c playwright.acceptance.config.ts`, with its own server on port 8792 and its
   own state;
3. the private-data runner (AC2), which says "not available here" when its folder is absent.

From the exit codes and the records, it builds each criterion's status:
- **met:** every check passes.
- **met with a stated exception:** an exception with `acceptedBy` set, and every check that ran
  passed.
- **gap:** anything else, including an exception the owner hasn't accepted.

It also warns when the manual record is older than the last commit touching `apps/web/src/`
(found with `git log -1 --format=%cI -- apps/web/src`).

It prints the table and writes `test-results/acceptance/status.md` and `status.json`
(git-ignored). It exits 1 on any gap and 2 on a usage error. `--no-browser` skips AC5 and AC8's
browser checks and reports them "not run".

**Alternatives.** Parsing the existing reporters' output: exit codes per check group are enough.

## R4. AC5: the phone profile and the measure

**Decision.**
- **The profile:** Chromium at 360 × 780, `isMobile`, touch, and CDP
  `Emulation.setCPUThrottlingRate { rate: 4 }`, as 006's leaderboard check does.
- **The log:** 20,000 records from `makeTestRecords({ count: 20000 })`.
- **The measure:** wall time from `setInputFiles` to the preview heading being visible. Three
  runs (fresh page each, the country table cached after the first, as on a real phone), and the
  median must be under 10 s. The register records each run and the machine.
- **Server CPU:** 005's batch bench (`apps/worker/bench/scoring.bench-test.ts`, T049) is cited (≤ 8 ms median per batch). The spec also uploads
  once and checks the server-timing header, if the Worker sends one; if it doesn't, the bench is
  the evidence (T013 decides).

## R5. AC8: the view list

**Decision.** `tests/acceptance/views.ts` exports every view: a path, the setup it needs (signed
out, signed in, a contest with results, a certificate) and its name. A unit test reads
`apps/web/src/App.tsx`, finds every `TITLES` key and every `matchPath('…')` pattern, and fails
when one has no view in the list.

`tests/acceptance/a11y-all.spec.ts` visits each view at 1280 and 360 px, in light and dark, and
runs the axe rules and the 24 px target-size check that `a11y.spec.ts` already uses. The
existing helpers are shared, not copied: they are exported from a small module.

The manual pass goes in `records.json` (NVDA with Firefox or Chrome on Windows, keyboard only,
every view). `docs/ACCEPTANCE.md` holds the checklist the maintainer follows.

## R6. AC9: no source edits

**Decision.** `scripts/acceptance/fresh-install.node.test.ts`:
1. hashes every tracked file (`git ls-files`) in the repository;
2. runs setup, deploy and doctor on the fake account (009's harness; the installation's state
   lives in the fake context's own folder);
3. hashes the tracked files again and requires them to be identical;
4. requires the site to answer health and version.

"A clean copy" is the tracked tree. Setup never writes into tracked files, which is what "no
source edits" means for an organiser.

## R7. AC3: a brand-new contest, end to end

**Decision.** `scripts/acceptance/new-contest.test.ts` runs in the worker project, which has the
admin commands' D1. It:
1. writes a new contest by hand: "Worked All Islands 2028" (synthetic: entity country, valid set
   islands by a hand list, one board, one award; id `islands-2028`);
2. runs `contest check` with no problems;
3. runs `contest preview` against a fixture log, which writes nothing;
4. runs `contest draft`, then `contest publish`;
5. runs `results advance` at its start, giving `open`.

The tracked files must hash the same before and after.

## R8. AC2: the exception and the runner

**Decision.** `scripts/acceptance/wae-2025.ts` looks for `data/private/wae-2025/` (logs, plus the
published table as `published.csv`):
- **Absent:** it prints "not available here: no WAE 2025 data on this computer (D4; 002 T082)"
  and exits 0 with status `unavailable`.
- **Present:** it scores the logs with the `wae-2025` preset, compares them with the table, and
  writes the per-entrant comparison to `data/private/wae-2025/comparison.md` (never to the
  repository). Each difference is labelled from a list, and an unlabelled one fails.

`records.json` holds AC2's exception, with the substitute evidence from 002 T087, waiting for the
owner's acceptance.
