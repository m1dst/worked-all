---
description: "Task list for 008 Organiser Operations"
---

# Tasks: Organiser Operations

**Input**: Design documents from `specs/008-organiser-operations/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green.

**Paths**:
- Paths are relative to the Worked All repository root, except `radio-kit:` paths, which are in
  `L:\Projects\Radio\SDARC\radio-kit`.
- radio-kit changes are committed there locally, with no push, tag or release (memory:
  radio-kit-repo-private).
- War Machines (`L:\Projects\Radio\SDARC\WarMachines`) is read only.

**Never commit**:
- anything under `data/private/` (backups hold personal data);
- the real `cty.dat`, real logs, generated configs, or passphrases.

Test backups are of the synthetic test database only.

**Story order**: US1 (P1) → US2 (P1) → US4 (P1) → US5 (P1) → US3 (P2) → US6 (P3).
- US4's projection uses US3's preview, so US3's preview (T014) comes before US4's amend
  command (T020).
- US5 is independent of the others once the front door exists.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Add the root scripts `admin` (`tsx scripts/admin.ts`), `backup` (`tsx scripts/admin.ts backup`) and `restore` (`tsx scripts/admin.ts restore`) to `package.json`. Add `scripts/admin/**/*.test.ts` to the `worker` Vitest project in `vitest.config.ts`, and `admin.ts` and `admin/*.ts` (excluding tests) to `scripts/tsconfig.json`. Confirm `git check-ignore data/private/backups/x.sql` and `git check-ignore data/private/contests/x.json` both succeed.

---

## Phase 2: Foundational (blocks every story)

- [X] T002 Write `apps/worker/test/migration-0006.test.ts`. `contest_amendments` exists with index `contest_amendments_contest`, and its CHECKs hold. Each of these must be refused:
  - `from_hash = to_hash`;
  - `summary` empty or over 500 characters;
  - `reason` empty or over 300 characters;
  - `from_rules_json` over 262,144 characters.

  Update the table lists in `migration.test.ts` and the re-apply lists in `migration-0003/0004/0005` tests.
- [X] T003 Write `migrations/0006_amendments.sql` per data-model.md (rollback header). Add `contest_amendments` to `resetDb` in `apps/worker/test/helpers.ts` (T002 green)
- [X] T004 [P] Write `scripts/lib/is-main.ts` (true when the module is the process's entry file, Windows paths included) with a test in `scripts/admin/is-main.test.ts`. Change `scripts/{contest,refdata,entrants,scoring,archive,results}.ts` to `export async function main(argv = process.argv.slice(2)): Promise<number>` and run themselves only when `isMain(import.meta.url)`; behaviour unchanged (their tests stay green; `npm run entrants -- …` still works).
- [X] T005 Write `scripts/admin/dispatch.test.ts`:
  - each delegated group (contracts/cli.md table) maps to its runner and argument vector, for example `entrants show G4OED` → entrants `['entrants','show','G4OED']`, `members confirm 3` → refdata `['members','confirm','3']`, `contest register …` → refdata, `contest score …` → contest;
  - `admin` with nothing prints the groups;
  - `help results` lists results' commands;
  - an unknown group gives exit 2 and "Did you mean entrants?" for `entrant`;
  - run over the test D1, `admin entrants show <CALL>` prints the same text as `entrants show <CALL>`.
- [X] T006 Implement `scripts/admin.ts` and `scripts/admin/{args,help,dispatch}.ts`:
  - the shared option parser (as `scripts/results/commands.ts`);
  - the group table with one-line descriptions;
  - per-group command help;
  - Levenshtein "did you mean";
  - delegation to each runner's `main(argv)` with the options passed through;
  - a remote-write confirmation for the new write commands.

  T005 green.

---

## Phase 3: User Story 1 - One place to start, and a quick health check (P1) 🎯 MVP

**Goal**: `admin` as the front door; `admin status`.

**Independent test**: on a local database with two contests, a pending alias request, a staged
country file and no backup, `admin status` and `admin help` show it all.

- [X] T007 [P] [US1] Write `scripts/admin/status.test.ts`. Over the test D1, a report per data-model "Status report":
  - contests with status and next step (an overdue one marked);
  - re-score requests and pending jobs;
  - today's `usage_daily` rows with uploads paused at 70,000;
  - the latest country file version and age, and a staged row ("Action: a country file is waiting for confirmation");
  - the last members sync and held runs;
  - pending alias requests;
  - unused unexpired recovery codes;
  - the newest manifest in a temporary backups folder, or "Action: no backup yet", or "older than 30 days".

  Also: `--json` gives the same report; the report needs ≤ 12 queries; it writes nothing.
- [X] T008 [US1] Implement `scripts/admin/status.ts` (one D1 batch plus a backups-folder scan) and wire `admin status` (T007 green)

---

## Phase 4: User Story 2 - Set up next year's contest (P1)

**Goal**: new, check, rules, draft, publish.

**Independent test**: WAE 2028 from WAE 2027, checked, previewed as text, registered as a draft and
published.

- [X] T009 [P] [US2] Write `scripts/admin/contest-new.test.ts`:
  - `contest new --from wae-2027 --id wae-2028` writes a file to a temporary `--out` with id `wae-2028`, title "Worked All Europe 2028", every date moved one year, and the file validates;
  - without `--out`, the file goes to `data/private/contests/wae-2028.json` (a temporary repository root in the test), and an `--out` git doesn't ignore is refused with exit 1;
  - `--from` a registered contest id (not a preset) reads its stored rules from the test D1 and moves them;
  - `--year 2030` moves three years;
  - a contest with segments (ukei-2018 → 2019) moves every segment date and deadline;
  - 29 February moves to 28 February with a note;
  - refusals: an existing id or file without `--force`, an unknown `--from`, an invalid `--id`.
- [X] T010 [P] [US2] Write `scripts/admin/contest-check.test.ts`:
  - `contest check` prints "valid" or every issue with its JSON pointer (exit 1 on errors);
  - `contest rules <file>` equals `rulesViewToMarkdown(renderRules(...))` for the file;
  - `contest draft <file> --reason` registers a draft;
  - `contest publish <id> --reason` asks for confirmation (refused without an answer, done with `--yes`), moves it to published, and is audited;
  - publishing an invalid draft or a non-draft is refused.
- [X] T011 [US2] Implement `scripts/admin/contest-new.ts` (date shifting per research R4, validation, writing to `data/private/contests/<id>.json` by default, the shared git-ignore check on `--out`) (T009 green)
- [X] T012 [US2] Implement `contest check`, `rules`, `draft` and `publish` in `scripts/admin/contest.ts` (draft and publish through refdata's `contest register`) (T010 green)

---

## Phase 5: User Story 3 - See what rules would do (P2)

**Goal**: local previews against logs and stored contacts, writing nothing.

**Independent test**: a stored preview of WAE 2027's current rules equals its live board; a preview
of a draft against synthetic logs.

- [X] T013 [P] [US3] Write `scripts/admin/preview.test.ts`:
  - `--stored` for a registered contest (005's scripted season, with a 007 points adjustment) gives per-board standings equal to `/contests/wae-2027/boards/<b>` (SC-003);
  - award winners equal `awardsPreview`;
  - not-counted reasons are counted by code;
  - `--logs` with two synthetic ADIF files ranks the two stations;
  - a draft contest's `--stored` preview finds eligible players by the entry rules;
  - `--json` shape;
  - the database binding is wrapped to throw on any write, and the preview succeeds;
  - the same wrapper records row counts: no stored-preview query returns more than 1,000 rows, with a season seeded above 1,000 contacts so paging is exercised.
- [X] T014 [US3] Implement `scripts/admin/preview.ts` (research R5: sources, compile with versions in force or latest, map, reduce, adjust, rank, explain awards, reasons) and `contest preview` (T013 green)

---

## Phase 6: User Story 4 - Amend the rules of a running contest (P1)

**Goal**: audited amendments with diff, projection, re-scoring and the rules page.

**Independent test**: amend an open WAE 2027 (add a band); check the record, changelog, rules page
and a rebuild's agreement.

- [X] T015 [P] [US4] Write `apps/worker/test/contests/amend.test.ts` for `apps/worker/src/contests/amend.ts`:
  - **Validation refuses:**
    - judging and final;
    - a different id;
    - identical rules;
    - an open contest's start moved after now;
    - a closed contest's end moved after now;
    - a frozen contest's `uploadsCloseAt` changed;
    - an invalid document.
  - **`diffRules(old, new)`:** summarises period, contacts, entity and scoring, boards, awards and entry changes in plain lines (for example "Bands: added 4m").
  - **`summaryOf(lines)`:** at most 500 characters; when lines don't fit, it ends "and N more changes", and the audit detail keeps every line.
  - **`applyAmendment`, in one batch:**
    - updates the contest (rules, hash, times);
    - inserts `contest_amendments` with both hashes, the old document, the summary and the reason;
    - adds a changelog entry "Rules amended: …";
    - audits `contest.amend`;
    - bumps the contest version;
    - creates a job for every entry of the contest, active and withdrawn (cause `organiser`).
  - **After the jobs:** `rebuildContest` agrees with stored results (SC-004), with one of the season's entrants withdrawn before the amendment.
- [X] T016 [P] [US4] Write `apps/worker/test/public/rules-amendments.test.ts`. After an amendment, `GET /contests/wae-2027/rules` includes the amendment in the rendered changelog (kind `amendment`, date, summary), and the cache follows.
- [X] T017 [P] [US4] Write `scripts/admin/amend.test.ts`. `contest amend <id> <file> --reason`:
  - prints the diff, the rules-text line diff and the projected standings (rank and total changes, award winners before and after);
  - asks for the typed contest id (refused without, applied with `--yes`);
  - with `--now`, runs the jobs locally so the board shows the new rules at once;
  - refusals print the reason with exit 1.
- [X] T018 [US4] Implement `apps/worker/src/contests/amend.ts` (`validateAmendment`, `diffRules`, `summaryOf`, `amendmentStmts` with jobs for every entry whatever its status, `applyAmendment` calling refdata's `registerContest` first) (T015 green)
- [X] T019 [US4] Pass amendments to `renderRules({ changelog })` in `apps/worker/src/public/contest.ts` `rulesView` (the rules route's version already includes `rules_hash`) (T016 green)
- [X] T020 [US4] Implement `scripts/admin/amend.ts` (rules-text line diff, projection via T014's preview against current and amended rules, typed confirmation, `--now` via 007's `runEntrantJobs`) (T017 green)

---

## Phase 7: User Story 5 - Back up and restore (P1)

**Goal**: product-neutral backup and restore in radio-kit; Worked All uses them.

**Independent test**: back up a local database, restore it into a fresh one, and compare every
table; guards for non-empty targets, tampering and wrong passphrases.

- [X] T021 [P] [US5] radio-kit: write `radio-kit:src/ops/backup-crypto.test.ts`:
  - encrypt then decrypt round trip;
  - the header layout ("WABAK1" magic is the product's: the magic is a parameter, default "RKBAK1");
  - a wrong passphrase and any flipped byte throw `DecryptError`;
  - a passphrase under 12 characters is refused.
- [X] T022 [P] [US5] radio-kit: write `radio-kit:src/ops/backup.test.ts` and `restore.test.ts`, with a fake Wrangler runner and a Miniflare D1:
  - `dropOrder` puts children before parents for a schema with foreign keys;
  - `createBackup` writes the file and a manifest (format, versions, environment, database, `createdAt`, size, sha256, `rowCounts` for every user table excluding `_cf_%`/`sqlite_%`/`d1_migrations`, migrations);
  - `restoreBackup` refuses a tampered file before any change, refuses a manifest whose `migrations` include a name missing from `migrationsDir` (listing it), and refuses a non-empty target (any `keyTables` rows) without `forceOverwrite` and the matching `confirmName`;
  - with them, it takes a pre-restore backup first;
  - it drops in order, executes, migrates and verifies counts;
  - with the fake runner failing at the execute step, the report has `failed` with the step, the pre-restore file's path and the recovery command; with an empty target, no pre-restore path and the advice to restore again;
  - `dryRun` changes nothing.
- [X] T023 [US5] radio-kit: first verify with the installed Wrangler whether `wrangler d1 export --local --persist-to <dir>` works, and record the result in research R7. If it doesn't, local exports dump through `openD1` (schema from `sqlite_master`, then paged `INSERT` rows). Then implement `src/ops/{backup-crypto,drop-order,wrangler-runner,backup,restore}.ts` (research R7, re-derived from War Machines' scripts without changing them) and export them from `src/ops/index.ts`. Run the kit's typecheck, lint and tests, then commit locally in radio-kit ("feat(ops): product-neutral backup and restore") (T021, T022 green)
- [X] T024 [P] [US5] Write `scripts/admin/backup.test.ts`:
  - `admin backup --persist-to <tmp> --out <tmp>/data/private/backups` against a local test database writes a `worked-all-local-…sql` and manifest (format `worked-all-backup/1`);
  - `--out` inside the repository but not git-ignored is refused;
  - `--encrypt` with a passphrase from the prompt callback leaves only `.wabak` and the manifest;
  - without `--encrypt`, a backup with `--env remote` (fake runner) prints the unencrypted personal-data warning, and a local one doesn't;
  - a failed restore prints the pre-restore backup's path and the `npm run admin -- restore …` command to put it back;
  - `admin restore --file … --persist-to <fresh>` restores with counts matching;
  - restoring onto the populated database is refused, then succeeds with `--force-overwrite --confirm <name>` after writing a pre-restore backup;
  - a wrong passphrase changes nothing.
- [X] T025 [US5] Implement `scripts/admin/{backup,restore}.ts` with Worked All's product parameters (format `worked-all-backup/1`, key tables `players`, `contests`, `contacts`, migrations `migrations/`). Add the git-ignore check (shared with `contest new`), the hidden passphrase prompt, the unencrypted-remote-backup warning, the recovery output on a failed restore, and a write-allowance warning on remote restores from the manifest's row counts (T024 green)

---

## Phase 8: User Story 6 - Know what to do and when (P3)

- [X] T026 [US6] Write `docs/OPERATIONS.md` (research R9):
  - the season calendar with commands;
  - "what to do when…" for failed uploads, country-file changes, recovery, deletion, removal from past results, results corrections, lost passphrases and restoring;
  - backups (quiet times, encryption recommended for anything leaving the computer, keeping passphrases in the club's password manager);
  - recovering from a restore that failed part-way (the pre-restore backup, then point-in-time recovery);
  - where the club's own contest files live (`data/private/contests/`, kept with the backups, not in the repository);
  - follow-ups for the owner: War Machines adopting the kit's backup and restore, and pinning radio-kit's first tag (the recorded constitution VI exception);
  - the platform's point-in-time recovery, with its Free-plan window and write accounting checked against Cloudflare's current documentation and the source cited.

  Link it from README and the existing organiser guides.
- [X] T027 [US6] Write `scripts/admin/runbook.test.ts`: every `npm run admin -- …` command named in `docs/OPERATIONS.md` parses to a known group and command (SC-001)

---

## Phase 9: Polish & cross-cutting

- [X] T028 [P] Write `scripts/admin/no-private-files.test.ts` (SC-008; constitution II): `contest new`, `backup` and `restore`'s pre-restore backup refuse to write outside git-ignored paths. A run of all three with default paths in a temporary repository leaves `git status --porcelain` empty.
- [X] T029 [P] e2e:
  - `tests/e2e/amend.spec.ts`: register a copy of WAE 2027, amend it with the admin CLI (`cli('admin', …)`; widen the helper), and check the rules page shows "Rules amended" with its summary;
  - `tests/e2e/restore.spec.ts` (desktop project only): back up the e2e database's leaderboard state, restore into a fresh state directory, and compare the board's JSON (SC-005).
- [X] T030 [P] Docs:
  - `docs/TRACEABILITY.md` 008 rows;
  - README status;
  - `docs/FREE_TIER_BUDGET.md` (backup reads, restore writes, preview reads, status queries).
- [X] T031 Run the quickstart scenarios against a fresh local database and record the evidence in `specs/008-organiser-operations/checklists/requirements.md`, including the time for scenario 2 (SC-002 under 10 minutes) and a backup of a season-sized local database (SC-007 under 2 minutes).
- [ ] T032 Run the full gate:
  - typecheck, lint, `npm test`, e2e, build, the benches serially on an idle machine (closing 007's T049) and `bench:preview`;
  - the radio-kit tests;
  - `git status` in both repositories shows no forbidden files.

  **Status (2026-12-02):** done except the CPU benches, so T032 stays open.
  - Passing: typecheck, lint, `npm test` (950 tests), e2e (61 passed, 3 skipped), build (94.6 KB
    gzipped), bench-node, `bench:preview` and radio-kit's tests (294). `git status` is clean of
    forbidden files in both repositories; War Machines is unchanged.
  - Still failing: the real-country-file CPU benches in bench-workers and bench-worker are 10–30%
    over their limits (4.6 ms against 4; 8.25 against 8; 9 against 8). The same pattern was seen in
    007, with War Machines' `workerd` processes running. 008 changed no hot path.
  - Re-run them on an idle machine to close this task and 007's T049.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories → Polish.
- **Within Phase 2:** T002 → T003; T004 → T005 → T006.
- **By story:**
  - **US1:** needs T006.
  - **US2:** needs T006.
  - **US3:** needs T006.
  - **US4:** needs T003 and US3's T014 (the projection).
  - **US5:** T021 ‖ T022 → T023 → T024 → T025; needs T006.
  - **US6:** after US1–US5.
- **Polish:** after all stories; T032 last.

```text
Setup ─► Foundational ─► US1 (MVP) ─┬─► US2
                                    ├─► US3 ─► US4
                                    └─► US5
                                              └─► US6 ─► Polish
```

## Parallel examples

- **Phase 2:** T002 ‖ T004.
- **After T006:** T007 ‖ T009 ‖ T010 ‖ T013 ‖ T021 ‖ T022.
- **US4:** T015 ‖ T016 ‖ T017, then T018 → T019 → T020.

## Implementation strategy

1. **MVP = US1:** one front door and the health check.
2. **+ US2:** next year's contest in minutes.
3. **+ US3 and US4:** previews, then audited amendments.
4. **+ US5:** backups, through the shared kit.
5. **+ US6:** the runbook.
6. Commit at the end of each phase when the user asks.
