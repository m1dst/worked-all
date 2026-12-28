# Requirements traceability

Maps every functional requirement (FR) and success criterion (SC) to the tests that verify it
(constitution, "Development Workflow"). Status: **planned** (no test yet), **partial**, or **covered**.
Updated by each feature's closing task (001 T089, 002 T086).

## 001 radio-kit shared foundations

Kit tests live in the separate `radio-kit` repository (`src/**/*.test.ts`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-003 (repository, modules, releases) | `radio-kit/package.json` exports; `radio-kit/test/release-check.test.ts`; kit ADRs 0001–0003 (018) | covered (local; tags are the owner's) |
| FR-004 pin check in each product's CI | `radio-kit/src/ops/kit-pin.test.ts`; Worked All and War Machines `check:kit-pin` (018) | covered (local mode until the tag) |
| FR-005 the kit's own CI | `radio-kit/.github/workflows/ci.yml` (lint, format, typecheck, tests, audit; kit PR #9); `npm run release:check` locally (018) | covered: hosted CI on every PR and push to main, required by branch protection on `main` (2026-12-14) |
| FR-010 extended ADIF fields | `radio-kit/src/adif/extended-fields.test.ts` | covered (local) |
| FR-011 normalisation identical to War Machines | `radio-kit/src/ham/ham.test.ts`, `radio-kit/src/adif/adif.test.ts` | covered (local) |
| FR-012 product-specific code stays in War Machines | `radio-kit/src/ham/ham.test.ts` (mode-rule helpers removed) | partial |
| FR-020–FR-024, FR-028 country file parse, lookup, WPX, version, continent | `radio-kit/src/dxcc/dxcc.test.ts` | covered (local) |
| FR-025 reference corpus | `radio-kit/src/dxcc/corpus.test.ts`, `compile-view.test.ts`; `radio-kit/docs/corpus/cty-VER20261130.md` (020) | covered (local; 7,615/7,615) |
| FR-026 lookup performance | `radio-kit/bench/dxcc.bench-test.ts` (`npm run bench`, workerd; 020) | covered (local): load about 2 ms (target settled at 3 ms), 500 lookups about 0.3 ms |
| FR-027 updater | `radio-kit/src/dxcc/update.test.ts` (003) | covered (local) |
| FR-030–FR-034 sign-in, HTTP, imports, schema | `radio-kit/src/{auth,http,imports}/*.test.ts`, `radio-kit/test/schema.sql` (004, 005) | covered (local) |
| FR-031 War Machines' existing names | `radio-kit/src/auth/auth.test.ts` (golden `__golden__/war-machines.json`); War Machines `apps/worker/test/identity.test.ts` (017) | covered (local) |
| FR-040–FR-041 organiser tooling, War Machines unchanged | `radio-kit/src/ops/*.test.ts` (008, 009); War Machines `scripts/test/characterise-ops.test.ts` (017) | covered (local) |
| FR-042 one product never touches another's installation | `radio-kit/src/ops/isolation.test.ts`, `src/auth/identity.test.ts`; Worked All `scripts/ops/{deploy,doctor}.node.test.ts`; War Machines `scripts/test/{unit,integration}.test.ts` (018) | covered (local) |
| FR-050 web building blocks | `radio-kit/src/web/web.test.tsx` (004) | covered (local) |
| FR-060–FR-061 War Machines on the kit, its own governance | War Machines spec 011 and `ci:local` after each stage (017) | covered: War Machines in production on the kit since 2026-12-04 (v0.1.0, now v0.3.0); the before/after record is T090 |
| FR-062–FR-063 no copies in either product | `check:no-duplicates` in both products (018); War Machines' copies removed (017) | covered (local; the tag is T059, owner) |
| SC-001 War Machines' tests pass, no player signs in again | War Machines `ci:local` and CI (main `e84a0fe` green); `apps/worker/test/identity.test.ts` pins the `WM` key prefix, crypto domain and cookie | covered: expectations changed only for War Machines 011's accepted differences D1–D10 (owner-approved, FR-006/FR-010), chiefly D4's import protocol; the rest moved with the ADIF code into the kit |
| SC-002 no generic code in two places | `check:no-duplicates` in both products | covered (2026-12-14: Worked All 1,697 files, War Machines 484, 0 copies) |
| SC-003 reference corpus | `npm run corpus -- --cty .cache/cty.dat` in `radio-kit` | covered (2026-12-14: 7,615/7,615, `VER20261130`; DL1ABC → Germany EU 14/28, F/M1DST/P → France WPX F0, MM0XYZ/MM → none) |
| SC-004 a 500-QSO batch within the per-request budget | `radio-kit/bench/dxcc.bench-test.ts`; Worked All `bench/engine.bench-test.ts`, `apps/worker/bench/scoring.bench-test.ts`; docs/FREE_TIER_BUDGET.md | covered (2026-12-14: table load 1.74 ms, 500 lookups 0.175 ms; Worked All benches all pass) |
| SC-005 a fix reaches both products by one tag and one line each | kit tags v0.1.0–v0.9.0; bump commits such as `9c6611b`, `cabe56f`, `9b935b6` change only the dependency line and the lock file | covered (Worked All through v0.9.0, War Machines through v0.3.0, both CIs green) |
| SC-006 a fork builds from its own kit fork | — | not run: forking needs a second account or organisation (001 T088) |
| SC-007 production deployment with no data change | — | not recorded: War Machines has run on the kit in production since 2026-12-04, but no before/after comparison was taken, and backups from before the switch don't restore (War Machines 011 D3) (001 T090) |

## 002 contest rules engine

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 schema version | `test/validator/cases.json` (wrong schema version) | covered |
| FR-002 structural and semantic validation with located messages | `test/validator/validator.test.ts`, `test/validator/cases.json` | covered |
| FR-003 warnings | `test/validator/cases.json` (warning cases) | covered |
| FR-004 no executable content; named patterns only | `test/validator/validator.test.ts` (determinism and safety), `test/unit/operators.test.ts` | covered |
| FR-005 rules hash | `test/unit/merge-reduce.test.ts` | covered |
| FR-010 contact filter | `test/unit/map.test.ts` | covered |
| FR-011 fields | `test/unit/enrich.test.ts` | covered |
| FR-012 operators | `test/unit/operators.test.ts` | covered |
| FR-013 classifications | `test/unit/dimensions.test.ts` | covered |
| FR-020 entity and valid set | `test/unit/map.test.ts`, `test/unit/us7.test.ts`, `test/golden/presets.test.ts` | covered |
| FR-021 credit dimensions | `test/unit/map.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-022 points, functions, multipliers | `test/unit/us7.test.ts` | covered |
| FR-023 totals (sum, best, count, × distinct, group multiplier) | `test/unit/merge-reduce.test.ts`, `test/unit/us7.test.ts`, `test/unit/group-multiplier.test.ts` | covered |
| FR-024 bonuses | `test/unit/us7.test.ts` | covered |
| FR-025 periods | `test/unit/us7.test.ts`, `test/golden/presets.test.ts` (2015–2018) | covered |
| FR-026 declarations and custom fields | `test/unit/us7.test.ts`, `test/golden/presets.test.ts` (2015, 2017) | covered |
| FR-027 no Scrabble function | `test/unit/registry-coverage.test.ts` | covered |
| FR-030, FR-031 purity and stable ordering | `test/property/partition.test.ts`, `test/unit/merge-reduce.test.ts` | covered |
| FR-032 reference-data policy and reclassify | `test/unit/us7.test.ts` | covered |
| FR-040 incremental = full rebuild | `test/property/partition.test.ts` (1,000 runs) | covered |
| FR-041 same results in every runtime | `test/runtime/presets.runtime.test.ts` (Node, workerd, jsdom) | covered |
| FR-050 leaderboards | `test/unit/boards.test.ts` | covered |
| FR-051 ranking and tie-breaks | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-052 awards and one-award policy | `test/unit/rank-awards.test.ts`, `test/golden/boards-awards.test.ts` | covered |
| FR-060 explanations | `test/unit/explain.test.ts`, `test/property/explain-consistency.test.ts` | covered |
| FR-061 rules text | `test/unit/rules-text.test.ts`, `test/golden/rules-text.test.ts`, `test/unit/registry-coverage.test.ts` | covered (en-GB; golden for wae-core) |
| FR-070 historical presets | `test/golden/presets.test.ts` | covered (12 historical schemes; full reference lists arrive with feature 003) |
| FR-071 WAE 2027 preset | `test/golden/presets.test.ts` (wae-2027) | covered |
| FR-072 fixtures, expected results and rules text per preset | `test/golden/presets.test.ts`, `scripts/make-preset-fixtures.ts` | covered (13 presets) |
| SC-001 every scheme as data, 100% of fixture results | `test/golden/presets.test.ts`, `test/runtime/presets.runtime.test.ts` | covered (12 historical schemes and WAE 2027; no scheme-specific code; scored against the full shipped lists since 003 T059) |
| SC-002 incremental equality | `test/property/partition.test.ts` | covered (1,000 runs) |
| SC-003 server budget | `bench/engine.bench-test.ts` (`npm run bench`), docs/FREE_TIER_BUDGET.md | covered, load-sensitive: workerd 3.3–4.0 ms < 4 ms on a quiet workstation; 4.0–5.5 ms while other programs load the CPU (2026-12-01, same code). Run on a quiet machine or a dedicated CI runner |
| SC-004 browser preview | `scripts/bench-preview.ts` (`npm run bench:preview`) | covered (1.7–2.3 s < 5 s at 4× throttling) |
| SC-005 every outcome explained | `test/unit/explain.test.ts`, `test/property/explain-consistency.test.ts` | covered |
| SC-006 organiser builds a scheme in under an hour | — | planned (T083, organiser drill) |
| SC-007 club review of the WAE 2027 rules page | — | planned (T084) |
| SC-008 reproduce the 2025 table | — | blocked: no historic contest data exists (T082). Substitute evidence: `test/real-data/scrabble-2026.test.ts` (T087) replays 41,859 real 2026 club QSOs with every difference attributed to a cause |

## 003 reference data

Worker tests run in workerd over Miniflare D1 (`apps/worker/test/`, `scripts/refdata/`); pure tests
in Node (`packages/refdata/test/`); budgets with `npm run bench` (`apps/worker/bench/`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 check at least daily, accept only complete, newer, sane files | `apps/worker/test/jobs.test.ts`, `country-stages.test.ts`, `country-faults.test.ts`; `radio-kit/src/dxcc/update.test.ts` | covered |
| FR-002 version, date, source, time, change summary | `country-stages.test.ts`, `radio-kit/src/dxcc/diff.test.ts` | covered |
| FR-003 refusals kept, version in force unchanged | `country-faults.test.ts` | covered |
| FR-004 apply to following open contests, re-score affected contacts | `country-stages.test.ts`, `country-two-versions.test.ts`, `packages/refdata/test/{unit,property}/country*.test.ts` | covered (re-scoring by 005: `rescore-scan.test.ts`, `reproducible-005.test.ts`) |
| FR-005 pinned versions kept; can't open on a missing version | `contest-policy.test.ts`, `country-stages.test.ts`, `versions-in-force.test.ts` | covered |
| FR-006 frozen when uploads close | `contest-policy.test.ts`, `versions-in-force.test.ts`, `reproducible.test.ts` | covered |
| FR-007 real country file never committed | `.gitignore` (`*.dat`, `.cache/`); synthetic fixtures only | covered |
| FR-010 daily members sync from the configured sheet | `members-sync.test.ts`, `jobs.test.ts` | covered |
| FR-011 callsigns only; URL secret | `privacy.test.ts`, `packages/refdata/test/unit/callsigns.test.ts` | covered |
| FR-012 validation, normalisation, duplicates | `callsigns.test.ts`, `members-sync.test.ts` | covered |
| FR-013 sync report | `members-sync.test.ts`, `scripts/refdata/commands.test.ts` | covered |
| FR-014 organiser overrides survive syncs | `overrides.test.ts`, `packages/refdata/test/unit/sync.test.ts` | covered |
| FR-015 hold syncs removing more than 20% (per club for invited) | `sync.test.ts`, `import.test.ts`, `members-sync.test.ts` | covered |
| FR-016 dated history; QSO time or now | `sync.test.ts`, `property/sync.property.test.ts`, `snapshot.test.ts`, `members-sync.test.ts` | covered |
| FR-017 invited clubs with groups | `invited.test.ts`, `import.test.ts`, `invited-groups.test.ts` | covered |
| FR-018 list changes re-score affected contests | `members-sync.test.ts`, `overrides.test.ts` | covered (re-scoring by 005: `rescore-scan.test.ts`) |
| FR-019 lists visible to signed-in entrants only | `versions-in-force.test.ts` (`listSizes`, `listMembersAt`) | partial by design: the HTTP access rules come with features 004 and 006 |
| FR-020 shipped lists with version, source, count | `packages/refdata/test/unit/shipped.test.ts` | covered |
| FR-021 full lists for the historical presets | `packages/rules-engine/test/golden/presets.test.ts`, `test/runtime/presets.runtime.test.ts` | covered (002 T081) |
| FR-022 Maidenhead sets computed from the definition | `packages/rules-engine/test/unit/maidenhead-set.test.ts` | covered |
| FR-023 a changed shipped list is a new version; old versions kept | `shipped.test.ts` | covered |
| FR-030 snapshot for any contest and moment | `versions-in-force.test.ts`, `assemble.test.ts` | covered |
| FR-031 results record the versions they were scored with | `versions-in-force.test.ts` | covered (`scores.versions_json`, `imports-005.test.ts`, `reproducible-005.test.ts`) |
| FR-032 rebuild reproduces results exactly | `reproducible.test.ts` | covered |
| FR-033 versions in use never deleted | `prune.test.ts` | covered |
| FR-040 organiser operations | `scripts/refdata/commands.test.ts` | covered |
| FR-041 who, when, what, why | `audit.test.ts`, `overrides.test.ts`, `commands.test.ts` | covered |
| FR-042 available without the public website | `scripts/refdata/commands.test.ts` (runtime-neutral commands; `npm run refdata`) | covered |
| FR-050 within Free-plan limits | `apps/worker/bench/{country-stages,sync,refdatafor,daily-budget}.bench-test.ts` | covered (see docs/FREE_TIER_BUDGET.md; the cold table load is load-sensitive) |
| SC-001 new file in use within 48 h, in changelogs | `country-stages.test.ts` (about 7 h from the check that finds it) | covered (005 `rescore-scan.test.ts` completes the changelog) |
| SC-002 bad files and sheets never replace data in force | `country-faults.test.ts`, `members-faults.test.ts` | covered |
| SC-003 sheet changes within 24 h; overrides survive | `members-sync.test.ts`, `overrides.test.ts` | covered |
| SC-004 rebuild a closed contest exactly | `reproducible.test.ts` | covered |
| SC-005 presets score with full lists | `presets.test.ts`, `presets.runtime.test.ts` | covered |
| SC-006 ≤ 10% of daily writes; per-invocation limits | `daily-budget.bench-test.ts` (179 rows on a normal day), `country-stages.bench-test.ts` | covered |
| SC-007 no personal data but callsigns | `privacy.test.ts` | covered |
| SC-008 why a callsign is a member, or its country changed | `scripts/refdata/why.test.ts` | covered |

## 004 entrants and entry

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-003 register a callsign, unique, key shown once | `apps/worker/test/register.test.ts`; `radio-kit/src/auth/{auth,compat}.test.ts`; `apps/web/src/pages/auth.test.tsx`; `tests/e2e/register-signin.spec.ts` | covered |
| FR-004–FR-005 sign in, sessions, sign out, replace key | `apps/worker/test/sessions.test.ts`; `tests/e2e/register-signin.spec.ts`, `keyboard.spec.ts` | covered |
| FR-006–FR-009 registration modes, human check, rate limits, callsigns never reopened | `apps/worker/test/registration-modes.test.ts`, `register.test.ts`, `sessions.test.ts`, `recover.test.ts`, `deletion.test.ts` | covered |
| FR-010–FR-011 organiser-issued recovery | `scripts/entrants/recovery.test.ts`; `apps/worker/test/recover.test.ts`; `tests/e2e/recover.spec.ts` | covered |
| FR-012–FR-014 aliases | `apps/worker/test/aliases.test.ts`; `scripts/entrants/aliases.test.ts` | covered (the re-score itself is 005's) |
| FR-015–FR-017, FR-019, FR-021–FR-023 entries, eligibility, groups, declarations, first upload, entrant context | `apps/worker/test/entries.test.ts`, `declarations.test.ts`, `entry-services.test.ts`; `packages/rules-engine/test/unit/check-entry.test.ts`; `apps/web/src/pages/enter.test.tsx`; `tests/e2e/enter-contest.spec.ts` | covered |
| FR-018 an incomplete entry's contacts are not scored | `entry-services.test.ts` (`activeEntries` excludes incomplete entries) | covered (`entry-hooks-005.test.ts`, `standings.test.ts`) |
| FR-020 automatic entry on first upload | `entry-services.test.ts` (`ensureEntry`) | covered (`entry-hooks-005.test.ts`) |
| FR-024–FR-025 short-wave listener entry withdrawn (D12) | `packages/rules-engine/test/unit/d12.test.ts`; golden presets unchanged (`test/golden/*`) | covered |
| FR-026–FR-027 organiser operations, audit | `scripts/entrants/{entrants,entries-admin,registration,aliases,recovery}.test.ts` | covered |
| FR-028 suspension | `scripts/entrants/entrants.test.ts`; `sessions.test.ts` | covered (`imports-005.test.ts` refusals) |
| FR-029 own data | `apps/worker/test/account.test.ts`; `apps/web/src/pages/account.test.tsx`; `tests/e2e/account.spec.ts` | covered |
| FR-030 deletion | `apps/worker/test/deletion.test.ts`; `tests/e2e/account.spec.ts` | covered (`rescore-scan.test.ts` deletes contacts and results, also with only final contests or no entry) |
| FR-013 re-score on alias change | `aliases.test.ts` (request written) | covered (`rescore-scan.test.ts`) |
| FR-031–FR-033 privacy, secrets, origin checks, sizes, headers | `apps/worker/test/privacy-004.test.ts`, `http-skeleton.test.ts`; `radio-kit/src/http/http.test.ts`; `tests/e2e/a11y.spec.ts` (page CSP) | covered |
| FR-034 budget and clean-up | `apps/worker/bench/endpoints.bench-test.ts`; `apps/worker/test/prune.test.ts` | covered |
| FR-035 no public entrant list | `apps/worker/test/entries.test.ts` | covered |
| FR-036–FR-040 site frame, theme, accessibility, key dialog, no third parties | `apps/web/src/contrast.test.ts`, `frame/frame.test.tsx`; `radio-kit/src/web/web.test.tsx`; `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts` | covered |
| SC-001 register and enter in under 2 minutes on a phone | `tests/e2e/dress-rehearsal.spec.ts` (scripted, phone width) + manual walk-through (quickstart, T084) | covered (scripted) / manual |
| SC-002 one claim per callsign under concurrency | `register.test.ts` (100 concurrent) | covered |
| SC-003 no secrets or personal data stored | `privacy-004.test.ts` | covered |
| SC-004 recovery in one command and one action | `recover.test.ts`; `tests/e2e/recover.spec.ts` | covered |
| SC-005 eligibility matches the rules page | `packages/rules-engine/test/unit/entry-eligibility-presets.test.ts` | covered |
| SC-006 WAE 2027 dress rehearsal | `tests/e2e/dress-rehearsal.spec.ts` | covered |
| SC-007 every organiser change audited | `scripts/entrants/*.test.ts` | covered |
| SC-008 key guessing infeasible; no lockout of the owner (ADR-0026) | `sessions.test.ts`; radio-kit `src/auth/auth.test.ts` | covered |
| SC-009 endpoints within Free-plan limits | `apps/worker/bench/endpoints.bench-test.ts` (0.4–0.7 ms CPU, ≤ 10 queries) | covered |
| SC-010 deletion changes no one else's results | `deletion.test.ts` | covered |
| SC-011 accessibility checks pass | `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts`; `contrast.test.ts` | covered |
| SC-012 presets unchanged after D12 | golden presets (`packages/rules-engine/test/golden/*`) | covered |

## 005 log upload and multi-contest scoring

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-005 reading and previewing a log in the browser | `apps/web/src/upload/preview.test.ts`, `apps/web/src/pages/upload.test.tsx`; `tests/e2e/upload.spec.ts`; `npm run bench:preview` | covered |
| FR-006–FR-014 sending, storing, mapping, winners, finish, limits | `apps/worker/test/imports-005.test.ts`, `scoring/winners.test.ts`, `scoring/core.test.ts`, `bootstrap.test.ts`, `migration-0003.test.ts`; radio-kit `src/imports/imports.test.ts`, `src/web/send-import.test.ts` | covered |
| FR-008 replace | `apps/worker/test/replace.test.ts`; `tests/e2e/replace.spec.ts` | covered |
| FR-015–FR-017 entry hooks | `apps/worker/test/entry-hooks-005.test.ts`, `rescore-scan.test.ts` (declarations completed later); `apps/web/src/pages/upload.test.tsx` | covered |
| FR-018–FR-020 re-scoring and the organiser's rebuild | `apps/worker/test/scoring-jobs.test.ts`, `rescore-scan.test.ts`, `cron-005.test.ts`, `reproducible-005.test.ts`; `scripts/scoring/commands.test.ts` | covered |
| FR-021 Free-plan budget and the daily write guard | `apps/worker/test/quota.test.ts`; `apps/worker/bench/{scoring,busy-day,rescore-capacity}.bench-test.ts` | covered (figures in `docs/FREE_TIER_BUDGET.md`) |
| FR-022–FR-023 custom values and hand entry | `apps/worker/test/custom-values.test.ts`; `apps/web/src/pages/custom-values.test.tsx`; `tests/e2e/custom-values.spec.ts` | covered |
| FR-024–FR-026 history, explanations, accessibility | `apps/worker/test/my-contacts.test.ts`; `apps/web/src/pages/my-contacts.test.tsx`; `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts` | covered |
| SC-001 preview and upload times | `npm run bench:preview` (2.3 s at 4×); `tests/e2e/upload.spec.ts` (2,000 contacts in ≈ 3 s locally) | covered |
| SC-002 incremental equals rebuild | `apps/worker/test/scoring/property.test.ts` (200 runs, WAE 2027 and Members), `scoring/winners.test.ts` | covered |
| SC-003 preview equals result | `apps/worker/test/imports-005.test.ts`, `replace.test.ts` (preview against the live endpoints) | covered |
| SC-004 idempotent | `apps/worker/test/imports-005.test.ts`; radio-kit `imports.test.ts` | covered |
| SC-005 re-scoring capacity (restated: 140,000 a day) | `apps/worker/bench/rescore-capacity.bench-test.ts` | covered as restated |
| SC-006 per-request budget | `apps/worker/bench/scoring.bench-test.ts` | covered (batches of 125; adaptive job steps) |
| SC-007 daily writes (restated: ≈ 24,000 contacts a day) | `apps/worker/bench/busy-day.bench-test.ts`, `apps/worker/test/quota.test.ts` | covered as restated |
| SC-008 byte-identical rebuild | `apps/worker/test/reproducible-005.test.ts`; `scripts/scoring/commands.test.ts` | covered |
| SC-009 privacy | `apps/worker/test/privacy-005.test.ts`; `apps/web/src/pages/upload.test.tsx` (batch bodies) | covered |
| SC-010 accessibility | `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts` (both themes, desktop and phone) | covered |

## 006 public site

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-002 home: contests, countdown, top five, calls to action | `apps/worker/test/public/home-contest.test.ts`; `apps/web/src/pages/home-contest.test.tsx`; `tests/e2e/public.spec.ts` | covered |
| FR-003–FR-004 contest page tabs, rules, changelog | `apps/worker/test/public/home-contest.test.ts` (rules equal the engine's); `apps/web/src/pages/home-contest.test.tsx` | covered |
| FR-005 activity labels, entrants on a leaderboard only | `apps/worker/test/public/home-contest.test.ts`; `apps/worker/test/privacy-006.test.ts` | covered |
| FR-006–FR-007 ranked at read time; withdrawn and deleted hidden | `apps/worker/test/public/boards.test.ts`, `apps/worker/test/standings.test.ts`; `tests/e2e/public.spec.ts` (a withdrawal leaves the board) | covered |
| FR-008, FR-010 board switcher, search, sorting | `apps/web/src/pages/leaderboard.test.tsx`; `tests/e2e/public.spec.ts`, `keyboard.spec.ts` | covered |
| FR-009 movement against the weekly snapshot | `apps/worker/test/public/snapshot.test.ts`; `apps/web/src/pages/leaderboard.test.tsx` | covered |
| FR-011 new scores within 1 minute | `apps/worker/test/public/versions.test.ts`, `cache.test.ts`, `boards.test.ts`, `entrant.test.ts` (follows new scores) | covered |
| FR-012–FR-016 entrant pages: score card, grid, map, what you need next, links | `apps/worker/test/public/entrant.test.ts`; `apps/web/src/pages/entrant.test.tsx`, `account.test.tsx`; `tests/e2e/public.spec.ts` | covered |
| FR-017 Hall of Fame by year | `apps/worker/test/public/hall-of-fame.test.ts`; `apps/web/src/pages/hall-of-fame.test.tsx`; `tests/e2e/hall-of-fame.spec.ts` | covered |
| FR-018–FR-020, FR-028 archive import, validation, atomic replace, audit, removal | `packages/refdata/test/unit/archive.test.ts`; `scripts/archive/commands.test.ts`; `apps/worker/test/public/hall-of-fame.test.ts` | covered |
| FR-021 archived schemes read-only and as imported | `apps/worker/test/public/hall-of-fame.test.ts` (row for row); `tests/e2e/hall-of-fame.spec.ts` | covered |
| FR-022 archive files outside the repository | `.gitignore` (`data/private/`); T040 `git status` check | covered |
| FR-023 Help: loggers, station rules, FAQs | `apps/web/src/pages/hall-of-fame.test.tsx` (Help) | covered |
| FR-024 frame, themes, WCAG 2.2 AA, 320 px | `tests/e2e/a11y.spec.ts` (006 pages, both themes, both projects, 320 px), `keyboard.spec.ts`; `apps/web/src/contrast.test.ts` | covered |
| FR-025 no requests to other sites | `tests/e2e/public.spec.ts`, `a11y.spec.ts` | covered |
| FR-026 public without signing in; own parts signed in | `apps/worker/test/public/entrant.test.ts` (`/me/next` needs a session); `tests/e2e/public.spec.ts` | covered |
| FR-027 Free plan per request | `apps/worker/bench/public.bench-test.ts` | covered |
| SC-001 two clicks, 2 s on a throttled phone | `tests/e2e/public.spec.ts` (274 ms after one click, 335 ms full load) | covered |
| SC-002 ranks equal the engine's | `apps/worker/test/public/boards.test.ts` (scripted season), `apps/worker/test/standings.test.ts` | covered |
| SC-003 new score within 1 minute | `apps/worker/test/public/versions.test.ts`, `entrant.test.ts`; `tests/e2e/public.spec.ts` | covered |
| SC-004 Free plan with 200 entrants and 3 contests; 10,000 views a day | `apps/worker/bench/public.bench-test.ts` (≤ 8 ms, ≤ 45 queries, ≤ 70% of rows read) | covered |
| SC-005 no contact-level or hidden data | `apps/worker/test/privacy-006.test.ts`; `apps/worker/test/public/entrant.test.ts` | covered |
| SC-006 archive identical to its file; bad files refused | `apps/worker/test/public/hall-of-fame.test.ts`; `packages/refdata/test/unit/archive.test.ts` | covered |
| SC-007 accessibility | `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts` | covered |
| SC-008 nothing from other sites | `tests/e2e/public.spec.ts`, `a11y.spec.ts` | covered |

## 007 contest lifecycle and results

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-002 timed transitions, catch-up, audit, changelog | `apps/worker/test/lifecycle/transitions.test.ts` | covered |
| FR-003 freezes from judging | `apps/worker/test/lifecycle/freeze.test.ts` | covered |
| FR-004 period upload deadlines (engine 0.5.0) | `packages/rules-engine/test/unit/segment-deadline.test.ts`, `test/validator/cases.json`; `apps/worker/test/segment-deadline-005.test.ts` | covered |
| FR-005, FR-018 finalising by the organiser; never back | `apps/worker/test/results/finalise.test.ts`, `results/frozen.test.ts`; `scripts/results/commands.test.ts` | covered |
| FR-006 advance overdue steps | `scripts/results/commands.test.ts` | covered |
| FR-007–FR-013 adjustments, undo, refusals | `apps/worker/test/results/adjust.test.ts`, `results/apply.test.ts`, `results/explain-adjusted.test.ts`; `apps/web/src/pages/entrant.test.tsx`, `leaderboard.test.tsx` | covered |
| FR-014, FR-017 award preview with decisions; segments | `packages/rules-engine/test/unit/award-decisions.test.ts`; `apps/worker/test/results/awards-preview.test.ts` | covered |
| FR-015 one unchanging record, published at once | `apps/worker/test/results/finalise.test.ts` (interrupted run) | covered |
| FR-016, FR-020 frozen after final; deletion keeps results | `apps/worker/test/results/frozen.test.ts`, `scoring/final-guard.test.ts`, `public/certificates.test.ts` | covered |
| FR-019, FR-022 corrections as revisions | `apps/worker/test/results/correct.test.ts`, `public/results.test.ts`; `apps/web/src/pages/results.test.tsx` | covered |
| FR-021, FR-023, FR-024 Results tab, pending messages, Hall of Fame and home winners | `apps/worker/test/public/results.test.ts`; `apps/web/src/pages/results.test.tsx`; `tests/e2e/results.spec.ts` | covered |
| FR-025 no contact-level data or private notes | `apps/worker/test/privacy-007.test.ts` | covered |
| FR-026–FR-029 certificates, privacy of participation, verification | `apps/worker/test/public/certificates.test.ts`; `apps/web/src/pages/certificate.test.tsx`; `tests/e2e/results.spec.ts` | covered |
| FR-030, FR-031 organiser command, confirmation, R14 warning | `scripts/results/commands.test.ts` | covered |
| FR-032 accessibility, no other sites | `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts`, `results.spec.ts` | covered |
| FR-033 Free plan | `apps/worker/bench/results.bench-test.ts` | covered |
| SC-001 transitions within one tick | `apps/worker/test/lifecycle/transitions.test.ts` | covered |
| SC-002 adjustments equal a rebuild | `apps/worker/test/results/rebuild-property.test.ts` (60 random operations) | covered |
| SC-003 awards equal the engine | `apps/worker/test/results/awards-preview.test.ts`; `packages/rules-engine/test/unit/award-decisions.test.ts` | covered |
| SC-004 results unchanged by later changes | `apps/worker/test/results/frozen.test.ts` | covered |
| SC-005 organiser under 10 minutes | `specs/007-contest-results/checklists/requirements.md` (quickstart timing) | covered (manual) |
| SC-006 one A4 landscape page, black and white | `tests/e2e/results.spec.ts` (PDF page count, print colours) | covered |
| SC-007 Free plan with 200 entrants and 17 boards | `apps/worker/bench/results.bench-test.ts` | covered |
| SC-008 privacy | `apps/worker/test/privacy-007.test.ts` | covered |
| SC-009 accessibility | `tests/e2e/a11y.spec.ts`, `keyboard.spec.ts` | covered |

## 008 organiser operations

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001, FR-002 one front door, delegation unchanged, help, "did you mean" | `scripts/admin/dispatch.test.ts`, `scripts/admin/is-main.node.test.ts`; the existing commands' tests | covered |
| FR-003, FR-004 common options, remote-write confirmation | `scripts/admin/dispatch.test.ts` (`writes`); `scripts/admin.ts` | covered |
| FR-005 status | `scripts/admin/status.test.ts` | covered |
| FR-006 contest new (presets and registered contests, git-ignored output) | `scripts/admin/contest-new.test.ts`, `scripts/admin/no-private-files.node.test.ts` | covered |
| FR-007, FR-008 check, rules, draft, publish | `scripts/admin/contest-check.test.ts` | covered |
| FR-009–FR-011 preview (logs, stored, read only, paged) | `scripts/admin/preview.test.ts` | covered |
| FR-012–FR-015 amendments, rules page, re-scoring every entry | `apps/worker/test/contests/amend.test.ts`, `apps/worker/test/public/rules-amendments.test.ts`, `scripts/admin/amend.test.ts`, `apps/worker/test/migration-0006.test.ts`; `tests/e2e/amend.spec.ts` | covered |
| FR-016–FR-020 backup and restore in radio-kit (manifest, encryption, guards, newer-site check, recovery output) | radio-kit `src/ops/backup.test.ts`, `backup-crypto.test.ts`, `sql-dump.test.ts`; `scripts/admin/backup.node.test.ts`; `tests/e2e/restore.spec.ts` | covered |
| FR-021 runbook | `docs/OPERATIONS.md`; `scripts/admin/runbook.test.ts` | covered |
| FR-022 Free plan | `docs/FREE_TIER_BUDGET.md` (008 section); `scripts/admin/status.test.ts`, `preview.test.ts` (query and page bounds) | covered |
| FR-023 nothing personal or club-specific in version control | `scripts/admin/no-private-files.node.test.ts` | covered |
| SC-001 runbook commands exist | `scripts/admin/runbook.test.ts` | covered |
| SC-002 next year's contest in under 10 minutes | `specs/008-organiser-operations/checklists/requirements.md` (17 s) | covered (manual) |
| SC-003 stored preview equals the live boards | `scripts/admin/preview.test.ts` | covered |
| SC-004 rebuild agrees after an amendment | `apps/worker/test/contests/amend.test.ts` (with a withdrawn entrant); quickstart at 100,000 contacts | covered |
| SC-005 a restored database serves the same boards | `scripts/admin/backup.node.test.ts`, `tests/e2e/restore.spec.ts` | covered |
| SC-006 restore guards | radio-kit `src/ops/backup.test.ts`; `scripts/admin/backup.node.test.ts` | covered |
| SC-007 a season's backup under 2 minutes | `specs/008-organiser-operations/checklists/requirements.md` (5 s) | covered (manual) |
| SC-008 no personal data in version control | `scripts/admin/no-private-files.node.test.ts` | covered |

## 009 bootstrap and CI/CD

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-003 setup's prerequisites, answers and twelve steps | `scripts/ops/setup.node.test.ts`; radio-kit `src/ops/cloudflare.test.ts`, `config-render.test.ts` | covered |
| FR-004 idempotent, never destroys | `scripts/ops/setup.node.test.ts` (second run, interrupted run) | covered |
| FR-005 installation manifest without secrets | `scripts/ops/setup.node.test.ts` | covered |
| FR-006 another product's database, database and Worker limits | `scripts/ops/setup.node.test.ts`; radio-kit `src/ops/cloudflare.test.ts` | covered |
| FR-007, FR-008 deploy order, bookmark first, rollback output | `scripts/ops/deploy.node.test.ts`; radio-kit `src/ops/smoke.test.ts`, `version.test.ts` | covered |
| FR-009 `--dry-run`, `--ci` | `scripts/ops/deploy.node.test.ts`; `npm run deploy -- --dry-run` (quickstart) | covered |
| FR-010 doctor | `scripts/ops/doctor.node.test.ts` | covered |
| FR-011 CI checks | `scripts/ops/workflows.node.test.ts`, `scripts/ops/checks.node.test.ts`; radio-kit `src/ops/checks/*.test.ts`, `git.test.ts` | covered |
| FR-012, FR-013 pinned actions, permissions, fork guard, "not configured" | `scripts/ops/workflows.node.test.ts` | covered |
| FR-014 portability | `scripts/ops/checks.node.test.ts`; radio-kit `src/ops/checks/portability.test.ts` | covered |
| FR-015 the private kit (workflows and local) | `scripts/ops/workflows.node.test.ts`; setup, deploy and doctor tests ("without the kit") | covered |
| FR-016 kit link | `scripts/ops/checks.node.test.ts` | covered |
| FR-016a release condition | `scripts/ops/guides.node.test.ts` (release notice) | covered |
| FR-017 shared tooling in the kit | radio-kit `src/ops/{cloudflare,config-render,version,smoke,git}.ts`, `checks/` | covered |
| FR-018 guides | `docs/INSTALL.md`, `docs/CI.md`; `scripts/ops/guides.node.test.ts` | covered |
| FR-019 Windows, macOS, Linux | `scripts/ops/checks.node.test.ts` (cross-platform guard) | covered |
| FR-020 no real deploys during development | fake account in every test; `specs/009-bootstrap-cicd/checklists/requirements.md` | covered |
| Health and version endpoints | `apps/worker/test/health.test.ts` | covered |
| SC-001 a working site in under 15 minutes | measured at the owner's first real install | open (manual) |
| SC-002 a second setup changes nothing | `scripts/ops/setup.node.test.ts` | covered |
| SC-003 deploy without questions; rollback printed | `scripts/ops/deploy.node.test.ts` | covered |
| SC-004 seeded violations caught | `scripts/ops/workflows.node.test.ts`, `checks.node.test.ts`; radio-kit check tests | covered |
| SC-005 no secret value in output | setup, deploy and doctor tests; radio-kit `cloudflare.test.ts` | covered |
| SC-006 CI under 20 minutes | measured at the first real CI run (local indication in the checklist) | open (manual) |
| SC-007 Free plan | `docs/FREE_TIER_BUDGET.md` (009 section); `scripts/ops/setup.node.test.ts` (one database) | covered |

## 010 rules playground

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 starting points (no draft contests) | `apps/web/src/playground/sources.test.ts`, `apps/worker/test/playground-endpoints.test.ts`, `apps/web/src/pages/playground.test.tsx` | covered |
| FR-002 live validation with locations; JSON errors | `apps/web/src/playground/locate.test.ts`, `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` | covered |
| FR-003 the engine's rules page; last valid kept | `apps/web/src/playground/score.test.ts` (golden rules text), `apps/web/src/pages/playground.test.tsx` | covered |
| FR-004 size and newer-schema refusals | `apps/web/src/pages/playground.test.tsx` | covered |
| FR-005 logs, aliases, groups, declarations, samples | `apps/web/src/playground/score.test.ts`, `apps/web/src/pages/playground.test.tsx` | covered |
| FR-006 engine-identical results | `apps/web/src/playground/score.test.ts` (15 fixtures), `apps/worker/test/playground-parity.test.ts` (workerd) | covered |
| FR-007, FR-008 standings, awards, credits, explanations, missing values | `apps/web/src/playground/score.test.ts`, `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` | covered |
| FR-009 reference data and typed members | `apps/web/src/playground/refdata.test.ts`, `apps/web/src/pages/playground.test.tsx` | covered |
| FR-010 off the main thread, progress, cancel | `apps/web/src/playground/run.test.ts` | covered |
| FR-011 fitting the dates | `apps/web/src/playground/score.test.ts`, `apps/web/src/pages/playground.test.tsx` | covered |
| FR-012 comparison and rules diff | `apps/web/src/playground/compare.test.ts`, `packages/rules-engine/test/unit/line-diff.test.ts`, `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` | covered |
| FR-013, FR-014 kept draft, share links | `apps/web/src/playground/share.test.ts`, `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` | covered |
| FR-015 the download is what 008 takes | `scripts/admin/playground-handover.test.ts`, `tests/e2e/playground.spec.ts` | covered |
| FR-016 the local playground | `scripts/playground/server.node.test.ts`, `apps/web/src/pages/playground.test.tsx` | covered |
| FR-017, FR-018 nothing sent, no site writes | `apps/web/src/playground/run.test.ts`, `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` (request interception) | covered |
| FR-019 never executed | `apps/web/src/pages/playground.test.tsx` (prose as text; source scan), `apps/web/src/playground/share.test.ts` | covered |
| FR-020 Free plan | `apps/worker/test/playground-endpoints.test.ts` (query counts, cache); `docs/FREE_TIER_BUDGET.md` (010) | covered |
| FR-021 own chunk | `npm run build` (main chunk +0.4 KB) | covered |
| FR-022 accessibility | `tests/e2e/playground.spec.ts` (axe in both themes, keyboard), `apps/web/src/pages/playground.test.tsx` | covered |
| SC-001 golden results and rules text | `apps/web/src/playground/score.test.ts` | covered |
| SC-002 speed | `apps/web/bench/playground.bench-test.ts` (250 ms; phone estimated) | covered |
| SC-003 updates within a second | `tests/e2e/playground.spec.ts` | covered |
| SC-004 preset to accepted download in 15 minutes | `specs/010-rules-playground/checklists/requirements.md` | covered (manual) |
| SC-005 nothing leaves the browser | `apps/web/src/pages/playground.test.tsx`, `tests/e2e/playground.spec.ts` | covered |
| SC-006 bundle | `npm run build`; `docs/FREE_TIER_BUDGET.md` | covered |
| SC-007 accessibility | `tests/e2e/playground.spec.ts` | covered |

## 011 Callsign Bingo and per-segment rules

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001, FR-002 per-segment overrides; each contact under its segment's rules | `packages/rules-engine/test/unit/segment-rules.test.ts`, `packages/rules-engine/test/unit/schema-011.test.ts`, `contests/presets/__fixtures__/monthly-2028/` | covered |
| FR-003 combining segments (`segments`, sum or entered); a board's override beats its segment's | `packages/rules-engine/test/unit/segment-rules.test.ts`, `packages/rules-engine/test/golden/presets.test.ts` (monthly-2028) | covered |
| FR-004 validation of overrides and Bingo | `packages/rules-engine/test/validator/segment-rules.test.ts`, `packages/rules-engine/test/validator/bingo.test.ts` | covered |
| FR-005 rules page, entrant page and boards per segment | `packages/rules-engine/test/unit/rules-text-011.test.ts`, `contests/presets/__fixtures__/monthly-2028/rules.expected.md`, `apps/worker/test/public/bingo-pages.test.ts`, `apps/web/src/pages/entrant.test.tsx`, `apps/web/src/pages/home-contest.test.tsx` | covered |
| FR-006, FR-007 card definition; deterministic cards from the frozen set | `packages/rules-engine/test/unit/bingo-card.test.ts` (golden cards, checked twice), `packages/rules-engine/test/runtime/bingo-cards.runtime.test.ts` | covered |
| FR-008 marking, lines, full house, first full house; the free square only with a mark | `packages/rules-engine/test/unit/bingo-score.test.ts`, `packages/rules-engine/test/golden/presets.test.ts` (bingo-2028) | covered |
| FR-009 card size, free square and set checks | `packages/rules-engine/test/validator/bingo.test.ts` | covered |
| FR-010 the card on the site (public: target and band; own: the contact) | `apps/worker/test/public/bingo-pages.test.ts`, `apps/web/src/public/bingo-card.test.tsx`, `apps/web/src/pages/entrant.test.tsx`, `tests/e2e/bingo.spec.ts` | covered |
| FR-011 the seed: secure, once, at publish, never replaced | `apps/worker/test/contests/seed.test.ts`, `apps/worker/test/migration-0007.test.ts` | covered |
| FR-012 fingerprint from the start; seed revealed at the close, through the cache | `apps/worker/test/contests/seed.test.ts`, `apps/worker/test/public/bingo-pages.test.ts` | covered |
| FR-013 the verifier page and `contest cards` | `apps/web/src/pages/cards.test.tsx`, `scripts/admin/cards.test.ts`, `tests/e2e/bingo.spec.ts` | covered |
| FR-014 backups keep seeds and cards; card-changing amendments refused | `scripts/admin/backup-bingo.node.test.ts`, `apps/worker/test/contests/amend-bingo.test.ts` | covered |
| FR-015 the two presets with hand-computed fixtures | `packages/rules-engine/test/golden/presets.test.ts`, `packages/rules-engine/test/runtime/presets.runtime.test.ts` (Node, workerd, jsdom) | covered |
| FR-016 preview and playground (stored seed, else PREVIEW-SEED) | `scripts/admin/preview.test.ts`, `apps/web/src/playground/score.test.ts` | covered |
| FR-017 schema and engine versions (contest@1 optional fields; engine 0.6.0) | `packages/rules-engine/test/unit/schema-011.test.ts`; every earlier golden unchanged | covered |
| FR-018 Help, organiser guide, rules text | `apps/web/src/pages/Help.tsx`, `docs/OPERATIONS.md`, `docs/playground.md`, ADR-0017, ADR-0018; `scripts/admin/runbook.test.ts` | covered |
| FR-019 Free plan | `apps/worker/bench/bingo-segments.bench-test.ts`; `docs/FREE_TIER_BUDGET.md` (011) | covered |
| FR-020 public cards, private seed; account deletion removes cards | `apps/worker/test/privacy-011.test.ts`, `apps/worker/test/migration-0007.test.ts` | covered |
| FR-021 accessible card | `apps/web/src/public/bingo-card.test.tsx`, `tests/e2e/bingo.spec.ts` (axe in both themes, keyboard) | covered |
| SC-001 presets and golden results | `packages/rules-engine/test/golden/presets.test.ts` | covered |
| SC-002 identical cards in every runtime | `packages/rules-engine/test/runtime/bingo-cards.runtime.test.ts` | covered |
| SC-003 incremental equals rebuild | `packages/rules-engine/test/property/partition.test.ts`, `apps/worker/test/scoring/property.test.ts` | covered |
| SC-004 no seed before the close | `apps/worker/test/privacy-011.test.ts` | covered |
| SC-005 Free plan | `apps/worker/bench/bingo-segments.bench-test.ts` | covered |
| SC-006 next year from the presets | `scripts/admin/contest-new.test.ts` | covered |
| SC-007 accessibility | `tests/e2e/bingo.spec.ts` | covered |

## 012 scheme library

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001, FR-002 nine presets, valid with no warnings | `packages/rules-engine/test/golden/presets.test.ts` (validates) | covered |
| FR-003, FR-004 hand-computed fixtures in three runtimes; approved rules text | `packages/rules-engine/test/golden/presets.test.ts`, `packages/rules-engine/test/runtime/presets.runtime.test.ts` (Node, workerd, jsdom); fixture READMEs | covered |
| FR-005 nearest expressible rules, stated | preset `text.notes`, fixture READMEs, `docs/scheme-library.md`; `scripts/ops/scheme-library.node.test.ts` | covered |
| FR-006 playground and `contest new` | `apps/web/src/playground/sources.test.ts`, `apps/web/src/playground/score.test.ts`, `scripts/admin/contest-new.test.ts` | covered |
| FR-007 each sketch's core (bonuses shown with small sets) | `packages/rules-engine/test/unit/scheme-library.test.ts`, the golden presets | covered |
| FR-008 `suffixLetter`; missing values named in explanations | `packages/rules-engine/test/unit/suffix-letter.test.ts`, `packages/rules-engine/test/unit/scheme-library.test.ts`; ADR-0019 | covered |
| FR-009 no other engine behaviour; earlier goldens unchanged | `packages/rules-engine/test/golden/presets.test.ts` (earlier fixtures untouched) | covered |
| FR-010 guide and §6 pointers | `docs/scheme-library.md`, `scripts/ops/scheme-library.node.test.ts` | covered |
| FR-011 Free plan | `apps/worker/bench/kilometre.bench-test.ts`; `docs/FREE_TIER_BUDGET.md` (012) | covered |
| FR-012 nothing deploys; synthetic data only | the gate (`check:portability`, `git status`) | covered |
| SC-001 | `packages/rules-engine/test/golden/presets.test.ts`, `packages/rules-engine/test/runtime/presets.runtime.test.ts` | covered |
| SC-002 | `packages/rules-engine/test/golden/presets.test.ts` | covered |
| SC-003 | `specs/012-scheme-library/checklists/requirements.md` (timed) | covered |
| SC-004 | `scripts/admin/contest-new.test.ts` | covered |
| SC-005 | `packages/rules-engine/test/unit/suffix-letter.test.ts` (22 forms) | covered |
| SC-006 | `apps/worker/bench/kilometre.bench-test.ts` | covered |
| SC-007 | `scripts/ops/scheme-library.node.test.ts` | covered |

## 013 go-live readiness

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 launch check: every condition | `scripts/ops/launch-check.node.test.ts` (prepared, each broken in turn), `scripts/admin/status.test.ts` (listCounts, clubSettings) | covered |
| FR-002 ✓ / ! / ✗ / ?, fixes, exit, read only | `scripts/ops/launch-check.node.test.ts` (readOnlyRunner, read-only database, folder unchanged, no secret value) | covered |
| FR-003 the contest named by the organiser | `scripts/ops/launch-check.node.test.ts` (`--contest`) | covered |
| FR-004 season rehearsal with a step report | `tests/rehearsal/season.spec.ts`, `tests/rehearsal/report.ts` (`npm run rehearse`; `REHEARSAL_BREAK`) | covered |
| FR-005 rebuild identical, certificates, restore identical | `tests/rehearsal/season.spec.ts` steps 11 and 12; `apps/worker/test/rescore-scan.test.ts` (013 re-stamp) | covered |
| FR-006 synthetic data, no real account | `tests/rehearsal/fixtures/README.md`; `scripts/lib/clock.ts` refuses `--env remote` (`scripts/ops/test-clock.node.test.ts`) | covered |
| FR-007 radio-kit 0.1.0 and its release check | `../radio-kit/test/release-check.test.ts`; `npm --prefix ../radio-kit run release:check` | covered |
| FR-008 kit:switch | `scripts/ops/switch-kit.node.test.ts` (bare stand-in, refusal, restore, token, allow-git); a full switch with `npm test` in a throwaway worktree (checklist notes) | covered |
| FR-009 the launch runbook | `scripts/ops/launch-runbook.node.test.ts` | covered |
| FR-010 nothing outward without the owner | `scripts/ops/launch-runbook.node.test.ts` (approval markers); tests use the fake account and stubbed gh; no push, tag or real account in development | covered |
| FR-011 existing tools unchanged | `scripts/ops/doctor.node.test.ts`, `scripts/admin/status.test.ts` (unchanged and passing) | covered |
| SC-001 | `scripts/ops/launch-check.node.test.ts` (21 broken conditions) | covered |
| SC-002 | `npm run rehearse` (95 s with the build; checklist notes) | covered |
| SC-003 | `tests/rehearsal/season.spec.ts` step 12 | covered |
| SC-004 | `scripts/ops/launch-runbook.node.test.ts` | covered |
| SC-005 | `../radio-kit/test/release-check.test.ts`; the switched-worktree `npm test` (checklist notes) | covered |
| SC-006 | the gate (`git status` in both repositories; no tag, no push) | covered |

## 014 acceptance audit

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 the register, nine entries | `docs/ACCEPTANCE.md`, `scripts/acceptance/criteria.ts`, `docs/acceptance/records.json`; `scripts/acceptance/register.node.test.ts` | covered |
| FR-002 cite, don't duplicate | `scripts/acceptance/criteria.ts` (`cites`); `scripts/acceptance/register.node.test.ts` (cited files exist, the register names them) | covered |
| FR-003 AC1 | `packages/rules-engine/test/golden/presets.test.ts`; `scripts/acceptance/historical.node.test.ts` | covered |
| FR-004 AC2 | `scripts/acceptance/wae-2025.ts`, `scripts/acceptance/wae-2025.node.test.ts`; the exception in `docs/acceptance/records.json` | covered |
| FR-005 AC3 | `scripts/acceptance/new-contest.test.ts` | covered |
| FR-006 AC4 | `apps/worker/test/scoring/property.test.ts`, `apps/worker/test/results/rebuild-property.test.ts` | covered |
| FR-007 AC5 | `tests/acceptance/phone-upload.spec.ts`; `apps/worker/bench/scoring.bench-test.ts` | covered |
| FR-008 AC6 | `packages/rules-engine/test/golden/presets.test.ts`; `scripts/acceptance/historical.node.test.ts` | covered |
| FR-009 AC7 | `packages/rules-engine/test/unit/award-decisions.test.ts`, `rank-awards.test.ts`; `tests/acceptance/certificates.spec.ts` | covered |
| FR-010 AC8 | `tests/acceptance/views.ts`, `views.node.test.ts`, `a11y-all.spec.ts` (with self-checks); `tests/e2e/a11y-helpers.ts`; the manual pass in `docs/ACCEPTANCE.md` | covered |
| FR-011 AC9 | `scripts/acceptance/fresh-install.node.test.ts` | covered |
| FR-012 `npm run acceptance` | `scripts/acceptance.ts`; `scripts/acceptance/run.node.test.ts`, `scripts/acceptance/status.node.test.ts` | covered |
| FR-013 gaps fixed or accepted | `specs/014-acceptance-audit/checklists/requirements.md` (implementation notes) | covered |
| FR-014 nothing outward; synthetic data | the gate; `docs/acceptance/records.json` checked for callsigns | covered |
| SC-001 | `scripts/acceptance/register.node.test.ts` | covered |
| SC-002 | `npm run acceptance` (7 met; AC2 and AC8 wait for the owner) | covered |
| SC-003 | `npm run acceptance` in 240 s; a missing view reported as a gap (checklist notes) | covered |
| SC-004 | `tests/acceptance/phone-upload.spec.ts` (433 ms at 4×; bound 1.2 s) | covered |
| SC-005 | `tests/acceptance/a11y-all.spec.ts` (112 view checks); the manual pass pending | covered |
| SC-006 | checklist notes (no product gap found; the checks' own gaps fixed) | covered |

## 015 season watch

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 heartbeat and failure history | `migrations/0008_watch.sql`; `apps/worker/test/migration-0008.test.ts`, `apps/worker/test/watch-health.test.ts` | covered |
| FR-002 stopped and failing jobs in status | `scripts/admin/status.test.ts` (015 block) | covered |
| FR-003 a daily check outside the Worker | `.github/workflows/watch.yml`; `scripts/watch/watch.node.test.ts`, `scripts/watch/remote.node.test.ts` | covered |
| FR-004 one notice; alert on new actions only | `scripts/watch/notice.node.test.ts`, `scripts/watch/watch.node.test.ts` | covered |
| FR-004a a scan hit sends the withheld notice | `scripts/watch/watch.node.test.ts`, `scripts/watch/render.node.test.ts` | covered |
| FR-005 an unreadable site | `scripts/watch/watch.node.test.ts`, `scripts/watch/remote.node.test.ts` | covered |
| FR-006 the weekly summary | `scripts/admin/summary.test.ts`; `scripts/watch/render.node.test.ts`, `scripts/watch/watch.node.test.ts` | covered |
| FR-007 no personal data | `scripts/watch/render.node.test.ts` (`assertNoPersonalData`), `scripts/watch/watch.node.test.ts` | covered |
| FR-008 print only | `scripts/watch/watch.node.test.ts` (print only) | covered |
| FR-009 the switch, setup and launch check | `scripts/ops/workflows.node.test.ts`, `scripts/ops/launch-check.node.test.ts`, `scripts/ops/setup.node.test.ts` | covered |
| FR-010 the Free plan | `apps/worker/test/watch-health.test.ts` (≤ 96 rows a day); `docs/FREE_TIER_BUDGET.md` | covered |
| FR-011 secrets; read only | `scripts/ops/workflows.node.test.ts` (secrets through env); `scripts/watch/watch.node.test.ts` (writes refused); `scripts/watch/remote.node.test.ts` (read-only Wrangler calls) | covered |
| FR-012 nothing outward; fakes | `scripts/watch/fake-tracker.ts`, the 009 fake account | covered |
| FR-013 the docs | `docs/OPERATIONS.md`, `docs/LAUNCH.md` (step 12), `docs/CI.md`, `docs/INSTALL.md`; `scripts/ops/launch-runbook.node.test.ts` | covered |
| SC-001 every action becomes a notice | `scripts/watch/watch.node.test.ts` (every action code) | covered |
| SC-002 one alert for a week-long problem | `scripts/watch/watch.node.test.ts` (unchanged: no comment) | covered |
| SC-003 stopped jobs within 1 h / 24 h | `scripts/admin/status.test.ts`; the daily schedule in `watch.yml` | covered |
| SC-004 closed once resolved | `scripts/watch/watch.node.test.ts` | covered |
| SC-005 counts match; no personal data | `scripts/admin/summary.test.ts`; `scripts/watch/render.node.test.ts` | covered |
| SC-006 no cost; under 1 % of writes | `apps/worker/test/watch-health.test.ts` | covered |
| SC-007 no weekly hand check needed | `tests/rehearsal/season.spec.ts` (steps 4, 8, 12) | covered |

## 016 Parks & Peaks

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 several fields as one collection (`firstOf`) | `packages/rules-engine/test/unit/first-of.test.ts`, `schema-016.test.ts` | covered |
| FR-002 one ordinary credit per contact per leaderboard | `first-of.test.ts` (park and WWFF counts for the park); `test/property/partition.test.ts` (016 block) | covered |
| FR-003 explanations name the reference and its kind | `first-of.test.ts`, `each-value.test.ts` (explanations) | covered |
| FR-004 the rules page: order and lists | `first-of.test.ts`; `contests/presets/__fixtures__/parks-peaks-2028/rules.expected.md` | covered |
| FR-005 own references read at upload | radio-kit `src/adif/extended-fields.test.ts` (commit 8e5e1aa, local); `apps/worker/test/own-refs.test.ts` | covered |
| FR-019 the upload page sends optional fields, within 128 KB | `apps/web/src/upload/preview.test.ts` (016 block); `apps/worker/test/own-refs.test.ts` (through `POST /imports`) | covered |
| FR-006 own references usable as fields | `packages/rules-engine/test/unit/enrich.test.ts` (016 block), `each-value.test.ts` | covered |
| FR-007 the `eachValue` bonus | `each-value.test.ts`; `test/property/{partition,explain-consistency,totality}.test.ts` | covered |
| FR-008 places activated shown with other bonuses; not public | `apps/web/src/pages/leaderboard.test.tsx` (016 T026: the leaderboard row's bonus list, where every bonus is shown; the entrant page shows no bonus of any kind); `apps/worker/test/privacy-016.test.ts` | covered |
| FR-009 the preset `parks-peaks-2028` | `test/golden/presets.test.ts`, `test/runtime/presets.runtime.test.ts` (Node, workerd, jsdom) | covered |
| FR-010 playground and `contest new` | `apps/web/src/playground/sources.test.ts`, `score.test.ts`; `scripts/admin/contest-new.test.ts` (016 block) | covered |
| FR-011 the guide; parks and summits notes | `scripts/ops/scheme-library.node.test.ts`; `docs/scheme-library.md` | covered |
| FR-012 WORKED_ALL_SPEC §6 | `scripts/ops/scheme-library.node.test.ts` | covered |
| FR-013 existing presets unchanged | `test/golden/presets.test.ts` (every `expected.json` unchanged; `parks-2028` and `summits-2028` rules texts changed by the reviewed lines only) | covered |
| FR-014 contacts stored before 016 | `apps/worker/test/migration-0009.test.ts`, `own-refs.test.ts` | covered |
| FR-015 ADR and engine version | `docs/decisions/0022-parks-and-peaks-primitives.md`; `packages/rules-engine/src/version.ts` (0.8.0) | covered |
| FR-016 kit change local only | radio-kit commit 8e5e1aa, not pushed or tagged; `npm run check:kit-link` | covered |
| FR-017 Free plan | `apps/worker/bench/parks-peaks.bench-test.ts`; `docs/FREE_TIER_BUDGET.md` (016) | covered |
| FR-018 synthetic data only | `contests/presets/__fixtures__/parks-peaks-2028/README.md`; `scripts/admin/no-private-files.node.test.ts` | covered |
| SC-001 scheme library to a previewed contest | `scripts/admin/contest-new.test.ts` (016 block); quickstart §2, timed in T033 | covered |
| SC-002 hand-worked logs, every runtime | `test/golden/presets.test.ts`, `test/runtime/presets.runtime.test.ts`, `each-value.test.ts` (fixture awards), `apps/web/src/playground/score.test.ts` | covered |
| SC-003 existing results unchanged | `test/golden/presets.test.ts`; `npm run acceptance` (AC1, AC6) | covered |
| SC-004 a WWFF-only scheme from the building blocks | `each-value.test.ts` (building blocks) | covered |
| SC-005 within the Free plan | `apps/worker/bench/parks-peaks.bench-test.ts` | covered |
| SC-006 no new acceptance gap | `npm run acceptance -- --no-browser` (T033) | covered |
| SC-007 an upload keeps every optional field | `apps/web/src/upload/preview.test.ts`; `apps/worker/test/own-refs.test.ts` | covered |

## 017 War Machines on radio-kit

Paths starting `WM/` are in the War Machines repository (branch `011-adopt-radio-kit`, local commits
`af494eb`–`cad174b`); `KIT/` is radio-kit (local commits `00434d4`, `c576a3f`, `0c4201a`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 logs read and tidied with the kit; own copies removed | `WM/scripts/test/characterisation.test.ts`; `KIT/src/ham/war-machines-characterisation.test.ts`; `packages/adif-parser` deleted (stage 1, `ad3a9c6`) | covered |
| FR-002 access keys, sessions, recovery, rate limits under War Machines' identity | `WM/apps/worker/test/identity.test.ts`; `WM/apps/worker/test/auth.test.ts` (byte-identical to `048f1ea`) | covered |
| FR-003 the kit's HTTP plumbing and import protocol; game error codes kept | `WM/apps/worker/test/api.test.ts` (byte-identical), `imports.test.ts`, `lifecycle.test.ts` | covered |
| FR-003a the API unchanged except the upload protocol and two hints | `WM/apps/worker/test/imports.test.ts`; `WM/specs/003-adif-parsing-and-chronological-imports/contracts/import-api.md` (note); `WM/docs/decisions/0020-adopt-radio-kit.md` | covered |
| FR-004 the organiser's tools on the kit, same commands | `WM/scripts/test/{unit,integration,ci-checks}.test.ts`; `npm run deploy:dry-run` (stage 3) | covered |
| FR-005 web plumbing and seeded random from the kit; fleets unchanged | `WM/apps/web/src/web.test.tsx`; `WM/scripts/test/__characterisation__/{fleet,prng}.json`; `WM/packages/game-engine/test/fleet.test.ts` | covered |
| FR-006 every difference put to the owner | [contracts/differences.md](../specs/017-war-machines-on-kit/contracts/differences.md) D1–D19, all decided; `WM/specs/011-adopt-radio-kit/spec.md` | covered |
| FR-007 identical output for the edge-case log and 200 callsigns | `WM/scripts/test/characterisation.test.ts`; `KIT/src/ham/war-machines-characterisation.test.ts` (D1, D2 listed) | covered |
| FR-008 existing keys and sessions verify; Worked All's don't | `WM/apps/worker/test/identity.test.ts`, `auth.test.ts` | covered |
| FR-009 tool outputs unchanged; kit backups restore; other products' refused | `WM/scripts/test/characterise-ops.test.ts` (account line recaptured for D15); `WM/scripts/test/{unit,integration}.test.ts` (`.wmbak`, restore) | covered |
| FR-010 full checks after each stage | `npm run ci:local -- --skip-docker` after stages 1, 2 and 3 | covered |
| FR-011 three stages, revertible latest first | rollback proof in `WM/specs/011-adopt-radio-kit/spec.md` (T025) | covered |
| FR-012 War Machines' own spec with Rollback and owner steps | `WM/specs/011-adopt-radio-kit/` | covered |
| FR-013 local kit link; release and kit-pin are owner steps | `WM/package.json` (`file:../radio-kit`); owner steps in `WM/specs/011-adopt-radio-kit/spec.md` | covered |
| FR-014 nothing pushed, tagged, merged or deployed | T026 check (`git log origin/main..HEAD`, `git tag --contains HEAD`) | covered |
| FR-015 kit changes local, kit tests pass, Worked All passes | `KIT` `npm test` (375) and typecheck; Worked All gate (T029) | covered |
| FR-016 001 tasks and traceability updated | `specs/001-radio-kit-foundations/tasks.md`; this section | covered |
| FR-017 synthetic data only | `WM/scripts/test/fixtures/callsigns.txt`; `KIT/test/fixtures/characterisation/war-machines-048f1ea/`; `npm run check:portability` in both | covered |
| SC-001 no second copy of a moved foundation | `git grep` in War Machines (T030); `scripts/lib/d1.ts` remains as an adapter over the kit's `openD1` | covered |
| SC-002 every remaining test passes after each stage | `ci:local` results (stages 1–3) | covered |
| SC-003 every characterisation snapshot matches | `WM/scripts/test/characterisation.test.ts`, `characterise-ops.test.ts` | covered |
| SC-004 no player re-registers or signs in again | `WM/apps/worker/test/identity.test.ts`, `auth.test.ts` | covered |
| SC-005 stages revert, checks pass after each | rollback proof (T025) | covered |
| SC-006 Worked All's checks and acceptance unchanged | T029 gate; `npm run acceptance -- --no-browser` | covered |
| SC-007 nothing left this computer | T026 | covered |

## 018 radio-kit release readiness

`KIT` = radio-kit (local commits `1c53516`–`57ed497`); `WM` = War Machines (branch
`011-adopt-radio-kit`, local).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 lint rules | `KIT/eslint.config.js`; `npm run lint` | covered |
| FR-002 formatting, fixtures excluded | `npm run format:check` in `KIT`; `.prettierignore` | covered |
| FR-003 release check runs lint and format | `KIT/test/release-check.test.ts` | covered |
| FR-004 lint gap closed | `KIT/CHANGELOG.md`; `docs/decisions/0020-kit-release-and-switch.md` (dated note) | covered |
| FR-005–FR-006 kit pin, local and strict | `KIT/src/ops/kit-pin.test.ts` | covered |
| FR-007 both products run it | `scripts/ops/workflows.node.test.ts` (018 block); `WM/scripts/test/ci-checks.test.ts` | covered |
| FR-008 forkability | `KIT/test/forkability.test.ts` | covered |
| FR-009 no duplicates | `KIT/src/ops/no-duplicates.test.ts`; `check:no-duplicates` in both products | covered |
| FR-010 identity clashes | `KIT/src/auth/identity.test.ts` (018 block) | covered |
| FR-011 installation guards in setup, deploy, doctor | `scripts/ops/{deploy,doctor}.node.test.ts` (018 blocks); `WM/scripts/test/{unit,integration}.test.ts` | covered |
| FR-012 never touch the other's resources | `KIT/src/ops/isolation.test.ts` | covered |
| FR-013 kit decision records | `KIT/docs/decisions/0001`–`0005` | covered |
| FR-014 pull-request template | `KIT/.github/pull_request_template.md` | covered |
| FR-015 001 reconciled; traceability | `specs/001-radio-kit-foundations/tasks.md`; this section and 001's rows | covered |
| FR-016 local commits only | 018 T025 check | covered |
| FR-017 everything green, no visible change | 018 T024 gates | covered |
| FR-018 synthetic data | synthetic owners (`example`), callsigns (`M1ABC`) and migrations in the new tests | covered |
| SC-001 release check complete | `KIT/test/release-check.test.ts`; `npm run release:check -- --skip-tests` | covered |
| SC-002 kit-pin cases | `KIT/src/ops/kit-pin.test.ts` | covered |
| SC-003 scans pass and fail as planted | `forkability`, `no-duplicates`, `identity` tests | covered |
| SC-004 a refused deploy changes nothing | `KIT/src/ops/isolation.test.ts`; `scripts/ops/deploy.node.test.ts` (018 block) | covered |
| SC-005 001 has no unexplained open task | `specs/001-radio-kit-foundations/tasks.md` | covered |
| SC-006 every gate green, no new acceptance gap | 018 T024 | covered |
| SC-007 nothing left this computer | 018 T025 | covered |

## 019 automate the AC8 manual checklist

Checks: `tests/e2e/a11y-checklist.ts`; sweep and self-checks: `tests/acceptance/a11y-checklist.spec.ts`
(`CL` below); forms: `tests/acceptance/forms.ts`.

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 skip link | `CL` (sweep: `skipLink`; self-check "skip link") | covered |
| FR-002 Tab order, visible focus, no trap | `CL` (`tabWalk`; self-check "Tab walk") | covered |
| FR-003 focus not obscured (2.4.11) | `CL` (`tabWalk`; self-check "covered focus") | covered |
| FR-004 one h1, heading order, landmarks | `CL` (`structure`; self-check "structure and names") | covered |
| FR-005 names | `CL` (`names`) | covered |
| FR-006 errors announced | `CL` ("every form announces its errors"; self-check "errors and dialogs") | covered |
| FR-007 the access-key dialog | `CL` ("the access-key dialog keeps focus") | covered |
| FR-008 tables | `CL` (`tables`; self-check) | covered |
| FR-009 live regions | `CL` ("upload progress … announced"; self-check) | covered |
| FR-010 certificate name and one-page print | `CL` (`certificateName`); `tests/acceptance/certificates.spec.ts` | covered |
| FR-011 reflow at 320 px | `CL` (`reflow`; self-check) | covered |
| FR-012 text spacing | `CL` (`noClippedText` with WCAG spacing; self-check) | covered |
| FR-013 200% resize | `CL` (`resize200`) | covered |
| FR-014 self-checks | `CL` (describe "self-checks") | covered |
| FR-015 elements examined | `CL` (totals printed per project; empty checks fail on form and table views) | covered |
| FR-016 findings fixed and listed | `specs/019-a11y-checklist-automation/findings.md` | covered |
| FR-017 the shorter manual pass | `docs/ACCEPTANCE.md` AC8; `scripts/acceptance/register.node.test.ts` (cited files named) | covered |
| FR-018 the audit runs the checks | `scripts/acceptance/criteria.ts`; `register.node.test.ts` ("AC8") | covered |
| FR-019 nothing else changed | the e2e suite, 014's sweep, `npm test` | covered |
| SC-001–SC-006 | the sweep's totals and 0 failures; the audit | covered |

## 020 DXCC reference corpus

`KIT` = radio-kit (local commits `c889341`–`0fa695a`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-003 corpus from the file, expectations from the file, suffixes no longer alias matches | `KIT/src/dxcc/corpus.test.ts` | covered |
| FR-004 special cases, synthetic calls | `KIT/src/dxcc/corpus-special-cases.ts`; `corpus.test.ts` | covered |
| FR-005 100% on the synthetic fixture and the real file | `corpus.test.ts` (real file when present) | covered (7,615/7,615) |
| FR-006 the command; extra calls reported | `KIT/test/corpus-command.test.ts` | covered |
| FR-007 real-file run; fixes | `npm run corpus -- --cty .cache/cty.dat` | covered: no fix needed |
| FR-008 summary, counts only | `KIT/docs/corpus/cty-VER20261130.md` | covered |
| FR-009–FR-010 benchmark; targets | `KIT/bench/dxcc.bench-test.ts`; owner decisions 2026-12-04 (read-only view adopted; load target 3 ms) | covered |
| FR-011 the budget document | `docs/FREE_TIER_BUDGET.md` (country-table rows) | covered |
| FR-012–FR-013 local commits; nothing else changed | `npm test` in both; `compile-view.test.ts` (identical answers through the view) | covered |
| SC-001–SC-006 | the corpus, the benchmark, both test suites | covered |

## 021 club look and feel

`F21` = `apps/web/src/frame/frame-021.test.tsx`; `KIT` = radio-kit v0.2.0 (`src/branding/branding.test.ts`).

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001, FR-008–FR-010, FR-012 palette, red call to action, dark footer, dark theme, contrast | `apps/web/src/contrast.test.ts` (every pair, both themes; no colour outside theme.css); `F21` (Register is `btn--cta`) | covered |
| FR-002 bundled fonts, no font service | `apps/web/src/fonts.css` (built into hashed `/assets`); `tests/e2e/a11y.spec.ts` same-origin requests | covered |
| FR-003–FR-004 sticky header, navigation, menu button | `F21` (aria-expanded, Escape returns focus, a link closes); `apps/web/src/frame/frame.test.tsx` | covered |
| FR-005–FR-007 banner, cards, tables, winners in words | `F21` (banner, Winner); `apps/web/src/pages/hall-of-fame.test.tsx` | covered |
| FR-011 reduced motion | `apps/web/src/styles.css` (`prefers-reduced-motion` stops all motion); 019 checklist | covered |
| FR-012–FR-013 accessibility checks, nothing else changes | 019 checklist (`tests/acceptance/a11y-checklist.spec.ts`); all page tests | covered |
| FR-014–FR-016, FR-018 logo and address commands, audited | `scripts/entrants/settings-branding.test.ts`; `KIT` | covered |
| FR-017 setup options | `scripts/ops/setup.node.test.ts` (021 cases) | covered |
| FR-019–FR-021 logo served from the site, cached by version; invalid stored values ignored | `apps/worker/test/branding/branding.test.ts` | covered |
| FR-020 header logo, link, fallback | `F21` | covered |
| FR-022–FR-026 QRZ.com links | `F21`; `leaderboard.test.tsx`, `results.test.tsx`, `hall-of-fame.test.tsx` | covered |
| FR-027–FR-030 footer | `F21` (with and without each setting; version failure); `apps/worker/test/health.test.ts` (`builtAt`) | covered |
| FR-031 no outside requests | e2e same-origin check | covered |
| FR-032 no scoring or data change | no engine, migration or scoring file changed | covered |
| FR-033 baselines by the tools only | no screenshot baselines exist | covered |

## 022 rules reference for people and AI agents

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-003 every setting and vocabulary entry described, once | `packages/rules-engine/test/unit/docs.test.ts` (coverage: none missing, none stale) | covered |
| FR-004–FR-005 the reference | `docs/rules-reference.md` (generated); `apps/web/src/pages/rules-reference.test.tsx` | covered |
| FR-006 schema with descriptions and examples | `packages/rules-engine/test/unit/json-schema.test.ts` | covered |
| FR-007 the vocabulary file | `contests/schema/registry@1.json` (generated) | covered |
| FR-008–FR-009 agent guide and llms.txt | `scripts/ops/generated-docs.node.test.ts` (commands, presets and links exist) | covered |
| FR-010–FR-011 one command; stale or undescribed fails | `npm run gen:schema`; `generated-docs.node.test.ts`; `docs.test.ts` | covered |
| FR-012–FR-014 public addresses, links, no personal data | `tests/e2e/rules-reference.spec.ts`; `generated-docs.node.test.ts` | covered |
| FR-015 no change to validation or scoring | every preset validates; engine tests unchanged | covered |
| SC-003 an AI assistant writes valid contests from llms.txt alone | agent trial 2026-12-05: 3 of 3 valid first time; its 9 documentation gaps fixed | covered |


## 023 Scrabble callsign scoring and secret bonuses

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-002 letter-value table on `call` or `baseCall`; digits; partial tables | `packages/rules-engine/test/unit/letter-values.test.ts`, `map.test.ts` | covered |
| FR-003 letter values with multipliers, aggregates and explanations | `map.test.ts`, `explain.test.ts`, `scrabble-shape.test.ts` (best per month, year sum, the earliest-wins slot, ties) | covered |
| FR-004 rules page: table by value and a worked example | `rules-text-023.test.ts`; `apps/web/src/public/rules-view.test.tsx` | covered |
| FR-005–FR-006 secret multipliers declared publicly by fingerprint | `schema-023.test.ts`, `validate-023.test.ts`, `rules-text-023.test.ts` | covered |
| FR-007 salted fingerprint; secrets checked at registration | `secrets.test.ts` (fingerprint, checkSecrets); `apps/worker/test/contests/secrets.test.ts` | covered |
| FR-008 nothing secret public before the reveal; organisers see it | `apps/worker/test/privacy-023.test.ts`; `scripts/admin/secrets.test.ts` (`--show`, `--contacts`) | covered |
| FR-009 scoring with secrets; scores show bonuses live; neutral stored labels | `apps/worker/test/scoring/secrets-scoring.test.ts`; `secrets.property.test.ts` (incremental = rebuild) | covered |
| FR-010 reveal at each period's upload close; verifier page and command | `apps/worker/test/public/secrets-public.test.ts`; `apps/web/src/pages/secrets.test.tsx`; `scripts/admin/secrets.test.ts` (`--verify`); `tests/e2e/secret-bonuses.spec.ts` | covered |
| FR-011 amendments only before the reveal, audited by fingerprint | `apps/worker/test/contests/amend-secrets.test.ts`; `apps/worker/test/migration-0011.test.ts` (triggers) | covered |
| FR-012 the rules hash covers the secrets | `schema-023.test.ts` (fingerprints in the contest file); ADR-0024 | covered |
| FR-013 the rule pool (12 kinds) | `bonus-pool.test.ts` (every time-only candidate checked against the engine) | covered |
| FR-014 seeded, constrained draw | `bonus-draw.test.ts`; `bonus-draw.property.test.ts` | covered |
| FR-015 pool, dry run, redraw, hand edits (seal) | `scripts/admin/bonuses.test.ts` | covered |
| FR-016 never committed | `scripts/admin/no-private-files.node.test.ts`; `bonuses.test.ts`, `contest-secrets-flags.test.ts` (private paths); `contest-validate-secrets.node.test.ts` (warning) | covered |
| FR-017 scrabble-2026 | `test/golden/presets.test.ts` (fixture), `scrabble-2026-oracle.test.ts` (C# port), `test/real-data/scrabble-2026.test.ts` (private logs) | covered |
| FR-018 scrabble-template | `presets.test.ts`; `scripts/admin/scrabble-workflow.test.ts` | covered |
| FR-019 rules reference, schemas, vocabulary, agent guide | `docs.test.ts`; `generated-docs.node.test.ts`; `secrets.test.ts` (`secretsJsonSchema`) | covered |
| FR-020 playground and upload preview | `apps/web/src/playground/score.test.ts`, `secrets-panel.test.tsx`; `upload.test.tsx`; e2e | covered |
| FR-021 callsign tiles | `validate-023.test.ts`; `apps/worker/test/public/boards-tiles.test.ts`; `leaderboard.test.tsx`; `tests/e2e/callsign-tiles.spec.ts` | covered |
| FR-022 ADRs, tests first, version bump; presets unchanged | ADR-0023–0025; `schema-023.test.ts` (0.9.0); every preset golden unchanged | covered |
| SC-001 every minute of 2026 | `scrabble-2026-oracle.test.ts`: 480,960 minutes, 0 differences | covered |
| SC-002 callsign corpus | `scrabble-2026-oracle.test.ts`: 1,590 calls, 0 differences | covered |
| SC-003 a new year from the template | `scrabble-workflow.test.ts`; quickstart §2 | covered |
| SC-004 privacy sweep | `privacy-023.test.ts` | covered |
| SC-005 draws are reproducible and always possible | `bonus-draw.property.test.ts` (100 seeds) | covered |
| SC-006 nothing else moved | the full suite, every preset's golden results | covered |
| SC-007 an entrant can work out a callsign's value | the rules page's table and example (`rules-text-023.test.ts`); hand check in quickstart | covered |

## 025 re-run a finished contest from members' logs

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001–FR-002 organiser only, through the front door; local or live, asking first | `scripts/admin/rerun.test.ts` (dispatch: a real run is a write, a dry run isn't); `tests/e2e/rerun.spec.ts` | covered |
| FR-003 logs and entrant list read on the organiser's computer, hashed, never sent | `apps/worker/test/rerun/source.test.ts`; `scripts/admin/rerun.test.ts` | covered |
| FR-004–FR-005 closed or judging contests; never final; never still taking uploads | `apps/worker/test/entries/enter-for-rerun.test.ts`; `apps/worker/test/rerun/plan.test.ts`; `live-order.test.ts` (registered after its close) | covered |
| FR-006–FR-008 the dry run: entrants, refusals, eligibility, other contests, writes, scores; writes nothing; same checks as the import | `apps/worker/test/rerun/plan.test.ts`, `dry-run.test.ts` (table digests), `import.test.ts` (scores equal the dry run's) | covered |
| FR-007 comparison with the published results | `apps/worker/test/rerun/compare.test.ts`; `scripts/admin/rerun.real-data.node.test.ts` (private logs) | covered |
| FR-009–FR-010 existing accounts reused; new records have no key | `apps/worker/test/rerun/import.test.ts`; `claim.test.ts` | covered |
| FR-011 entry with the list group, by the organiser, first contact as first upload | `enter-for-rerun.test.ts`; `import.test.ts` | covered |
| FR-012 the upload's own checks against the contest's window; arrival at the contact | `apps/worker/test/rerun/checks.test.ts` (parity with the upload batch) | covered |
| FR-013 scores by the site's rebuild | `import.test.ts`; `budget.test.ts` | covered |
| FR-014 a second run changes nothing; a stopped run carries on | `import.test.ts`; `budget.test.ts` (same results as one run) | covered |
| FR-015 one audit row per run, with file hashes | `import.test.ts`; `budget.test.ts`; `apps/worker/test/audit.test.ts` | covered |
| FR-016 no activity | `import.test.ts` | covered |
| FR-017 the results steps as usual; certificates verify | `apps/worker/test/rerun/public.test.ts`; `tests/e2e/rerun.spec.ts` | covered |
| FR-018 the public re-run note on Overview and Results | `public.test.ts`; `apps/web/src/pages/contest-rerun.test.tsx`; `tests/e2e/rerun.spec.ts` (axe) | covered |
| FR-019 the same public entrant pages | `public.test.ts` | covered |
| FR-020 public as soon as imported | `public.test.ts`; `tests/e2e/rerun.spec.ts` (leaderboard before finalising) | covered |
| FR-021 removal on request by a judging adjustment (or a correction once final) | `public.test.ts` (disqualify) | covered |
| FR-022 no personal data beyond an upload's | `import.test.ts` (no credentials); the contacts go through the upload's own statement | covered |
| SC-001 147 of 147 | `scripts/admin/rerun.real-data.node.test.ts`; research R12 (the stored scores after the rehearsal) | covered (local) |
| SC-002 dry run = leaderboards | `import.test.ts` | covered |
| SC-003 a second run changes nothing | `import.test.ts`; research R12 (3 rows: timestamp, version bump, audit) | covered |
| SC-004 unclaimed records can't be signed in to | `claim.test.ts`; `tests/e2e/rerun.spec.ts` | covered |
| SC-005 within three days | research R12: five days at the 70,000-row guard (about 330,000 rows) | **not met** (owner decision) |
| SC-006 no uploads afterwards | `import.test.ts` | covered |

## 026 unofficial fun awards and themed certificates

| Requirement | Test file(s) | Status |
|---|---|---|
| FR-001 switch on or off, with a reason; refused once final | `apps/worker/test/fun/settings.test.ts`; `scripts/results/fun.test.ts`; `apps/worker/test/audit.test.ts` | covered |
| FR-002 preview at any time before final, writing nothing | `apps/worker/test/fun/preview.test.ts` (table digests); `scripts/results/fun.test.ts` | covered |
| FR-003 only counting contacts after adjustments | `packages/rules-engine/test/unit/fun/measure.test.ts`; `apps/worker/test/fun/finalise.test.ts` (a disallowed contact counts towards nothing) | covered |
| FR-004 the seventeen measures and figure lines | `packages/rules-engine/test/unit/fun/measure.test.ts`, `kinds.test.ts`, `fun-awards.test.ts`; `packages/rules-engine/test/unit/enrich-fields.test.ts` | covered |
| FR-005 joint winners on the displayed figure; no tie-break | `fun-awards.test.ts`; `apps/worker/test/fun/results-api.test.ts` (winners by callsign) | covered |
| FR-006 awards the contacts can't support aren't given, with a reason | `fun-awards.test.ts`; `scripts/admin/fun.real-data.node.test.ts` (Island Hopper) | covered |
| FR-007 any number per entrant; no effect on the official results | `apps/worker/test/fun/certificates.test.ts`; `finalise.test.ts` | covered |
| FR-008 stored with the revision; fixed after final; a correction works them out again | `apps/worker/test/fun/finalise.test.ts`; `apps/worker/test/migration-0013.test.ts` | covered |
| FR-009 a public, verifiable A4 certificate marked unofficial | `apps/worker/test/fun/certificates.test.ts`; `apps/web/src/pages/certificate.test.tsx`; `tests/e2e/fun-awards.spec.ts` (one PDF page) | covered |
| FR-010 print all the current fun certificates | `certificates.test.ts` (the list); `certificate.test.tsx`; `tests/e2e/fun-awards.spec.ts` (one page each) | covered |
| FR-011 the Results tab's section after the official results; nothing before final | `apps/worker/test/fun/results-api.test.ts`; `apps/web/src/pages/results-fun.test.tsx`; `tests/e2e/fun-awards.spec.ts` | covered |
| FR-012 through the front door; reasons recorded | `scripts/results/fun.test.ts`; `scripts/admin/dispatch.test.ts` (`results fun` writes only with on or off); `apps/worker/test/organisers/organisers.test.ts`; `apps/web/src/organiser/contest.test.tsx` | covered |
| FR-013 countries, zones and continents from the frozen country file | `measure.test.ts`; `enrich-fields.test.ts` | covered |
| FR-014 the same every time | `fun-awards.test.ts`; `finalise.test.ts` (equal to the preview; unchanged by a rebuild) | covered |
| FR-015 accessibility and 320 px | `apps/web/src/contrast.test.ts`; `tests/e2e/fun-awards.spec.ts` (axe, reflow); `tests/acceptance/views.ts` (the print-all page in the sweep) | covered |
| FR-016 fits the Free plan | `finalise.test.ts` (fewer than 100 rows); `preview.test.ts` (writes nothing); docs/FREE_TIER_BUDGET.md | covered |
| FR-017 a theme from the rules for every certificate | `apps/worker/test/fun/theme.test.ts` (presets, order, responses) | covered |
| FR-018 the tiles theme: callsign tiles with values, plain callsign for screen readers | `apps/web/src/pages/certificate.test.tsx` | covered |
| FR-019 every theme on one A4 page, AA contrast, decoration hidden | `certificate.test.tsx`; `contrast.test.ts`; each theme printed and checked in a browser (research R13) | covered |
| SC-001 all seventeen given for Scrabble 2026 | `scripts/admin/fun.real-data.node.test.ts` (private logs): 16 given; Island Hopper needs IOTA references the logs don't carry | accepted by the owner, 2026-12-11 (research.md) |
| SC-002 at least 15 of 17 match the reference | `fun.real-data.node.test.ts`: 12 match; each difference explained in research.md § "Differences from the reference" | accepted by the owner, 2026-12-11 |
| SC-003 preview and print in under five minutes | `scripts/results/fun.test.ts`; `tests/e2e/fun-awards.spec.ts` (seconds) | covered |
| SC-004 one A4 page, "Unofficial" | `tests/e2e/fun-awards.spec.ts`; `certificate.test.tsx` | covered |
| SC-005 rebuilds and reference data change nothing | `finalise.test.ts` | covered |
| SC-006 the section passes the accessibility check at 320 px | `tests/e2e/fun-awards.spec.ts` (axe, reflow) | covered |

## 027 entrant avatars

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 every entrant has an avatar; a badge of the last three characters without a photo | `apps/web/src/avatar/badge.test.ts`; `avatar.test.tsx`; `entrant.test.tsx`; `leaderboard.test.tsx`; `tests/e2e/avatars.spec.ts` | covered |
| FR-002 the badge colour from the theme by the callsign alone | `badge.test.ts`; `apps/web/src/contrast.test.ts` (eight colours, 4.5:1) | covered |
| FR-003 a badge needs no file and no request | `avatar.test.tsx` (a span, no image) | covered |
| FR-004 choose a photo, or take one on a phone | `apps/web/src/pages/account.test.tsx`; `tests/e2e/avatars.spec.ts` | covered |
| FR-005 a preview exactly as saved | `apps/web/src/avatar/editor.test.tsx` (the saved drawing equals the previews); `avatars.spec.ts` | covered |
| FR-006 move, zoom, turn and reset; mouse, touch and keyboard; phone photos the right way up | `frame.test.ts`; `editor.test.tsx`; `load.test.ts`; `avatars.spec.ts` (touch drag, keyboard, sideways photo) | covered |
| FR-007 a fixed-size square, edge to edge | `frame.test.ts` (500 frames cover the square); `apps/worker/test/avatars/check.test.ts` (exact sizes) | covered |
| FR-008 Cancel stores nothing | `account.test.tsx`; `avatars.spec.ts` | covered |
| FR-009 only the entrant changes their own photo | `apps/worker/test/avatars/me.test.ts` (signed out, other entrants, cross-origin, suspended) | covered |
| FR-010 PNG, JPEG or WebP by content | `check.test.ts`; `me.test.ts` (every unsafe fixture refused); radio-kit `inspectRaster` tests | covered |
| FR-011 checked on arrival: type, bytes, size | `check.test.ts`; `me.test.ts` (body limit) | covered |
| FR-012 no hidden details stored | radio-kit `stripMetadata`; `encode.test.ts`; `me.test.ts` (EXIF, GPS, text, profile refused) | covered |
| FR-013 served from the site with the checked type and strict headers | `serve.test.ts`; `apps/worker/test/avatars/public.test.ts` (stored bytes that no longer pass are not served) | covered |
| FR-014 a daily limit on saves | `me.test.ts` (the 11th save, the next day) | covered |
| FR-015 named by the site; no uploaded name kept | `serve.test.ts` (`avatar.<ext>`); `public.test.ts` | covered |
| FR-016 approval before showing | `organiser.test.ts`; `public.test.ts` (a waiting photo is 404); `avatars.spec.ts` | covered |
| FR-016a one waiting photo; replacing or withdrawing deletes it | `me.test.ts` | covered |
| FR-016b organisers see waiting photos and decide | `organiser.test.ts`; `apps/web/src/organiser/organiser.test.tsx`; `scripts/entrants/avatars.test.ts`; attention in `organisers.test.ts` | covered |
| FR-016c remove an approved photo with a reason | `organiser.test.ts`; `organiser.test.tsx`; `avatars.test.ts` | covered |
| FR-016d the entrant sees waiting, rejected or removed, and why | `account.test.tsx`; `me.test.ts` (dismiss); `avatars.spec.ts` | covered |
| FR-016e a late decision changes nothing and says so | `organiser.test.ts` (409, nothing changed, including the contest caches) | covered |
| FR-017 replaced, withdrawn, rejected or removed photos are deleted | `me.test.ts`; `organiser.test.ts` | covered |
| FR-018 audited without the picture | `me.test.ts`; `organiser.test.ts`; `apps/worker/test/audit.test.ts` | covered |
| FR-019 suspended or deleted accounts show no photo; deletion deletes it | `public.test.ts`; `apps/worker/test/public/avatars-views.test.ts`; `deletion.test.ts`; `scripts/entrants/entrants.test.ts` (suspend refreshes the pages) | covered |
| FR-020 approved photos public; waiting ones private and never shared-cached | `public.test.ts`; `me.test.ts` (`no-store, private`) | covered |
| FR-021 entrant page, header, leaderboard and results rows | `avatars-views.test.ts`; `entrant.test.tsx`; `leaderboard.test.tsx`; `avatars.spec.ts` | covered |
| FR-022 a failed picture falls back to the badge | `avatar.test.tsx` | covered |
| FR-023 a change shows when a page next loads | `avatars-views.test.ts` (the cached board is rebuilt); `avatars.spec.ts`. A browser may reuse a public page it has just loaded for 30 seconds, as for every public page (006) | covered, within 30 seconds for a returning browser |
| FR-024 not on certificates | no certificate code reads avatars (`apps/web/src/pages/CertificateArt.tsx` unchanged) | covered |
| FR-025 no extra request per row; within the free plan | `avatars-views.test.ts` (same queries with 200 photos); docs/FREE_TIER_BUDGET.md § 027 | covered |
| SC-001 every entrant shows an avatar | `avatars.spec.ts` | covered |
| SC-002 choose, frame and save in under a minute | `avatars.spec.ts` (seconds, both sizes) | covered |
| SC-003 every unsafe test file refused | `me.test.ts`; `check.test.ts` | covered |
| SC-004 no hidden details stored | `encode.test.ts`; `me.test.ts`; radio-kit tests | covered |
| SC-005 no one changes another's photo; waiting photos private | `me.test.ts`; `organiser.test.ts` (404 for entrants) | covered |
| SC-006 a 200-photo board within the limits | `avatars-views.test.ts`; docs/FREE_TIER_BUDGET.md | covered |
| SC-007 accessibility, keyboard and 320 px | `avatars.spec.ts` (axe, keyboard, 320 px); `contrast.test.ts` | covered |
| SC-008 an organiser decides in under 30 seconds | `avatars.spec.ts` (approve and reject from the page) | covered |

## 028 country flags

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 every entity maps to its own flag, another's (with the reason) or the placeholder | radio-kit `src/flags/flags.test.ts` (completeness, `why` rules) | covered |
| FR-002 the mapping and pictures live in radio-kit | radio-kit `src/flags/`; `apps/web/vite.config.ts` copies them at build; no copy in this repository | covered |
| FR-003 a check fails, naming the entity, when the bundled file has an unmapped entity | radio-kit `flags.test.ts` (against the snapshot); `scripts/refdata/commands.test.ts` and `scripts/ops/doctor.node.test.ts` (report on a newer file) | covered |
| FR-004 the placeholder is visibly a placeholder, flag-sized | radio-kit `placeholder.svg`, `flags.test.ts` (`inspectRaster` 32 × 24) | covered |
| FR-005 licences compatible and listed | flag-icons (MIT) served at `/licences/flag-icons-MIT.txt`; README "Licence" | covered |
| FR-006 served by the site; no request elsewhere | `tests/e2e/flags.spec.ts` (every request on the site; the PNG and its cache header) | covered |
| FR-007 decorative (`alt=""`); names unchanged | `apps/web/src/frame/flag.test.tsx`; `apps/web/src/flags/callsigns.test.tsx` (link and heading names); `flags.spec.ts` (axe) | covered |
| FR-008 only for DXCC entities | `apps/worker/test/flags/lists.test.ts` (grid-square contest has no flag fields); `contacts.test.ts` | covered |
| FR-009 one small size with a thin edge | `.flag` in `styles.css` (16 × 12, outline `--wa-flag-edge`); `contrast.test.ts` (edge ≥ 3:1) | covered |
| FR-010 no sideways scroll at 320 px; no jump on load | `flags.spec.ts` (320 px); fixed `width`/`height` on every flag | covered |
| FR-011 no flags on certificates | `apps/web/src/pages/certificate.test.tsx` (none even when the data has one); `flags.spec.ts` | covered |
| FR-012 grid rows | `lists.test.ts`; `apps/web/src/flags/lists.test.tsx`; `flags.spec.ts` | covered |
| FR-013 "What you need next" | `lists.test.ts`; `lists.test.tsx` | covered |
| FR-014 rules page list: sorted, counted, closed when long | `lists.test.ts`; `lists.test.tsx`; `flags.spec.ts` | covered |
| FR-015 Country column in My contacts and the upload preview, "Not recognised" | `apps/worker/test/flags/contacts.test.ts`; `apps/web/src/flags/contacts.test.tsx`; `apps/web/src/upload/preview.test.ts`; `custom-values.test.tsx` | covered |
| FR-016 callsign flags on leaderboards, results, entrant pages and the Hall of Fame | `apps/worker/test/flags/callsign-flags.test.ts`, `home-entity.test.ts`; `apps/web/src/flags/callsigns.test.tsx`; `flags.spec.ts` | covered |
| FR-017 no flag when the callsign has no country | `home-entity.test.ts` (/MM → none); `callsign-flags.test.ts` (field absent) | covered |
| FR-018 no flags on the map | `apps/web/src/pages/entrant.test.tsx`; `lists.test.ts`; `flags.spec.ts` | covered |
| FR-019 no added database reads | `callsign-flags.test.ts`, `lists.test.ts`, `contacts.test.ts` (statement counts recorded before the change) | covered |
| FR-020 only the flags shown; 200 rows within 50 KB | `loading="lazy"`; docs/FREE_TIER_BUDGET.md § 028 (489 bytes a flag on average, 1.8 KB at most) | covered for boards of up to 27 countries at the largest size, about 100 on average |
| FR-021 cached by browsers | `apps/web/public/_headers` (`/flags/*` a week); `flags.spec.ts` | covered |
| SC-001 every entity mapped; the check fails otherwise | radio-kit `flags.test.ts`; `unmappedEntities` | covered |
| SC-002 every name and callsign on the listed pages has its flag | `callsigns.test.tsx`; `lists.test.tsx`; `flags.spec.ts` | covered |
| SC-003 the same database reads | as FR-019 | covered |
| SC-004 a 200-row board within 50 KB; nothing on a second visit | as FR-020 and FR-021 | covered, as FR-020 |
| SC-005 accessibility checks pass; names read once | `flags.spec.ts` (axe on each page); `callsigns.test.tsx` | covered |
| SC-006 no sideways scroll at 320 px | `flags.spec.ts` | covered |
| SC-007 no request to another site | `flags.spec.ts` | covered |

## 029 year on the air

Engine tests are in `packages/rules-engine/test/unit/wrapped/`; Worker tests in
`apps/worker/test/wrapped/`; page tests in `apps/web/src/wrapped/`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 contacts in the year, under the callsign and approved aliases, after disallowances, with the country file at publish | `read.test.ts` (periods, any contest but a draft, exclusions, disallowances, approved and revoked aliases); `scripts/wrapped/commands.test.ts` (country version recorded) | covered |
| FR-002 worked out only by the organiser's local command | `commands.test.ts`; the Worker only reads rows (`view.test.ts`: no scoring) | covered |
| FR-002a wording: contacts that counted, never "sent", no days on air or streaks | `lines.test.ts` ("never speaks of days on air, streaks or quiet months") | covered |
| FR-003 fixed, documented and tested rules | `figures.test.ts` (byte-identical JSON in any order), `cards.test.ts`, `lines.test.ts`, `personality.test.ts` | covered |
| FR-004 club comparisons use only members compared, revealing no one | `club.test.ts` (at least 5 compared; percentile floored to 10s, 10–90); `cards.test.ts` (rarest catch) | covered |
| FR-005 new for you and change on last year from earlier contacts, else left out | `figures.test.ts`; `cards.test.ts`; `read.test.ts` (earlier contacts) | covered |
| FR-006 one row per member (figures only) and one for the club; counted | `commands.test.ts`; `figures.test.ts` (under 8 KB); `migration-0017.test.ts`; FREE_TIER_BUDGET.md § 029 | covered |
| FR-007 preview, publish, republish, take-down with a reason, audited | `commands.test.ts` | covered |
| FR-008 one request, one row, no scoring | `view.test.ts` (at most 2 statements; 1 in practice) | covered |
| FR-009 drawn by the site; nothing from outside | `cards.test.tsx`; `tests/e2e/wrapped.spec.ts` (no request to another origin) | covered |
| FR-010 bright cards, each its own gradient, AA contrast | `cards.test.tsx` (a gradient per card); `apps/web/src/contrast.test.ts`; `wrapped.spec.ts` (axe on every card) | covered in the light theme; the site has no dark theme (owner, 2026-12-05) |
| FR-011 animation per card, none with reduced motion | `story.test.tsx`, `cards.test.tsx` (no confetti); `wrapped.spec.ts` (no animation class) | covered; frame rate checked by eye, not by a test |
| FR-012 touch, mouse and keyboard; no automatic advance; text versions | `story.test.tsx`; `wrapped.spec.ts` (keys, taps, 6.5 s without moving) | covered |
| FR-013 a card left out when the contacts can't support it | `cards.test.ts` ("is left out …"); `cards.test.tsx`, `story.test.tsx` | covered |
| FR-014 share picture made in the browser; share sheet or download | `share.test.tsx`, `share-buttons.test.tsx`; `wrapped.spec.ts` (PNG 1080 × 1920) | covered |
| FR-015 public link without signing in; private; alias redirect; one "nothing to see" | `view.test.ts`, `choice.test.ts`, `choice.test.tsx`, `link.test.tsx`; `wrapped.spec.ts` | covered |
| FR-015b callsigns on the buddy and furthest cards | `cards.test.tsx` | covered |
| FR-015a link previews naming the member and club; one picture a year | `og.test.ts` (one read; picture by version); `scripts/wrapped/picture.node.test.ts`; `wrapped.spec.ts` (tags in the served HTML) | covered |
| FR-016 club card: totals and public members only, with a minimum | `club.test.ts`; `view.test.ts` (choice read now); `commands.test.ts` (none under 3 members); `club.test.tsx` | covered |
| SC-001 every figure matches a hand-worked count | engine tests above, on hand-worked logs | covered |
| SC-002 opens in under 2 seconds from one request | one request and one read (`view.test.ts`); the story chunk is 1.7 KB | covered by design; not timed on a phone |
| SC-003 100 members, fewer than 200 rows | `commands.test.ts` (members + 2); FREE_TIER_BUDGET.md § 029 | covered |
| SC-004 accessibility checks; keyboard and screen reader | `wrapped.spec.ts` (axe and reflow on every card, desktop and 360 px phone); `story.test.tsx` | covered in the light theme (no dark theme) |
| SC-005 share picture without another service | `wrapped.spec.ts`; `share.test.tsx` | covered; the 3 seconds not timed on a phone |

## 030 organiser dashboard

Worker tests are in `apps/worker/test/activity/`; page tests in `apps/web/src/activity/`; the
backfill's in `scripts/activity/`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 part of the Organiser area, organisers only, the same 404 for everyone else | `overview.test.ts`, `scheme.test.ts`, `members.test.ts`, `nearly.test.ts` (404 signed out and for a member); `overview.test.tsx`; `tests/e2e/activity.spec.ts` | covered |
| FR-002 only data the site already holds; nothing new about members | `migration-0018.test.ts` (counts and dates only; deleted with the account) | covered |
| FR-003 downloads audited with the organiser and the filter | `members.test.ts` (`organiser.activity_download`); `members.test.tsx`; `activity.spec.ts` (the CSV's rows) | covered |
| FR-004 headline figures | `overview.test.ts` (each against SQL); `overview.test.tsx`; rehearsal step 14 | covered |
| FR-005 each scheme's figures and weekly trend | `scheme.test.ts` (each against SQL; one upload into three schemes counts once in each); `scheme.test.tsx` | covered |
| FR-006 each member with a status; quiet days changed with a reason, audited | `members.test.ts`; `scripts/entrants/quiet-days.test.ts`; `settings.test.ts`; `members.test.tsx`; `activity.spec.ts` | covered |
| FR-007 every figure in words; every chart with a table version | `overview.test.tsx`, `scheme.test.tsx` (sentences, `Show as a table`, decorative SVG); `activity.spec.ts` (axe) | covered |
| FR-008 small weekly summary rows, kept when an upload finishes | `fold.test.ts` (receiving, repeats, replace, hand entries, removals); `improved.test.ts`; `prune.test.ts` (staging) | covered; organiser re-runs are left out (spec 025 FR-016) |
| FR-009 one request, summary rows, no scoring | `overview.test.ts`, `members.test.ts`, `scheme.test.ts` (one batch, under 5,000 rows for 300 members) | covered; Nearly there reads the board's scores and at most 20 members' credits (research R10) |
| FR-010 a one-off backfill from past uploads, previewed first, audited | `scripts/activity/commands.test.ts` (equal to the live fold; idempotent; within the write budget) | covered; the live run waits for the owner |
| FR-011 Nearly there from stored standings and credits | `nearly.test.ts` (sets, bingo, none, at most 20, nothing written) | covered for whole sets and full cards; per-value sets and award levels aren't stored (research R10) |
| SC-001 "who hasn't uploaded for a month?" and "which scheme is busiest?" | `members.test.tsx` (filter Gone quiet); `scheme.test.tsx` (sort by uploads) | covered |
| SC-002 every figure matches a direct query | `overview.test.ts`, `scheme.test.ts`; rehearsal step 14 | covered |
| SC-003 under 1 second, under 8 ms CPU, under 5,000 rows | rows: the cost tests above (2,249 / 2,413 / 653); FREE_TIER_BUDGET.md § 030 | rows covered; time and CPU not measured on the live site |
| SC-004 unreachable by anyone else | the 404 tests above; `activity.spec.ts` | covered |

## 033 year on the air motion and music

Page tests are in `apps/web/src/wrapped/`; Worker tests in `apps/worker/test/wrapped/`; the
command's in `scripts/wrapped/`. The end-to-end checks are in `tests/e2e/wrapped.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 every card has its own entrance | `cards.test.tsx` (the entrance hooks on each card); `motion.test.ts`; `wrapped.spec.ts` (every card, member's and club's) | covered |
| FR-002 entrances within 3 s; text there from the start | `cards.test.tsx` (the words at first render); `wrapped.spec.ts` (every animation ends by 3,000 ms) | covered |
| FR-003 the finale, once a visit | `player-motion.test.tsx`; `wrapped.spec.ts` (the club's members card) | covered |
| FR-004 a transition per card, reversed going back, under 0.7 s | `motion.test.ts`; `player-transitions.test.tsx`; `wrapped.spec.ts` (`data-transition`, `data-direction`, the leaving card by 700 ms) | covered |
| FR-005 moves take effect at once, nothing queues or skips | `player-transitions.test.tsx` (quick moves); `wrapped.spec.ts` (holding → to the last card) | covered |
| FR-006 reduced motion: no motion | `player-motion.test.tsx`, `player-transitions.test.tsx`; `wrapped.spec.ts` (no animations on any card, member's and club's) | covered |
| FR-007 no automatic advance (Play only) | `story.test.tsx` (029); `player-transitions.test.tsx` (Play) | covered |
| FR-008 music only from the first tap, click or key press, fading in | `sound.test.ts`; `player-sound.test.tsx`; `wrapped.spec.ts` (`idle` until the first move) | covered |
| FR-009 a Music button on every card, state in words; none without music | `player-sound.test.tsx`; `wrapped.spec.ts` (keyboard, axe) | covered |
| FR-010 the mute kept on the device only | `sound.test.ts` (storage, and memory when blocked); `wrapped.spec.ts` (reload) | covered |
| FR-011 plays on through the last card (amended 2026-12-13); fades out on leaving and on muting; pauses when hidden; loops | `sound.test.ts`; `player-sound.test.tsx`; `wrapped.spec.ts` | covered; the loop is the element's own |
| FR-012 from the site, at most 2 MB, only when a story opens | `music.test.ts` (ranges, versions, statements); `scripts/wrapped/music.test.ts` (the cap); `wrapped.spec.ts` (none from the home page) | covered |
| FR-012a installation data, set and cleared with an audited command | `scripts/wrapped/music.test.ts`; `migration-0019.test.ts` | covered; the live upload waits for the owner |
| FR-013 the story works without the music | `sound.test.ts` (`error`, `blocked`); `player-sound.test.tsx` ("Music unavailable") | covered |
| FR-014 the share picture unchanged | `share.ts` untouched since 029; `share.test.ts`, `share-buttons.test.tsx` | covered |
| FR-015 Help credits the music | `help.test.tsx` | covered |
| FR-016 the site's rules: tokens, no inline styles, nothing from elsewhere, the bundle | `contrast.test.ts` (029's pairs; the button is on the page, not the card); `wrapped.spec.ts` (no other origin); `scripts/check-bundle.ts` | covered |
| SC-001 every card has an entrance and a transition | `motion.test.ts`; `wrapped.spec.ts` | covered |
| SC-002 under 0.7 s and 3 s | `wrapped.spec.ts` | covered |
| SC-003 nothing moves with reduced motion | `wrapped.spec.ts` | covered |
| SC-004 no sound before the first move; the button by keyboard; axe | `wrapped.spec.ts` | covered |
| SC-005 no track on other pages; the story's download | `wrapped.spec.ts`; FREE_TIER_BUDGET.md § 033 | covered |
| SC-006 smooth on a phone | checked by eye (quickstart.md § 2) | not automated |
| SC-007 the share picture unchanged | `git diff` of `share.ts` against 029 is empty | covered |

## 034 month bonus detail

Engine tests are in `packages/rules-engine/test/unit/`; Worker tests in `apps/worker/test/`; page
tests in `apps/web/src/public/period-detail.test.tsx`. The end-to-end checks are in
`tests/e2e/period-detail.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 contacts per period | `period-detail.test.ts` (engine); `scoring/period-detail-writer.test.ts` (equal to a recount); `period-detail.spec.ts` | covered |
| FR-002 a count per bonus size, smallest first, zeros shown | `period-detail.test.ts` (engine, zeros kept); `period-detail.test.tsx` | covered |
| FR-003 the best contact, ties to the earliest | `period-detail.test.ts` (engine ties); `period-detail.test.tsx` (the cell text) | covered |
| FR-004 one worked callsign per entrant per period, nothing else | `period-detail.test.ts` (engine: only call, points, times, label stored) | covered |
| FR-005 the introduction, largest first, or "no bonuses" | `period-bonuses.test.ts` (25 for Scrabble 2026); `period-detail.test.tsx` | covered |
| FR-006 the same on Leaderboard and Results | `public/period-detail.test.ts` (both views); `period-detail.test.tsx` | covered |
| FR-007 nothing about unrevealed secret bonuses | `public/period-detail-secrets.test.ts`; `period-detail.spec.ts` (page and every board response) | covered |
| FR-008 frozen with each revision | `scoring/period-detail-writer.test.ts` (finalise, then a correction) | covered |
| FR-009 Scrabble 2026 by the backfill, nothing else changed | `results/detail.test.ts`; `scripts/results/detail.test.ts`; `scripts/admin/detail.real-data.node.test.ts` (local data only) | covered |
| FR-010 other tables unchanged | `public/period-detail.test.ts` (the year table); `period-detail.test.tsx` (no detail, no columns) | covered |
| FR-011 WCAG 2.1 AA, 320 px | `period-detail.spec.ts` (axe, 320 px); tokens only | covered |
| FR-012 no slower, within budget | `public/period-detail.test.ts` (statement counts); FREE_TIER_BUDGET.md § 034 | covered |
| SC-001 Scrabble 2026 matches a recount | `scripts/admin/detail.real-data.node.test.ts` (20 entrants × 11 months) | covered (local) |
| SC-002 25 bonuses across 11 months | `period-bonuses.test.ts` | covered |
| SC-003 the secret sweep | `period-detail.spec.ts`; `public/period-detail-secrets.test.ts` | covered |
| SC-004 no result changes | `results/detail.test.ts`; `detail.real-data.node.test.ts` | covered |
| SC-005 as quick as today | statement counts as above | covered |
| SC-006 a member can answer from the table | checked by eye (quickstart.md) | not automated |
| SC-007 axe at 320 px and on desktop | `period-detail.spec.ts` | covered |

## 031 weekly newsletter

Worker tests are in `apps/worker/test/newsletter/`; the CLI's in `scripts/admin/newsletter.test.ts`;
the page tests in `apps/web/src/organiser/newsletter.test.tsx`. The end-to-end check is
`tests/e2e/newsletter.spec.ts` (without an email binding).

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 set, change, test and remove one address, audited without it | `settings.test.ts`; `routes.test.ts` (address, test, remove; the audit never holds it); `newsletter.spec.ts` | covered |
| FR-002 only that address; no member addresses | `job.test.ts` (one send, to the list; SC-004); `issues.ts` sends only to `newsletter.to` | covered |
| FR-003 quiet weeks: nothing or a short issue | `job.test.ts` (skip and short); `render.test.ts` (the short issue); `routes.test.ts` | covered |
| FR-004 built from recorded data, never `contacts` | `gather.test.ts` (each section against the site's own view; no statement reads `contacts`) | covered |
| FR-005 HTML with a plain-text version | `render.test.ts`; `job.test.ts` (both reach the binding) | covered |
| FR-005a no SVG; PNG or JPEG pictures | `render.test.ts` (`assertEmailSafe`; the logo as text when WebP); radio-kit `email.test.ts` | covered |
| FR-005b every figure as text, in both versions | `render.test.ts` (each figure in the HTML and the text) | covered |
| FR-005c checked in the named mail clients | Send me a copy (`routes.test.ts`); the client check itself (quickstart § 3) | to do before switching on |
| FR-005d the organiser's note, shown at once, cleared when sent | `routes.test.ts` (re-render); `job.test.ts` (cleared); `newsletter.spec.ts` (in the preview frame) | covered |
| FR-005e consistent design | radio-kit email blocks; `render.test.ts` | with FR-005c |
| FR-006 empty sections left out; at most 5, then "and N more" | `render.test.ts`; `gather.test.ts` | covered |
| FR-007 callsigns and public information only | `gather.test.ts` (hidden entrants left out; public fields only) | covered |
| FR-008 leaderboard links and the footer | `render.test.ts` (links absolute to the site; the footer) | covered |
| FR-009 prepared by the scheduled job on Sunday | `job.test.ts` (a few sections a run); `week.test.ts` | covered |
| FR-010 sent once unless held | `routes.test.ts` (two Send now presses at once); `job.test.ts` (held; run again sends nothing) | covered |
| FR-011 audited; failures to the notices and digest | `job.test.ts` (retry, then failed, notice, digest item) | covered |
| FR-012 the installation's own binding and From address | `mailer.test.ts`; `routes.test.ts` (From name) | covered |
| SC-001 one issue a week, no organiser action | `job.test.ts` (Sunday prepare, Monday send) | covered |
| SC-002 figures match the site | `gather.test.ts` | covered |
| SC-003 under 10,000 rows for 300 members | `gather.test.ts` (9,242 rows measured) | covered |
| SC-004 no entrant email stored | `job.test.ts` | covered |
| Accessibility (WCAG 2.1 AA, 320 px) | `newsletter.spec.ts` (axe at 320 px and on desktop) | covered |

## 032 QRZ logbook sync

Worker tests are in `apps/worker/test/qrz/`. The page tests are `apps/web/src/upload/qrz/` and
`apps/web/src/pages/account.test.tsx`. The CLI's tests are in `scripts/admin/qrz.test.ts` and
`scripts/ops/doctor.node.test.ts`. The kit's QRZ client is tested in radio-kit `test/qrz/` and
`test/auth/seal.test.ts`. The end-to-end check is `tests/e2e/qrz.spec.ts`, against a local
stand-in for QRZ.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 add and remove keys, one per callsign held | `links.test.ts`; `callsigns.test.ts` (a fourth refused); `routes.test.ts`; `panel.test.tsx`; `qrz.spec.ts` | covered |
| FR-002 kept on this device or on the site | `routes.test.ts` (switches storage); `account.test.tsx` (moves a device key to the site) | covered |
| FR-003 a device key only as a salted hash | `keys.test.ts`; `no-key.test.ts`; `routes.test.ts` (SC-005) | covered |
| FR-004 a site key sealed with AES-GCM | `keys.test.ts`; radio-kit `seal.test.ts`; `no-key.test.ts` (T036) | covered |
| FR-005 removing a key or the account deletes it | `links.test.ts` (removes with its records); `deletion.test.ts`; `device-keys.test.ts` | covered |
| FR-006 only records after the highest log id | `job.test.ts` (AFTERLOGID from the place); `pull.test.ts` (web: from the position, US1-3) | covered |
| FR-007 matched by station callsign; no station is the link's | `pull.test.ts` (worker and web); `callsigns.test.ts` | covered |
| FR-008 the same credits as a file upload | `pull.test.ts` (SC-002); `job.test.ts` (SC-002) | covered |
| FR-008a first pull from the earliest open scheme | `links.test.ts`; `job.test.ts` (BETWEEN); `pull.test.ts` (web) | covered |
| FR-008b the log id each contact came from | `records.test.ts`; `routes.test.ts` (links pairs) | covered |
| FR-008c changed records since the day before | `job.test.ts` (MODSINCE); `changes.test.ts` (US4-1 to US4-3); `pull.test.ts` (web) | covered |
| FR-008d deletions found by log ids | `job.test.ts`; `changes.test.ts` (SC-006); `panel.test.tsx` (asks first) | covered |
| FR-008e only schemes open for uploads re-scored | `records.test.ts` (US4-6) | covered |
| FR-008f what can't count is dropped | `pull.test.ts` (no trace but the position) | covered |
| FR-009 QRZ errors in plain words | `routes.test.ts` (down, unreadable, refused); `pull.test.ts` (web); `panel.test.tsx`; `qrz.spec.ts` | covered |
| FR-010 one relay, the kit's grammar only | `routes.test.ts` (one read; refuses outside the grammar); radio-kit `options.test.ts` | covered |
| FR-011 relay: session, same origin, rate limit, size | `routes.test.ts` | covered |
| FR-012 a due time per key, daily, weekly check | `links.test.ts` (random first pull and check); `job.test.ts` | covered |
| FR-012a at most 2 links a run within the CPU budget | `job.test.ts`; `load.test.ts` (SC-004) | covered |
| FR-012b nothing due: no request, no write | `job.test.ts` | covered |
| FR-012c no reply kept between runs | `job.test.ts` (dropped and asked again) | covered |
| FR-012d overdue keys in doctor and the daily notice | `attention.test.ts`; `doctor.node.test.ts`; `qrz.test.ts` (`qrz status`) | covered |
| FR-013 the same scoring and import store | `pull.test.ts`; `job.test.ts` (SC-002) | covered |
| FR-014 a refused key stops until entered again; paused uploads | `job.test.ts`; `routes.test.ts` (re-entered key clears it; only the due time while stopped) | covered |
| FR-015 Pull now, rate-limited | `routes.test.ts`; `account.test.tsx` | covered |
| FR-016 an identifiable User-Agent | `routes.test.ts`; radio-kit `client.test.ts` | covered |
| FR-017 every change and pull audited, never the key | `links.test.ts`; `routes.test.ts`; `no-key.test.ts` | covered |
| FR-018 refused over a week in the daily notice | `attention.test.ts` | covered |
| SC-001 contacts on the site without an export | `qrz.spec.ts` | covered |
| SC-002 a pull scores as an upload | `pull.test.ts`; `job.test.ts` | covered |
| SC-003 nothing new: one request, nothing recorded | `job.test.ts`; `qrz.spec.ts` (second pull) | covered (verify against the real API, T002) |
| SC-004 within the Free plan's CPU | `bench/qrz-page.bench-test.ts`; `load.test.ts` | covered |
| SC-005 a device key nowhere on the site | `no-key.test.ts`; `routes.test.ts` | covered |
| SC-006 after an edit and a deletion, standings as an upload | `changes.test.ts` (kept key and device key) | covered |

## 035 ADIF log download

Worker tests are in `apps/worker/test/downloads/contacts.test.ts` (and `prune.test.ts`). The page
tests are `apps/web/src/download/run.test.ts`, `apps/web/src/download/contact-download.test.tsx`
and `apps/web/src/organiser/organiser.test.tsx`. The kit's writer is tested in radio-kit
`src/adif/write.test.ts`. The end-to-end check is `tests/e2e/contact-download.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 the whole log, one file | `contacts.test.ts` (pages); `contact-download.spec.ts` | covered |
| FR-002 every stored contact once, oldest first, only the member's | `contacts.test.ts` (2,500 in three pages; another member's id refused); `contact-download.spec.ts` | covered |
| FR-003 every stored detail, empty ones left out | `contacts.test.ts` (every column); radio-kit `write.test.ts`; `run.test.ts` | covered |
| FR-004 custom values named by contest | `run.test.ts` (`APP_WORKEDALL_<CONTEST>_<FIELD>`); `contact-download.spec.ts` | covered |
| FR-005 valid ADIF 3.1, byte lengths | radio-kit `write.test.ts` (round trip over the fixtures, multibyte); `run.test.ts` | covered |
| FR-006 a re-upload changes nothing | `contact-download.spec.ts` (no new contacts; the next download is identical) | covered |
| FR-007 says what the file is and what it leaves out | `contact-download.test.tsx`; `contact-download.spec.ts` | covered |
| FR-008 up to 100,000 contacts within the Free plan | `bench/contact-download.bench-test.ts` | covered |
| FR-009 no repeats or gaps: ties, contacts added mid-way | `contacts.test.ts` (ties across a page boundary; frozen at the start) | covered |
| FR-010 progress by date | `contact-download.test.tsx`; `run.test.ts` | covered |
| FR-011 nothing saved unless finished | `run.test.ts` (each failure, stop); `contact-download.spec.ts` (switched off mid-way) | covered |
| FR-012 the writer loaded only on click | `npm run build` (main bundle 149.6 KB; writer in its own chunk) | covered |
| FR-013 organisers switch it off and on, audited | `contacts.test.ts`; `organiser.test.tsx`; `contact-download.spec.ts` | covered |
| FR-014 while off: refused, said, running ones stop | `contacts.test.ts`; `contact-download.test.tsx`; `contact-download.spec.ts` | covered |
| FR-015 on by default | `contacts.test.ts` (unset and unreadable) | covered |
| FR-016 3 starts an hour per member | `contacts.test.ts` | covered |
| FR-017 the daily share of reads | `contacts.test.ts` (start and page refused, resumes next day) | covered |
| FR-018 own contacts only, signed in | `contacts.test.ts` | covered |
| FR-019 starts audited | `contacts.test.ts` | covered |
| FR-020 file named by callsign and date | `run.test.ts`; `contact-download.spec.ts` | covered |
| SC-001 5,000 in 10 s, 100,000 in 2 min | `bench/contact-download.bench-test.ts` (100,000 in 1.1 s locally, server side); radio-kit `bench/adif-write.bench-test.ts` (writing 0.25 s) | covered locally; network time not measured |
| SC-002 exactly the stored contacts | `contacts.test.ts`; `contact-download.spec.ts` | covered |
| SC-003 a re-upload changes nothing | `contact-download.spec.ts` | covered |
| SC-004 every request within the CPU limit | `bench/contact-download.bench-test.ts` (1 ms median, 2 ms max a page) | covered |
| SC-005 nothing added to the first page's code | `npm run build` | covered (149.5 → 149.6 KB: the lazy section's loader) |
| SC-006 switching off takes effect within a minute | `contacts.test.ts` (the next page is refused) | covered |
| SC-007 downloads use at most ~1 M reads a day | `contacts.test.ts`; `bench/contact-download.bench-test.ts` (ledger counts rows returned; D1 reads 1,001 a page) | covered |

## 036 rules engine out of the main bundle

The engine entry test is `packages/rules-engine/test/unit/letters-entry.test.ts`. The build guard's
tests are `apps/web/tooling/main-chunk-guard.test.ts`, and the guard itself runs in every
`vite build`. The lazy-load tests are `apps/web/src/lib/reload-once.test.ts` and
`apps/web/src/frame/lazy-boundary.test.tsx`. The end-to-end check is
`tests/e2e/first-page-weight.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 no compile, validate, score or explain code in the main chunk | the build guard (`main-chunk-guard.ts`, every build); `main-chunk-guard.test.ts`; `first-page-weight.spec.ts` (size) | covered |
| FR-002 no rules-text code in the main chunk | the build guard (`rules-text/*` isn't allowed); quickstart step 2 (named in the failure) | covered |
| FR-003 first pages look and behave as before | `first-page-weight.spec.ts`; `callsign-tiles.spec.ts`; `public.spec.ts`; `results.spec.ts` | covered |
| FR-004 engine pages give the same results | `npm test` (golden schemes, parity); `playground`, `upload`, `secret-bonuses`, `wrapped`, `organiser`, `amend`, `bingo` e2e specs, unchanged (T016) | covered |
| FR-005 one source for letter values | `letters-entry.test.ts` (same functions through both entries); `callsign-tiles.spec.ts` | covered |
| FR-006 loading and errors, with a retry | `reload-once.test.ts`; `lazy-boundary.test.tsx`; `first-page-weight.spec.ts` (a 404 chunk, axe at 320 and 1280) | covered |
| FR-007 the build fails and names what got in | `main-chunk-guard.test.ts`; T020 (a deliberate root import fails the build) | covered |
| FR-008 Worker, database and server scoring unchanged | no Worker or migration changes; the Worker suite in `npm test` | covered |
| FR-009 radio-kit unchanged | no kit change | covered |
| FR-010 sizes recorded | `research.md` "Measured outcome"; ADR-0039 | covered |
| SC-001 main chunk ≤ 110 KB | `first-page-weight.spec.ts`; `npm run build` ("Main chunk: …") | covered |
| SC-002 ≥ 35 KB less on a leaderboard | 149.6 → 109.7 KB on `main` after 035 (ADR-0039) | covered |
| SC-003 all suites pass unchanged | T016, T025 | covered |
| SC-004 a deliberate engine import is caught | the build guard; T020 | covered |
| SC-005 engine pages at most one more round trip | the engine loads in one lazy chunk (`src-*`) beside the page's own | covered |

## 037 home notice card

The setting's checks and `/config` are tested in `apps/worker/test/branding/notice.test.ts`. The
commands are tested in `scripts/entrants/settings-notice.test.ts` and the card in
`apps/web/src/pages/home-notice.test.tsx`. The end-to-end check is the "037: the home notice
card" test in `tests/e2e/public.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 one notice: title, text, address, optional wording and last day | `notice.test.ts` (parseNotice); `settings-notice.test.ts` (set replaces the whole notice) | covered |
| FR-002 limits and checks | `notice.test.ts` (each limit, addresses, dates); `settings-notice.test.ts` (refusals name the field, nothing stored) | covered |
| FR-003 set, show and clear by command, with a reason, audited | `settings-notice.test.ts` | covered |
| FR-004 a change shows without a deploy | `notice.test.ts` (`/config` reads it on each request, `no-store`); `settings-notice.test.ts` (set then `/config`) | covered |
| FR-005 first card while showing; none after the last day | `home-notice.test.tsx`; `notice.test.ts` (noticeShowing, `/config` lapsed); `public.spec.ts` 037 | covered |
| FR-006 card content; no Enter, top five, leaderboard or count | `home-notice.test.tsx`; `public.spec.ts` 037 | covered |
| FR-007 `rel="noopener noreferrer"`, described as on another site | `home-notice.test.tsx` | covered |
| FR-008 empty-list wording | `home-notice.test.tsx`; `home.test.tsx` (unchanged wording without a notice) | covered |
| FR-009 nowhere else | only `Home.tsx` reads `config.notice`; no contest, results or archive code changed | covered |
| FR-010 accessible in both themes and at phone width | `public.spec.ts` 037 (axe, target size and overflow at 320 px, light and dark) | covered |
| SC-001 one click to the other site | `home-notice.test.tsx`; `public.spec.ts` 037 (the link's address) | covered |
| SC-002 one command to put up or take down | `settings-notice.test.ts` | covered |
| SC-003 home unchanged without a notice | `home.test.tsx` and `home-contest.test.tsx`, unchanged | covered |
| SC-004 no new axe violations | `public.spec.ts` 037 | covered |
| SC-005 no extra request or query | the notice rides `/config`'s existing settings read (research R2) | covered |

## 038 organisers manage accounts

The routes and services are tested in `apps/worker/test/organisers/accounts.test.ts`, the
in-batch guard in `apps/worker/test/organisers/guard-batch.test.ts` and the migration in
`apps/worker/test/migration-0024.test.ts`. The command line is tested in
`scripts/entrants/entrants.test.ts` (038 block) and `scripts/entrants/recovery.test.ts`. The pages
are tested in `apps/web/src/organiser/accounts.test.tsx`, `account.test.tsx` and
`organiser.test.tsx`, and end to end in `tests/e2e/accounts.spec.ts`. ADR-0042 records the design.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 Accounts page for organisers only: every status, dates, organiser | `accounts.test.ts` US1 (pages every account; not there for anyone but an organiser); `accounts.test.tsx`; `accounts.spec.ts` | covered |
| FR-002 search by callsign or alias, filter, counts by status | `accounts.test.ts` US1 (searches, counts within the search); `accounts.test.tsx` (search, filter); `accounts.spec.ts` | covered |
| FR-003 a page at a time across every account | `accounts.test.ts` US1 (pages); `accounts.test.tsx` (Previous and Next) | covered |
| FR-004 member page: sign-in, aliases, entries with declarations, uploads, history | `accounts.test.ts` US2; `account.test.tsx` US2; `accounts.spec.ts` | covered |
| FR-005 no keys, tokens, verifiers, QRZ keys or logs | `accounts.test.ts` US2 (carries no key, verifier, token hash or QRZ key) | covered |
| FR-006 suspend and restore, same effect as the CLI | `accounts.test.ts` US3 (signed out everywhere; old key works again; no recovery; upload stops, R9); `account.test.tsx` US3; `accounts.spec.ts` | covered |
| FR-007 delete with the same effect as `entrants delete` | `accounts.test.ts` US4 (SC-003 parity) | covered |
| FR-008 what goes, contests rescored, final results and callsign kept | `accounts.test.ts` US2 (what deleting would do; withdrawn entries); `account.test.tsx` US4 | covered |
| FR-009 typed callsign and reasons | `accounts.test.ts` US4; `account.test.tsx` US4; `accounts.spec.ts` (wrong callsign refused) | covered |
| FR-010 audited and noticed, site and CLI | `accounts.test.ts` US3, US4 (audit, notice, email); `entrants.test.ts` 038 (CLI notices "from the command line"); `recovery.test.ts` (restore notice) | covered |
| FR-011 not your own account; points to self-delete | `accounts.test.ts` US5; `account.test.tsx` US5; `accounts.spec.ts` | covered |
| FR-012 not another organiser's account | `accounts.test.ts` US5 (refused until the role is removed; became an organiser after it was read); `accounts.spec.ts` (API 409 `target_organiser`) | covered |
| FR-013 never without an organiser | `accounts.test.ts` US5 (SC-005) | covered |
| FR-014 deleted account offers the recovery code only | `account.test.tsx` (deleted text and link); `accounts.spec.ts` | covered |
| FR-015 checks state on arrival; refuses what changed | `guard-batch.test.ts`; `accounts.test.ts` (two deletes at once; two suspends at once; refuses what no longer applies) | covered |
| FR-016 link on the organiser page; accessibility and layout | `organiser.test.tsx` (Accounts card); `accounts.spec.ts` (axe, target size, 320 px, light and dark) | covered |
| FR-017 CLI unchanged apart from the notice | `entrants.test.ts` (existing tests unchanged, 038 block) | covered |
| SC-001 find and open an account without the CLI | `accounts.spec.ts` (search, open) | covered |
| SC-002 delete in under 2 minutes | `accounts.spec.ts` (the whole flow is one dialog) | covered |
| SC-003 site and CLI deletes leave identical data | `accounts.test.ts` (leaves the same data as deleteAccount does) | covered |
| SC-004 next request signed out | `accounts.test.ts` US3; `accounts.spec.ts` (`/me` answers 401 after suspend) | covered |
| SC-005 no organiser suspended or deleted from the page | `accounts.test.ts` US5 | covered |
| SC-006 audit row and notice for every action | `accounts.test.ts`; `entrants.test.ts` 038; `recovery.test.ts` | covered |
| SC-007 first page under 2 s with 5,000 accounts | measured in T041, recorded in `specs/038-organiser-members/plan.md` | covered |

## 039 the scoring runner

ADR-0041 records the design. The runner is tested in `apps/worker/test/scoring-runner.test.ts` (its
round) and `apps/worker/test/scoring-runner-equivalence.test.ts`. The cron's side is tested in
`apps/worker/test/cron-005.test.ts`, the wake-ups in `apps/worker/test/scoring-wake.test.ts` and
`scripts/ops/scoring-wake.node.test.ts`, the lease in `apps/worker/test/scoring-lease.test.ts`, and
the ledger in `apps/worker/test/scoring/usage.test.ts`. The command line is tested in
`scripts/scoring/commands.test.ts` and `doctor` in `scripts/ops/doctor.node.test.ts`. Capacity is
measured by `apps/worker/bench/runner-capacity.bench-test.ts`, and the journey end to end by
`tests/e2e/scoring-runner.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 every action that queues re-scoring wakes the runner | `scoring-wake.test.ts` (a disallowance through the organiser's route wakes it); `scoring-wake.node.test.ts` (every write route that reaches a queuer is covered; nothing else reaches one) | covered |
| FR-002 waking does not delay or fail the response | `scoring-wake.test.ts` (a kick that throws still gives the route its own response) | covered |
| FR-003 rounds about 1 s apart until the queue is empty | `scoring-runner.test.ts` (drains at its alarm; comes back for the rest); `runner-capacity.bench-test.ts` | covered |
| FR-004 at most 40 queries a round | `scoring-runner.test.ts` (never more than 40; at most 3 with an empty queue); `runner-capacity.bench-test.ts` | covered |
| FR-005 at most 20,000 rounds a UTC day | `scoring-runner.test.ts` (no work once the day's rounds are used); `cron-005.test.ts` (`daily-limit`, then the next day) | covered |
| FR-006 at most 2,500,000 rows read a day, then a pause until 00:00 UTC | `scoring/usage.test.ts` (the guard); `scoring-runner.test.ts` (pauses at the read guard; T017 rows read match D1's meta); `cron-005.test.ts` (T018; a paused runner is left alone) | covered |
| FR-007 the same results as the cron and a rebuild | `scoring-runner-equivalence.test.ts` (the scripted season; a country file mid-queue) | covered |
| FR-008 one stepper per job | `scoring-lease.test.ts`; `replace.test.ts` (T014: the page leaves a held job alone) | covered |
| FR-009 the runner holds only its scheduling state | `scoring-runner.test.ts` (state is `lastStepAt`, `kickedAt`, `offset`, `day`, `invocations`); data-model.md | covered |
| FR-010 the cron wakes the runner and leaves scoring to it | `cron-005.test.ts` (kicks while scoring is due, runs nothing itself) | covered |
| FR-011 without the runner the cron scores alone | `cron-005.test.ts` (no binding; switched off; the existing tests run with no binding) | covered |
| FR-012 the cron runs its next due job instead | `qrz/job.test.ts` (T037) | covered |
| FR-013 setup and deploy add the runner with no new step | `scripts/ops/product.node.test.ts` (every environment declares the runner, release A) | covered; Cloudflare check pending (T036) |
| FR-014 a rollback leaves the site scoring | `cron-005.test.ts` (no binding); `docs/OPERATIONS.md` Scoring runner | covered in tests; Cloudflare check pending (T036) |
| FR-015 `doctor` reports the runner | `doctor.node.test.ts` (Scoring runner line, every state) | covered |
| FR-016 the estimate uses the runner's pace | `commands.test.ts` (`requests` pace) | covered |
| FR-017 log lines carry counts only | `scoring-runner.test.ts` (exactly the contract fields, no callsign); `cron-005.test.ts`, `scoring-wake.test.ts` (failure lines carry the event only) | covered |
| FR-018 the guides and 005's SC-005 are updated | `docs/FREE_TIER_BUDGET.md`, `docs/INSTALL.md`, `docs/OPERATIONS.md`, `specs/005-log-upload/spec.md` | covered |
| SC-001 an organiser's change shows within a minute | `scoring-runner.spec.ts`; `scoring-wake.test.ts` | covered |
| SC-002 20,000 re-checks in 1 minute, 200,000 in 15 | `runner-capacity.bench-test.ts` (≈ 2.6 s and ≈ 25.7 s simulated) | covered |
| SC-003 at least 1,000,000 re-checks in 24 hours | `runner-capacity.bench-test.ts` (≈ 1,239,000 a day by the read guard) | covered |
| SC-004 never worse than today | `cron-005.test.ts` (kick throws, stuck, out of rounds, switched off, no binding) | covered |
| SC-005 identical results | `scoring-runner-equivalence.test.ts`; `reproducible-005.test.ts` | covered |
| SC-006 other jobs are not held up | `qrz/job.test.ts` (T037) | covered |
| SC-007 no new step for a fresh fork or an update | `product.node.test.ts` | covered; Cloudflare check pending (T036) |
| SC-008 at most 20% of the day's requests | `RUNNER_DAILY_INVOCATIONS` (20,000 of 100,000); `scoring-runner.test.ts` (the cap) | covered |

## 040 switching the primary callsign to an alias

ADR-0043 records the decision. The switch is tested in `apps/worker/test/primary-switch.test.ts`
(the service, `POST /me/primary`, the organiser route and the notice), the site in
`apps/web/src/pages/account.test.tsx` and `apps/web/src/organiser/account.test.tsx`, and the
command line in `scripts/entrants/aliases.test.ts`. Sign-in is tested in
`apps/worker/test/alias-sign-in.test.ts` (kit v0.12.0's own tests cover `signInWithAliases`), list
matching in `apps/worker/test/alias-lists.test.ts` and the deploy re-score in
`apps/worker/test/alias-lists-040.test.ts`. The journey end to end is `tests/e2e/primary-callsign.spec.ts`.

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 the entrant switches from the account page, after confirming | `account.test.tsx` (040: making another callsign the main one); `primary-callsign.spec.ts` | covered |
| FR-002 an organiser switches, site and CLI, with a reason | `primary-switch.test.ts` (organiser route, reason required); `organiser/account.test.tsx`; `aliases.test.ts` (`aliases primary`) | covered |
| FR-003 alias and old primary swap together | `primary-switch.test.ts` (in one go; a revoked row holding the old primary) | covered |
| FR-004 only approved aliases | `primary-switch.test.ts` (refuses anything else, changes nothing) | covered |
| FR-005 audited with who, when, old, new and reason | `primary-switch.test.ts` (audit row; alias request row from the switch) | covered |
| FR-006 the new primary shows everywhere live within a minute | `primary-switch.test.ts` (scores version bumped); `alias-links.test.ts` (Year on the Air ETag); `primary-callsign.spec.ts` (board within 60 s) | covered |
| FR-007 published results keep their callsign | `public/results-switch.test.ts` (rows and adjustments) | covered |
| FR-008 open contests re-scored; contacts under either callsign count | `primary-switch.test.ts` (entrant re-score queued); `fingerprint-switch.test.ts` | covered |
| FR-009 lists count any approved callsign; group order; revoke and approve re-score | `alias-lists.test.ts`; `rescore-scan.test.ts` (alias approval queues a job) | covered |
| FR-009a the deploy re-score, with a public changelog count | `alias-lists-040.test.ts` | covered |
| FR-010 sessions survive; the remembered sign-in follows | `primary-switch.test.ts` (session stays valid); `alias-sign-in.test.ts`; `app-state.test.tsx` (remembered key relabelled) | covered |
| FR-011 any approved callsign signs in; others get the wrong-key message; recovery | `alias-sign-in.test.ts` | covered |
| FR-012 QRZ links keep working, no key re-entered | `fingerprint.test.ts`; `qrz/device-keys.test.ts` (keys kept under the registered callsign) | covered |
| FR-013 entrant page and avatar links under any callsign | `alias-links.test.ts`; `entrant.test.tsx` (follows the redirect); `primary-callsign.spec.ts` | covered |
| FR-014 history and export include earlier callsigns | `held-history.test.ts` | covered |
| FR-015 the entrant is told after an organiser's switch | `primary-switch.test.ts` (the account notice); `account.test.tsx`; `primary-callsign.spec.ts` | covered |
| FR-016 once a day for the entrant, no limit for organisers | `primary-switch.test.ts` (FR-016); `account.test.tsx` (SWITCH_TOO_SOON) | covered |
| FR-017 fails whole when something changed at the same moment | `primary-switch.test.ts` (FR-017) | covered |
| FR-018 re-uploads don't count twice | `fingerprint-switch.test.ts`; `fingerprint.test.ts` (the browser's preview) | covered |
| FR-019 nothing logged includes keys, tokens or cookies | `primary-switch.test.ts` (logs no key, token or cookie) | covered |
| FR-020 accessible and responsive | `primary-callsign.spec.ts` (axe on the account and organiser account pages, desktop and phone) | covered |
| SC-001 switch in at most 3 steps | `primary-callsign.spec.ts` (button, confirm, done) | covered |
| SC-002 shows within a minute | `primary-callsign.spec.ts` | covered |
| SC-003 counted contacts still count | `fingerprint-switch.test.ts`; `alias-lists.test.ts` (rebuild equals stored results after a switch) | covered |
| SC-004 no published result changes | `public/results-switch.test.ts` | covered |
| SC-005 stays signed in; remembered devices sign in | `primary-switch.test.ts`; `app-state.test.tsx` | covered |
| SC-006 old links reach the entrant | `alias-links.test.ts`; `primary-callsign.spec.ts` | covered |
| SC-007 every switch audited | `primary-switch.test.ts`; `aliases.test.ts` | covered |
| SC-008 no eligibility or group change from a switch | `alias-lists.test.ts` (a switch keeps the entrant eligible and in the same group) | covered |
| SC-009 any approved callsign signs in first time; never a revoked one | `alias-sign-in.test.ts` | covered |

## 041 Visit counting and a privacy page

| Requirement | Evidence | Status |
|---|---|---|
| FR-001 token set and cleared, checked, audited | `scripts/entrants/settings-branding.test.ts` (analytics) | covered |
| FR-002 script only with a token, once | `apps/web/src/pages/privacy.test.tsx`; `tests/e2e/a11y.spec.ts` (page CSP; no foreign requests without a token) | covered |
| FR-003, FR-004 the page's content follows the setting | `apps/web/src/pages/privacy.test.tsx` (the visits section) | covered in part: the other sections were checked against the code by hand |
| FR-005 footer link, accessibility | `apps/web/src/frame/frame-021.test.tsx`; `tests/e2e/a11y.spec.ts` (`/privacy`) | covered |
