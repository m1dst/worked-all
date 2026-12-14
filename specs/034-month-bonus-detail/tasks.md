# Tasks: Bonus detail in period tables

**Input**: Design documents from `specs/034-month-bonus-detail/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md, contracts/cli.md,
contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Tests use synthetic callsigns (G4TST, M0TST, AT3TST) and small fixtures.
The real-data recount reads only the local backup in `data/private/` and is skipped without it. It
is never committed with data.

**Order**:

- Phase 2 builds the stored detail. US1 (row detail, P1) needs it.
- US2 (the bonus list, P1) needs only the engine.
- US3 (secret redaction, P1) needs US1 and US2's view fields.
- US4 (live tables, P2) checks the writer path end to end.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US4)

## Phase 1: Setup

- [X] T001 Create branch `034-month-bonus-detail` from `main` after the 033 fixes PR has merged.
  Commit `specs/034-month-bonus-detail/` (spec, checklist, plan, research, data-model, contracts,
  quickstart, tasks). Then confirm that the next free migration is `0020` and the next ADR is
  `0033`: run `ls migrations docs/decisions`, and renumber all references in this folder if 031 took
  them.
- [X] T002 [P] Write the ADR `docs/decisions/0033-period-detail.md`. It covers:
  - detail worked out in the score writer and stored beside the score (R1);
  - the bonus size from the label and the rules (R2);
  - best-contact ties (R4);
  - frozen with each revision (R8);
  - the detail-only backfill, justified against constitution V (R9);
  - the owner's 2026-12-13 decision to show one worked callsign per entrant per period;
  - server-side redaction of secret periods (R7).

## Phase 2: Foundational (blocks all stories)

- [X] T003 Write a failing migration test in `apps/worker/test/migration-0020.test.ts`. It checks:
  - `scores.detail_json` and `result_rows.detail_json` exist and are nullable;
  - the CHECK rejects invalid JSON and values over 2048 characters;
  - existing rows read as NULL after the migration.
- [X] T004 Write `migrations/0020_period_detail.sql`, exactly as in data-model.md: `ALTER TABLE scores
  ADD COLUMN detail_json TEXT CHECK (detail_json IS NULL OR (json_valid(detail_json) AND
  length(detail_json) <= 2048))`, and the same for `result_rows`. Add a header comment that it is
  forward-only, with the rollback (deploy the earlier Worker and leave the columns, or restore the
  backup). T003 must pass.
- [X] T005 [P] Write failing engine tests in `packages/rules-engine/test/unit/period-detail.test.ts`
  for `bonusFactor` and `periodDetail`:
  - a public label → its `times`;
  - a stacked label `"A + B"` → the product;
  - `"Secret bonus ×3"` → 3;
  - an unknown label → 1;
  - contacts = the credit count;
  - zero counts kept for every size the period can give;
  - a stacked ×6 adds key "6";
  - the best contact is the most points, ties going to the earliest `qsoAt` and then the smaller
    `fingerprint`;
  - `best` has no `label` when `times` is 1;
  - no `best` with no credits;
  - output size under 2048 characters for 12 sizes.
- [X] T006 Write `packages/rules-engine/src/score/period-detail.ts` with:
  - `bonusFactor(label, multipliers, stack)`;
  - `periodDetail(credits, { multipliers, stack, sizes })`, returning `{ contacts, bonuses, best? }`
    as in data-model.md, and storing only `call`, `points`, `times` and `label` for the best
    contact (FR-004).

  Export both from `packages/rules-engine/src/index.ts`. T005 must pass.
- [X] T007 Write failing writer tests in `apps/worker/test/scoring/period-detail-writer.test.ts`:
  - after an upload to a points contest with segments, each segment board's `scores.detail_json`
    matches `periodDetail` of that board's credits;
  - a whole-contest board and a non-points contest keep `detail_json` NULL;
  - the statement count of a finish is unchanged.
- [X] T008 In `apps/worker/src/scoring/reduce-all.ts`, add `detail` to each reduced score whose
  board has a `segment` in a contest with `points`, from the winning credits already in memory. In
  `apps/worker/src/scoring/finish.ts` `writeScoresStmts`, bind `detail_json` in the existing
  `scores` upsert (insert and `ON CONFLICT` update), with NULL otherwise. T007 must pass.
- [X] T009 Write a failing test in `apps/worker/test/results/frozen.test.ts` (extend it):
  - `finalise` copies each row's `scores.detail_json` into `result_rows.detail_json`;
  - a `correct` revision copies the then-current detail;
  - the earlier revision keeps its own detail.
- [X] T010 In `apps/worker/src/results/finalise.ts`, carry `detail` on each plan row (from
  `scores.detail_json`) and insert it as `json_extract(value, '$.detail')` into
  `result_rows.detail_json`. T009 must pass.

**Checkpoint**: newly scored and newly finalised contests store detail. No public view shows it yet.

## Phase 3: User Story 1 — See how each score was made (P1) 🎯 MVP

**Goal**: period tables on the Leaderboard and Results tabs show Contacts, a column per bonus size,
and Best contact. Scrabble 2026 gets them through the backfill, with nothing else changed.

**Independent Test**: on a final test contest, the January table rows match a recount from its
credits, and the backfill on a contest finalised before 034 changes no total, rank or award.

- [X] T011 [P] [US1] Write failing view tests in `apps/worker/test/public/period-detail.test.ts`:
  - `boardView` (live and final) and `resultsBoardView` return `rows[].detail` as in
    contracts/http.md, with `label` stripped of a leading period name ("January: Friday at five" →
    "Friday at five");
  - a NULL detail gives no `detail` field;
  - whole-contest boards and non-points contests have no `detail`;
  - final views read `result_rows` of the revision shown;
  - statement counts are unchanged (extend the counts in `apps/worker/test/flags/callsign-flags.test.ts`).
- [X] T012 [US1] Write `apps/worker/src/public/period-detail.ts` with `rowDetail(stored, board,
  contest)`, which parses, strips the period name and returns the public shape. Use it in
  `apps/worker/src/public/boards.ts`, selecting `s.detail_json` in the live query and
  `r.detail_json` in `FINAL_ROWS`, and in `apps/worker/src/public/results.ts` `resultsBoardView`.
  Bump `PUBLIC_VIEWS_FORMAT` in `apps/worker/src/public/cache.ts`. T011 must pass.
- [X] T013 [P] [US1] Write failing backfill tests in `apps/worker/test/results/detail.test.ts` for
  `planDetail` and `applyDetailStmts`:
  - the dry run counts the scores and result rows to fill;
  - apply fills `scores.detail_json` where it is NULL or different, and `result_rows.detail_json` on
    the current revision only where it is NULL;
  - every `total`, `rank`, `award_results`, `certificates` and `result_revisions` row is
    byte-identical before and after;
  - one `results.detail` audit row is written, and the contest's scores version is bumped;
  - a second apply does nothing;
  - it refuses while a `scoring_jobs` row for the contest is pending or running.
- [X] T014 [US1] Write `apps/worker/src/results/detail.ts` with `planDetail(db, refStore, contestId,
  playerId?)` (reads the entrant's credits, uses the engine's `periodDetail` and the compiled
  contest's multipliers) and `applyDetailStmts`. T013 must pass.
- [X] T015 [US1] Add the CLI command `results detail <contest>|--all [--apply --reason "…"]`
  (contracts/cli.md) in `scripts/results/detail.ts`, registered in `scripts/results/commands.ts` and
  `scripts/admin/help.ts` with `writes: true`. It works one entrant per request, needs `--reason`
  with `--apply`, honours `--yes`, and uses exit codes 0/2/3/4. Add the command's tests in
  `scripts/results/detail.test.ts`.
- [X] T016 [P] [US1] Write failing web tests in `apps/web/src/public/period-detail.test.tsx`:
  - headers "Contacts", "Double bonuses", "Triple bonuses" (visible "×2", "×3") and "Best contact";
  - the cell text "AT3TST · 99 pts · ×3 Friday at five", and "AT3TST · 33 pts" without a bonus;
  - zero counts show "0";
  - the worked callsign is plain text (no link, flag or avatar);
  - no extra columns when there is no `detail`;
  - the Leaderboard and Results tables render the same cells (FR-006).
- [X] T017 [US1] Write `apps/web/src/public/PeriodDetail.tsx`, exporting the header cells and the
  row cells, and use it in `apps/web/src/pages/Leaderboard.tsx` and `apps/web/src/pages/Results.tsx`
  after the Score column. Add styles to `apps/web/src/styles.css` with tokens only, `num` cells and
  no inline styles. Any new colour pair goes in `apps/web/src/contrast.test.ts`. T016 must pass.
- [X] T018 [US1] Write the real-data recount `scripts/admin/detail.real-data.node.test.ts`. It is
  skipped unless `data/private/` holds a backup. On a local copy it runs `results detail
  scrabble-2026 --apply`, and then checks that all 20 entrants × 11 months match a recount from
  `credits` (SC-001), and that no total, rank, award or certificate changed (SC-004).

**Checkpoint**: MVP. Period tables show the row detail. Scrabble 2026 can be filled by the
command.

## Phase 4: User Story 2 — The month's bonuses in its introduction (P1)

**Goal**: above each period table, the period's bonuses with size and description, or "no
bonuses".

**Independent Test**: each Scrabble 2026 month lists exactly its rules' bonuses (25 across 11
months), largest first.

- [X] T019 [P] [US2] Write failing engine tests in
  `packages/rules-engine/test/unit/period-bonuses.test.ts` for `periodBonuses`:
  - a `month = N` rule appears only in segment N;
  - a whole-contest rule appears in every segment;
  - a weekday-only rule appears in segments containing that weekday;
  - `when` text matches the rules page's month table, with the month dropped;
  - sorted largest first, then in rules order;
  - a revealed secret scope for the segment adds its rules, and an unrevealed one adds none;
  - a period with no bonuses returns an empty list;
  - the Scrabble 2026 preset gives 25 entries across its 11 segments.
- [X] T020 [US2] Write `packages/rules-engine/src/rules-text/period-bonuses.ts`. It tests the
  date-only conditions against each UTC day of the segment, treats time and field conditions as
  satisfiable, and reuses `describePredicate` and the month-table label trimming from
  `rules-text/render.ts` (extract the shared helper there rather than copying it). Export it from
  `packages/rules-engine/src/index.ts`. T019 must pass.
- [X] T021 [US2] In `apps/worker/src/public/period-detail.ts`, add `boardBonuses(contest, cc,
  board)`, returning `{ kind: 'none' }` or `{ kind: 'listed', items }`. Add `board.bonuses` in
  `boards.ts` and `results.ts` for segment boards of points contests. Extend
  `apps/worker/test/public/period-detail.test.ts` first, so the new assertions fail before the code.
- [X] T022 [US2] Add the introduction to `apps/web/src/public/PeriodDetail.tsx` (contracts/ui.md
  wording for listed and none, including "There are" for a running contest). Show it under the
  period heading in `Leaderboard.tsx` and `Results.tsx`, and hide the bonus columns when
  `bonuses.kind` is not `listed`. Extend `apps/web/src/public/period-detail.test.tsx` first.

**Checkpoint**: tables and introductions are complete for public-bonus contests.

## Phase 5: User Story 3 — Secret bonuses are not given away (P1)

**Goal**: for an unrevealed secret period of a running contest, no bonus count, size, name or list
is in any response or page.

**Independent Test**: the e2e sweep finds nothing before the reveal and everything after it.

- [X] T023 [P] [US3] Write failing redaction tests in `apps/worker/test/public/period-detail.test.ts`
  on a contest with secret bonuses (023 fixtures):
  - before the reveal, rows have no `bonuses`, best contacts have no `times` or `label`, and
    `board.bonuses` is `{ kind: 'secret', revealsAt }`;
  - the JSON contains neither "Secret bonus" nor the secret label;
  - after the reveal, or once final, everything is present, with the revealed rule's name in
    place of "Secret bonus ×N";
  - the cache key changes at the reveal.
- [X] T024 [US3] Add redaction to `apps/worker/src/public/period-detail.ts`, using
  `isScopeRevealed`/`loadSecretRows` from `apps/worker/src/contests/secrets.ts`, with no extra
  statement when the contest has no secret commitments. Name revealed secret bonuses from their
  revealed rules. Apply it in both views. T023 must pass.
- [X] T025 [US3] Add the secret introduction wording ("January's bonuses are secret until …;
  scores already include them.") to `apps/web/src/public/PeriodDetail.tsx`, with a test in
  `apps/web/src/public/period-detail.test.tsx`.
- [X] T026 [US3] Write the e2e `tests/e2e/period-detail.spec.ts` with a secret-bonus test contest,
  checking every public response and page for a period table before and after the reveal (SC-003).
  Also check a public-bonus period table at 320 px (scrolls inside its box, reflow check) and on
  desktop, with axe on both (SC-007).

## Phase 6: User Story 4 — The same detail while a contest runs (P2)

**Goal**: live period tables update with uploads and removals.

**Independent Test**: upload, then remove, on a running contest with public bonuses. The row's
detail follows each change without organiser action.

- [X] T027 [US4] Extend `apps/worker/test/scoring/period-detail-writer.test.ts` with a test where an
  upload, a replacement and a removal each change the stored detail and the live `boardView` row,
  and a rescore job leaves it equal to a recount. Fix any gap in `reduce-all.ts` or `finish.ts`
  this shows.
- [X] T028 [US4] Extend `tests/e2e/period-detail.spec.ts` with a member who uploads to a running
  test contest. Their row in the period table shows Contacts, the bonus counts and the best contact
  without any organiser step.

## Phase 7: Polish & cross-cutting

- [X] T029 [P] Document `results detail` in `docs/OPERATIONS.md` (when to run it, the dry run first,
  and `--apply --reason … --yes` against the live site needing the owner's OK), with the columns
  and introduction in `docs/results.md`.
- [X] T030 [P] Update `docs/TRACEABILITY.md` (FR-001–FR-012 → tests) and `docs/FREE_TIER_BUDGET.md`
  (no extra statements; the one-off backfill reads ~80k and writes ~480 rows).
- [X] T031 Run `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm test` (every
  project), then the whole e2e suite with `WA_E2E_PORT=8790 npx playwright test`. All must be green
  before asking to push.
- [X] T032 Ask the owner before pushing and opening the PR. The PR touches `migrations/`, so its body
  needs a `## Rollback` section. After the merge (its own OK) and deploy, ask before each live step
  in quickstart.md: the backup, the `results detail scrabble-2026` dry run, then `--apply`.

