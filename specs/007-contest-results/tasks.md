---
description: "Task list for 007 Contest Lifecycle and Results"
---

# Tasks: Contest Lifecycle and Results

**Input**: Design documents from `specs/007-contest-results/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green. Engine changes start as failing engine tests, and the twelve historical
presets' goldens must stay green.

**Paths**:
- Paths are relative to the Worked All repository root.
- Engine: `packages/rules-engine/`.
- Lifecycle: `apps/worker/src/lifecycle/`.
- Organiser operations (adjustments, finalising, revisions, certificates):
  `apps/worker/src/results/`.
- Public read models: `apps/worker/src/public/`.
- Pages: `apps/web/src/pages/`.
- The command: `scripts/results.ts` and `scripts/results/`.

**Never commit**: anything under `data/private/`, the real `cty.dat`, real logs, or generated
configs. Test fixtures use synthetic callsigns only.

**Story order**: US1 (P1) → US2 (P1) → US3 (P1) → US4 (P1) → US5 (P2) → US6 (P2).
- US2 needs US1's judging status.
- US3 needs US2's `adjust()`.
- US4 and US5 need US3's record.
- US6 completes the command whose subcommands each story adds.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Add the root script `results` (`tsx scripts/results.ts`) to `package.json`. Add `scripts/results/**/*.test.ts` to the `worker` Vitest project in `vitest.config.ts`, and `results.ts` and `results/*.ts` (excluding tests) to `scripts/tsconfig.json`
- [X] T002 [P] Add a test helper `apps/worker/test/results-helpers.ts`:
  - `seasonInJudging()`: 005's scripted season with three boards and synthetic entrants, the clock moved past `uploads_close_at`, and the contest set to `judging`;
  - `tiedAwardsContest()`: a contest whose rules have `awardPolicy.oneAwardPerEntrant`, two awards, a `minimumScore`, and two entrants tied at a cut-off;
  - `segmentedContest()`: a contest with two segments whose own `uploadsCloseAt` differ, derived from the `ukei-2018` preset with dates moved to 2027.

---

## Phase 2: Foundational (blocks every story)

### Migration 0005

- [X] T003 Write `apps/worker/test/migration-0005.test.ts`:
  - the tables and indexes of data-model.md exist;
  - `contact_exclusions` has `adjustment_id` and keeps earlier rows (applied through 0001–0005);
  - the CHECKs hold. Each of these must be refused:
    - `adjustments.kind` outside `('disallow','points','disqualify')`;
    - `points` with a NULL board;
    - `disallow` without a fingerprint;
    - `public_reason` of 0 or 201 characters;
    - `private_note` over 500 characters;
    - `result_revisions.revision` outside 1–10;
    - `certificates.ref` not 12 characters;
    - `certificates.kind` outside `('award','participation')`.

  Update the table lists in `migration.test.ts`, `migration-0003.test.ts` and `migration-0004.test.ts`.
- [X] T004 Write `migrations/0005_results.sql` per data-model.md (rollback header):
  - `adjustments` with index `adjustments_contest (contest_id, player_id)`;
  - `result_revisions` with PK `(contest_id, revision)`;
  - `result_rows`, `award_results` and `certificates`. The first two are `WITHOUT ROWID`; `certificates` has index `certificates_entrant (contest_id, player_id)`;
  - `ALTER TABLE contact_exclusions ADD COLUMN adjustment_id INTEGER REFERENCES adjustments (id)`.

  Add the new tables to `resetDb` in `apps/worker/test/helpers.ts`, children first (T003 green)

### Engine: segment deadlines and the award decision log (test-first)

- [X] T005 [P] Write failing engine tests in `packages/rules-engine/test/unit/segment-deadline.test.ts`:
  - **Arrival after the segment's deadline:** an `EngineQso` with `receivedAt` after its segment's `uploadsCloseAt` fails `mapQso` with reason `segment-uploads-closed` naming the segment title and date.
  - **Arrival on time:** the same contact with `receivedAt` before the deadline maps as before.
  - **No arrival time, or no segment deadline:** unchanged behaviour.
  - **Explanation text:** `explain` gives "Uploads for <segment> closed on <date>".
  - **Validation:** a rules document whose segment `uploadsCloseAt` is before the segment's end, or after `period.uploadsCloseAt`, fails semantic validation with a located message (`test/validator/cases.json` gains both cases); every historical preset still validates.
- [X] T006 [P] Write failing engine tests in `packages/rules-engine/test/unit/award-decisions.test.ts`. `allocateAwards(cc, standings, { decisions: true })` returns the same allocation as today, plus per award:
  - `places[]` with winners and `shared`;
  - `skipped[]` (`{ entrantId, reason: 'holds-award', award }` or `'below-minimum'`);
  - `notAwarded[]` (`{ place, reason: 'no-eligible-entrant' }`).

  Cases: one award per entrant with skipping; a tie at the cut-off; minimum score; empty boards. The existing `rank-awards.test.ts` and goldens are unchanged.
- [X] T007 Implement `receivedAt` on `EngineQso` (`packages/rules-engine/src/types.ts`) and the deadline check in `packages/rules-engine/src/score/map.ts`. Add the failure reason and its text in `explain/explain.ts`, keep the segment `uploadsCloseAt` in `compile/compile.ts` (`CompiledSegment.uploadsCloseAt`), add the segment-deadline rule to `validate/semantic.ts`, and bump `ENGINE_VERSION` in `version.ts` (T005 green; every golden green). Add a worker test that `staleScores` lists scores from the previous engine version and that `scoring rebuild` of WAE 2027 then differs only in the engine version, which applying it clears (research R3)
- [X] T008 Implement the decision log in `packages/rules-engine/src/score/awards.ts` and export its types from `src/index.ts` (T006 green; goldens unchanged)

### Scoring paths pass arrival times; final contests aren't re-scored

- [X] T009 Write `apps/worker/test/segment-deadline-005.test.ts`. Using `segmentedContest()`:
  - a contact uploaded before segment 1's deadline counts;
  - the same contact first stored after it doesn't;
  - re-uploading an early contact after the deadline still counts, because `created_at` is kept;
  - finish, a re-scoring job and the rebuild agree.
- [X] T010 Pass `contacts.created_at` as `receivedAt` wherever contacts become `EngineQso`:
  - `apps/worker/src/scoring/{contacts,jobs,rebuild,map-batch}.ts`;
  - the explanation route in `apps/worker/src/http/routes/scoring.ts`;
  - the stored-batch path in `scoring/store.ts` (the batch's own time for new contacts).

  The browser preview (`apps/web/src/upload/preview-core.ts`) passes the current time. T009 green; 005's suites green.
- [X] T011 [P] Write a test and implement a guard in `apps/worker/src/scoring/jobs.ts`: a job for a final contest is marked `done` without writing scores or credits. Test in `apps/worker/test/scoring/final-guard.test.ts`

### Read-time adjustments

- [X] T012 [P] Write `apps/worker/test/results/apply.test.ts` for the pure `adjust(rows, adjustments)`:
  - points sum per board and a total never below zero;
  - a separate `adjustment` figure;
  - disqualification from one board or every board;
  - undone and unpublished-correction adjustments ignored;
  - the input is never mutated.
- [X] T013 Implement `apps/worker/src/results/apply.ts`:
  - `adjust()`;
  - `activeAdjustments(db, contestId)`, one query: active = `undone_at IS NULL AND (phase = 'judging' OR published_in IS NOT NULL)`;
  - `contestAdjustedRows()`, used by `public/boards.ts` (`scoreRows`, `scoreRowsByBoard`, `rankScores` callers), `scoring/standings.ts` and `public/snapshot.ts`, so every ranking sees the same adjusted totals.

  Rows gain `adjustment`. T012 green; 006's suites green.

---

## Phase 3: User Story 1 - The contest closes on time by itself (P1) 🎯 MVP

**Goal**: published → open → closed → judging on their dates, audited and on the changelog; from
judging, entry changes and amendments are refused.

**Independent test**: register WAE 2027 as published with past and future dates; advance the clock
through each date and run the scheduled handler.

### Tests (write first, must fail)

- [X] T014 [P] [US1] Write `apps/worker/test/lifecycle/transitions.test.ts`:
  - each transition at its time (SC-001);
  - catch-up of several overdue transitions in order in one run, each audited with `{ from, to, dueAt }` and actor `scheduled`;
  - changelog texts "Opened", "Closed: uploads accepted until …" and "Uploads closed: results are being prepared";
  - the contest version bumped;
  - drafts never advance;
  - a repeated run is a no-op;
  - equal end and uploads-close times give two steps in one run;
  - a segmented contest goes to judging only after the last segment's `uploadsCloseAt`;
  - the step costs one query when nothing is due.
- [X] T015 [P] [US1] Write `apps/worker/test/lifecycle/freeze.test.ts`. In judging, these are refused with `RESULTS_PENDING` ("Results for <title> are being prepared."):
  - entrant enter, withdraw, declaration and group changes;
  - organiser entry changes (004);
  - `refdata contest register` on the contest (amendment).

  In final, the same give `ENTRY_CLOSED` / "is final". Uploaded and hand-entered (`POST /contacts`) contacts in judging don't count for the contest, custom values can't be set for it, and the upload preview says "Uploads closed".

### Implementation

- [X] T016 [US1] Implement `apps/worker/src/lifecycle/transitions.ts`:
  - `dueTransitions(row, now)`;
  - `advanceStmts(db, contest, steps, actor, now)`: a guarded `UPDATE contests SET status = ?to, updated_at = ?now WHERE id = ? AND status = ?from`, audit `contest.transition`, a changelog entry and `bumpScoresStmt`;
  - `runLifecycle(db, now)`, one query for non-draft contests not yet in judging or final, called at step 1 of `runRefdataJobs` in `apps/worker/src/refdata/jobs.ts` after the freeze.

  The last segment's `uploadsCloseAt` counts as the contest's (research R1). T014 green.
- [X] T017 [US1] Implement the freezes:
  - `apps/worker/src/entries/service.ts` `loadEnterable` refuses judging and final for every actor (new code `RESULTS_PENDING` in `http/errors.ts`, mapped to 409);
  - `scripts/refdata/commands.ts` `contest register` refuses an existing contest in judging or final;
  - `apps/worker/src/contests/store.ts` `entryOpen` is false in judging and final.

  T015 green; 004/005 suites green.
- [X] T018 [US1] Add `scripts/results.ts`, a runner like `scripts/archive.ts` (radio-kit `ops`, `--env/--as/--config/--persist-to/--json/--yes`), and `scripts/results/commands.ts` with `status` and `advance` per contracts/cli.md:
  - `status` reports status, next transition and due time or "overdue", adjustments count, pending scoring jobs, `canFinalise` with reasons, and the current revision;
  - `advance` makes overdue steps now, refuses when none are due, and needs `--reason`.

  Tests in `scripts/results/commands.test.ts`.

---

## Phase 4: User Story 2 - Check and correct the results (P1)

**Goal**: audited adjustments during judging, reflected everywhere and reproduced by the rebuild.

**Independent test**: in judging, disallow a contact, add points and disqualify; check boards,
entrant pages and explanations; the rebuild reports no differences.

### Tests (write first, must fail)

- [X] T019 [P] [US2] Write `apps/worker/test/results/adjust.test.ts`:
  - **disallow:** inserts an exclusion with `adjustment_id` and queues a job (cause `organiser`); after the job, a later contact holds the freed credit and the score falls or holds;
  - **promptly:** `runEntrantJobs(db, refStore, contestId, playerId, now)` completes the queued job in one call, so the board shows the change on the next request (FR-011);
  - **deletion:** an entrant deleting their account removes their adjustments in contests that aren't final and keeps those in final contests;
  - **points:** changes the board total by exactly N on the board read model (FR-009);
  - **disqualify:** removes the entrant from one board or all, and ranks close up;
  - **undo:** with a reason, restores everything, and both rows stay;
  - **refused:** outside judging (FR-013); over 100 adjustments; unknown entrant, board or fingerprint; a fingerprint not in the contest's period;
  - **audit:** each change is audited (`results.adjust`, `results.undo`) and bumps the contest version.
- [X] T020 [P] [US2] Write `apps/worker/test/results/rebuild-property.test.ts` (SC-002). Over 100 random sequences of disallow, points, disqualify and undo on `seasonInJudging()`, then running jobs until idle:
  - `storedContest` equals `rebuildContest`;
  - the adjusted board equals `adjust(rebuilt)` ranked.
- [X] T021 [P] [US2] Write `apps/worker/test/results/explain-adjusted.test.ts`:
  - the entrant's explanation of a disallowed contact reads "Disallowed by the organiser: <public reason>", and never shows the private note;
  - re-uploading the contact doesn't clear an organiser's exclusion;
  - the entrant page shows "Disqualified from <board>: <reason>" and an adjustment line.

### Implementation

- [X] T022 [US2] Implement `apps/worker/src/results/adjust.ts`: `makeAdjustment(db, input)` and `undoAdjustment(db, input)`, validating:
  - `public_reason` 1–200 characters;
  - `private_note` ≤ 500 characters;
  - `amount` a non-zero integer, `BETWEEN -100000 AND 100000`, for points only;
  - the board exists and is visible;
  - the entrant has an active entry.

  Each writes in one batch: the adjustment row, the exclusion (disallow), `createJobsStmts` (cause `organiser`), the audit row and `bumpScoresStmt`. Add `runEntrantJobs()` (005's `stepJob` in a loop until done) for the command. In `apps/worker/src/scoring/rescore-scan.ts` `deletionStep`, delete the player's adjustments of non-final contests (T019 green)
- [X] T023 [US2] Keep organiser exclusions on re-upload: `clearExclusionsStmt` in `apps/worker/src/scoring/store.ts` adds `AND adjustment_id IS NULL`. Explanations (`scoring/contacts.ts`, `http/routes/scoring.ts`) join `adjustments` for the public reason (T021 green)
- [X] T024 [US2] Show adjustments on 006's pages:
  - the board rows' `adjustment` column (shown when non-zero);
  - the entrant score card's "Adjustment" line and disqualification notice (`apps/worker/src/public/entrant.ts`, `apps/web/src/pages/Entrant.tsx`, `apps/web/src/pages/Leaderboard.tsx`);
  - web tests in `apps/web/src/pages/entrant.test.tsx` and `leaderboard.test.tsx` (T020, T021 green).
- [X] T025 [US2] Add `adjust disallow|points|disqualify`, `adjustments [--all]` and `undo` to `scripts/results/commands.ts` per contracts/cli.md. A disallowance and its undo call `runEntrantJobs()` before returning. Tests in `scripts/results/commands.test.ts`

---

## Phase 5: User Story 3 - Decide the awards and publish the results (P1)

**Goal**: an explained award preview; finalising writes an unchanging record; corrections publish
new revisions.

**Independent test**: preview, finalise, then apply a new country file, list revision and engine
version; the results bytes are unchanged.

### Tests (write first, must fail)

- [X] T026 [P] [US3] Write `apps/worker/test/results/awards-preview.test.ts` (SC-003). With `tiedAwardsContest()` and a disqualification, `awardsPreview(db, contestId)` equals the engine's `allocateAwards` on the adjusted standings, plus:
  - decisions (holds-award, below-minimum, no-eligible-entrant);
  - disqualified entrants reported with the public reason;
  - per-segment awards.
- [X] T027 [P] [US3] Write `apps/worker/test/results/finalise.test.ts`:
  - **refusals:** not in judging; pending scoring jobs (with the count);
  - **what is written:**
    - `result_rows` for every visible board, with ranks equal to 006's `rankScores` on adjusted rows;
    - `award_results`;
    - `certificates`: one per award winner and one participation certificate per entrant with a final score, each with a 12-character Crockford base32 ref, all unique;
    - `result_revisions` 1 with versions, engine version and rules hash;
  - **publishing:**
    - the status is `final`, with the changelog "Results published", audit `results.finalise` and version bumps;
    - nothing is visible before the publish batch: interrupt the run after the chunked writes, and readers still see judging and no revision;
    - a rerun cleans up and completes;
  - **cost:** rows written measured.
- [X] T028 [P] [US3] Write `apps/worker/test/results/frozen.test.ts` (SC-004). After finalising:
  - **unchanged:** the bytes of every results, board and certificate response, after:
    - a new country file and list revision applied (003 jobs run);
    - `ENGINE_VERSION` stubbed to a new value with a rebuild requested;
    - the entrant deleting their account (FR-020);
  - **frozen paths:** scoring jobs for the contest are closed without writing (T011), and organiser adjustments are refused unless as corrections;
  - **never backwards (FR-018):** `results advance`, `refdata contest register` and a second `finalise` all leave the status `final`.
- [X] T029 [P] [US3] Write `apps/worker/test/results/correct.test.ts`:
  - pending correction adjustments change nothing public;
  - `correct` re-scores entrants with pending disallowances locally, publishes revision 2 with the note on the changelog, marks the adjustments `published_in = 2`, and keeps revision 1's rows;
  - certificates with unchanged content keep their refs; changed ones get new refs, and the old ones get `superseded_in = 2`;
  - refused with no pending corrections, or at revision 10.

### Implementation

- [X] T030 [US3] Implement `apps/worker/src/results/awards-preview.ts`: adjusted standings per board via `contestAdjustedRows` and `rankScores`, then the engine's decision log and disqualifications (T026 green)
- [X] T031 [US3] Implement `apps/worker/src/results/finalise.ts`. `buildRevision(db, contest, n)` computes rows, awards and certificates; `writeRevision` writes them in chunked `json_each` batches of ≤ 500 rows; `publishRevision` runs one batch:
  - the `result_revisions` row;
  - the status update to `final` (revision 1);
  - changelog and audit;
  - `bumpScoresStmt` and `bumpSiteStmt('hall-of-fame')`.

  `finalise(db, refStore, input)` runs the refusal checks, cleans orphan rows of the unpublished revision, then builds, writes and publishes (research R7). References come from `apps/worker/src/results/certificates.ts` `newRef()`: 60 random bits as 12 characters of Crockford base32, with `crypto.getRandomValues` (T027 green)
- [X] T032 [US3] Switch 006's read models to the record for final contests (research R8):
  - `apps/worker/src/public/boards.ts` `boardView` reads `result_rows` of the current revision, with no movement;
  - `cachedStandings` and `entrantView`'s score card read the record;
  - `contest.ts` `homeView` teaser and `hall-of-fame.ts` status;
  - `scoring/rescore-scan.ts` and refdata apply skip final contests (verify; add guards where missing).

  T028 green.
- [X] T033 [US3] Implement `apps/worker/src/results/correct.ts` (research R9):
  - pending correction adjustments, made with `phase = 'correction'` when final, through `makeAdjustment`;
  - local re-scoring of affected entrants with `rebuildEntrant` and `applyRebuild`;
  - `buildRevision(n+1)`, carrying certificate refs whose content is unchanged;
  - `publishRevision` with the note, and marking adjustments `published_in`.

  T029 green.
- [X] T034 [US3] Add `awards`, `finalise` and `correct` to `scripts/results/commands.ts`:
  - each shows the preview (and, for `correct`, what changed against the current revision);
  - each asks the organiser to type the contest id unless `--yes`;
  - `finalise` and `correct` run locally against the chosen database (contracts/cli.md).

  Tests in `scripts/results/commands.test.ts`.

---

## Phase 6: User Story 4 - See the results (P1)

**Goal**: the Results tab, earlier revisions, and the Hall of Fame and home winners.

**Independent test**: finalise a contest with three awards, two segments and two adjustments; open
Results and the Hall of Fame as a visitor.

### Tests (write first, must fail)

- [X] T035 [P] [US4] Write `apps/worker/test/public/results.test.ts` for `GET /contests/:id/results`, `/results/revisions/:n` and `/results/boards/:board?revision=N`, per contracts/http-api.md:
  - podiums with shared places and "Not awarded" (empty winners);
  - per-segment winners;
  - adjustments with generated `effect` and public reason, without private notes;
  - before final: `RESULTS_NOT_PUBLISHED` with status and `uploadsCloseAt`;
  - cached by the contest version: a hit reads ≤ 3 rows; finalising and correcting invalidate.
- [X] T036 [P] [US4] Write `apps/web/src/pages/results.test.tsx`:
  - the Results tab with podiums ("1st (shared)", "Not awarded");
  - the board switcher and table with the adjustment column;
  - adjustments listed;
  - the revision line and earlier-revision links;
  - the pending messages.

  Extend `hall-of-fame.test.tsx` (final contest winners) and `home-contest.test.tsx` ("Winners announced" for 30 days).

### Implementation

- [X] T037 [US4] Implement `apps/worker/src/public/results.ts` (`resultsView`, `resultsBoardView`) and the routes in `apps/worker/src/http/routes/results.ts`, registered in `http/app.ts`, served through 006's `serve()` and `cachedJson` (T035 green)
- [X] T038 [US4] Implement `apps/web/src/pages/Results.tsx` and the Results tab in `Contest.tsx`, with routes `/contests/:id/results` and `/contests/:id/results/revisions/:n` in `App.tsx`. Update `HallOfFame.tsx` (winners for final site contests) and `Home.tsx` (winners announced). T036 green.

---

## Phase 7: User Story 5 - Print a certificate (P2)

**Goal**: printable A4 certificates, private participation certificates and public verification.

**Independent test**: finalise; open and print-preview a winner's certificate; open a participant's
own; verify both references.

### Tests (write first, must fail)

- [X] T039 [P] [US5] Write `apps/worker/test/public/certificates.test.ts`:
  - **`GET /certificates/:ref`:**
    - an award certificate is public;
    - a participation certificate is returned only to its entrant's session, and anyone else gets `NOT_FOUND`;
    - an unknown ref gives `NOT_FOUND`;
  - **`GET /contests/:id/certificates/mine`:** needs a session;
  - **`GET /verify/:ref`:** valid; superseded with the current result; unknown gives `{ valid: false }` with 200;
  - **deletion:** after the entrant deletes their account, an award certificate and its verification are unchanged.
- [X] T040 [P] [US5] Write `apps/web/src/pages/certificate.test.tsx`:
  - the certificate page's content (club, title, callsign, award and place or boards, score, date, revision, "Verify at …");
  - the Print button calls `window.print`;
  - the verify page's field and `role="status"` results;
  - the account page's "Your certificates".

### Implementation

- [X] T041 [US5] Implement `apps/worker/src/public/certificates.ts` and the routes in `apps/worker/src/http/routes/certificates.ts` (session check via `auth` for participation and `mine`). T039 green.
- [X] T042 [US5] Implement:
  - `apps/web/src/pages/Certificate.tsx` and `Verify.tsx`, with routes `/certificates/:ref`, `/verify` and `/verify/:ref`;
  - "Your certificates" in `Account.tsx`;
  - under the Print button, the hint "To keep a copy, choose Save as PDF in the print dialog" (hidden in print);
  - the print stylesheet in `apps/web/src/styles.css` (`@media print` and `@page { size: A4 landscape; margin: 12mm }`; hide frame, nav and the Print button; system fonts; black-on-white border).

  T040 green. Contrast and portability tests stay green (no colour literals outside theme tokens).

---

## Phase 8: User Story 6 - Run it from the command line (P2)

**Goal**: one complete, documented command for the whole lifecycle.

**Independent test**: take a contest through its whole life on a local database using only
`npm run results`.

- [X] T043 [US6] Complete `scripts/results/commands.ts`:
  - `--json` output for `status` and `awards` per contracts/cli.md;
  - usage text listing every command;
  - the R14 warning: a `--public` text containing a token that radio-kit `validateCallsign` accepts and that isn't the entrant's callsign asks for confirmation (refused under `--yes` without `--force-public`);
  - exit codes 0, 1 and 2.

  Tests in `scripts/results/commands.test.ts`: a whole lifecycle run, the warning, JSON shapes, and usage errors without `--reason`.

---

## Phase 9: Polish & cross-cutting

- [X] T044 [P] Write `apps/worker/test/privacy-007.test.ts` (SC-008). After a season with every adjustment kind (private notes containing a synthetic worked callsign), finalising and a correction, crawl every results, certificate and verification endpoint and 006's endpoints. No response contains a worked callsign, a contact time, a fingerprint, a private note, or a withdrawn entrant's callsign.
- [X] T045 [P] Write `tests/e2e/results.spec.ts`:
  - drive a contest to final with the CLI (`cli('results', …)`, widening the `cli()` helper's tool list);
  - Results tab podiums and tables;
  - a winner's certificate printed with `page.pdf({ format: 'A4', landscape: true })` has exactly one page (SC-006);
  - in print media with a grayscale filter, the certificate's text keeps 4.5:1 contrast and no element carries meaning by colour alone (SC-006);
  - verify a reference;
  - a participant's "Your certificates";
  - every request stays on this site.

  Extend `a11y.spec.ts` (Results, certificate and verify pages, both themes, both projects, 320 px) and `keyboard.spec.ts` (home → contest → Results → certificate → Print; verify).
- [X] T046 [P] Add `apps/worker/bench/results.bench-test.ts`:
  - 200 entrants × 17 boards (Members), finalised;
  - results summary, a board table, a certificate and verification, each cold, stored and memo: ≤ 8 ms median CPU, ≤ 45 queries, ≤ 3 queries on a hit;
  - the lifecycle step with nothing due: 1 query;
  - finalisation and one correction: rows written (≤ 10% of 100,000; SC-007).

  Record the figures in `docs/FREE_TIER_BUDGET.md`.
- [X] T047 [P] Docs:
  - `docs/results.md` for organisers: lifecycle and dates, adjustments with public reasons and private notes, the award preview, finalising, corrections and revisions, certificates and verification, deletion after final, and the post-deploy step for this engine version (`npm run scoring -- rebuild --all`: only engine-version differences, then apply it);
  - `README.md` status;
  - `docs/scoring.md` (segment deadlines, adjustments);
  - `docs/TRACEABILITY.md` 007 rows with their tests.
- [X] T048 Run the quickstart scenarios against a fresh local database and record the evidence in `specs/007-contest-results/checklists/requirements.md`, including the time taken from judging to published results with the command and its help alone (SC-005: under 10 minutes)
- [ ] T049 Run the full gate:
  - typecheck, lint, `npm test` (engine goldens included), e2e, build (bundle budget), the benches serially and `bench:preview`;
  - the radio-kit tests;
  - `git status` shows no forbidden files.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories → Polish.
- **Within Phase 2:**
  - T003 → T004;
  - T005 → T007 and T006 → T008 (engine, test-first);
  - T007 → T009 → T010;
  - T011 and T012 → T013 after T004.
- **By story:**
  - **US1:** needs Phase 2.
  - **US2:** needs US1 (judging) and T013.
  - **US3:** needs US2 (adjustments) and T008.
  - **US4 and US5:** need US3's record (T031, T032); they're independent of each other.
  - **US6:** after US1–US3's subcommands (T018, T025, T034).
- **Polish:** after all stories; T049 last.

```text
Setup ─► Foundational ─► US1 (MVP) ─► US2 ─► US3 ─┬─► US4 ─┐
                                                  └─► US5 ─┴─► US6 ─► Polish
```

## Parallel examples

- **Phase 2:** T005 ‖ T006 ‖ T011 ‖ T012 once T004 is done.
- **US1:** T014 ‖ T015, then T016 → T017 → T018.
- **US3:** T026 ‖ T027 ‖ T028 ‖ T029, then T030 → T031 → T032 → T033 → T034.
- **US4 ‖ US5:** T035–T038 alongside T039–T042.
- **Polish:** T044 ‖ T045 ‖ T046 ‖ T047.

## Implementation strategy

1. **MVP = US1:** contests open, close and go to judging on their own, with uploads and entries
   frozen.
2. **+ US2:** judges can correct the standings.
3. **+ US3:** awards decided and results published and frozen.
4. **+ US4:** everyone sees the results.
5. **+ US5:** certificates for the Christmas Dinner.
6. **+ US6:** a complete organiser command.
7. Commit at the end of each phase when the user asks.