## Dependencies

- Phase 1 → Phase 2 → US1.
- US2's engine work (T019–T020) can start after T001, in parallel with Phase 2. Its view and web
  tasks (T021–T022) follow T012 and T017.
- US3 follows US1 and US2 (it redacts their fields).
- US4 follows Phase 2 and T012.
- Polish comes last.

## Parallel examples

- After T004: T005 (engine tests), T019 (period-bonuses tests) and T002 (ADR) together.
- In US1: T011, T013 and T016 together. They are different files and all test-first.
- In Polish: T029 and T030 together.

## Implementation strategy

1. **MVP = Phase 2 + US1.** Scrabble 2026's month tables show contacts, doubles, triples and best
   contacts once the backfill runs. This answers the owner's main request.
2. Add US2 (the introductions). The feature is then complete for Scrabble 2026, whose bonuses are
   public.
3. Add US3 before any contest with secret bonuses runs: it is required for fairness.
4. US4 completes the live experience. The writer already does the work, so this phase is mostly
   proof.

## Implementation notes (where the work differs from the tasks above)

- T001: the branch was made from the 033 fixes branch while that PR was open. It is rebased onto
  `main` once 033 merges.
- T009/T010: the finalise and correction tests are in
  `apps/worker/test/scoring/period-detail-writer.test.ts`, which has the Scrabble fixture with month
  boards (`frozen.test.ts` uses a contest without them). `result_rows.detail_json` is copied from
  `scores` inside the existing insert, so the revision plan needs no new field.
- T012: the board cache's version is `boardVersionStmt` (`apps/worker/src/public/versions.ts`): the
  contest's version plus the count of revealed secret scopes, so a reveal rebuilds the table.
  `PUBLIC_VIEWS_FORMAT` is `f3`.
- T020: `squash` moved to `rules-text/phrases.ts`, shared by `render.ts` and `period-bonuses.ts`.
- T023: the redaction tests are in `apps/worker/test/public/period-detail-secrets.test.ts` (the 023
  fixture needs its own database setup).
- T015: `writes()` in `scripts/admin/dispatch.ts` treats the dry run as a read, so it needs no `--yes`.
