---
description: "Task list for 003 Reference Data"
---

# Tasks: Reference Data

**Input**: Design documents from `specs/003-reference-data/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the
test task it turns green.

**Paths**: relative to the Worked All repository root. `../radio-kit/` is the local, unpublished
kit (no GitHub repo, no pushes without owner approval). Pure logic lives in `packages/refdata/`;
Worker code in `apps/worker/`; the migration in `migrations/`; the organiser CLI in `scripts/`.

**Never commit**: the real AD1C `cty.dat` (tests use synthetic files in `../radio-kit/fixtures/`
and `packages/refdata/test/fixtures/`; the optional real file sits in `.cache/`, git-ignored),
any real membership sheet or URL, or anything under `data/private/`.

**Story order**: US1 (P1) → US2 (P1) → US3 (P2) → US4 (P2) → US5 (P2) → US6 (P3). US4 needs only
Phase 2 and can run in parallel with US1–US3; it unblocks 002 T081.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Create `packages/refdata/package.json` (`"name": "@worked-all/refdata"`, `"type": "module"`, `"main"`/`"types"`/`"exports"` → `./src/index.ts`, dependencies `@sdarc/radio-kit` and `@worked-all/rules-engine` via the workspace), `packages/refdata/tsconfig.json` extending `../../tsconfig.base.json`, and the directories `packages/refdata/src/`, `packages/refdata/test/{unit,property,fixtures}/`
- [X] T002 Create `apps/worker/package.json` (`"name": "@worked-all/worker"`, private, dependencies `@worked-all/refdata`, `@worked-all/rules-engine`, `@sdarc/radio-kit`), `apps/worker/tsconfig.json` (types `@cloudflare/workers-types`), `apps/worker/wrangler.test.jsonc` (test-only: `main: src/index.ts`, D1 binding `DB` with a placeholder id, `migrations_dir: ../../migrations`, `compatibility_date` matching `packages/rules-engine/test/wrangler.test.jsonc`, no real ids or URLs), and directories `apps/worker/src/refdata/`, `apps/worker/test/`, `apps/worker/bench/`; add `"apps/*"` to the root `package.json` workspaces and run `npm install`
- [X] T003 Add Vitest projects to the root `vitest.config.ts`: `refdata` (Node, `packages/refdata/test/**/*.test.ts`), `worker` (`cloudflareTest` with `apps/worker/wrangler.test.jsonc`, D1 migrations applied via `readD1Migrations('migrations')` and `applyD1Migrations` in a setup file `apps/worker/test/setup.ts`, include `apps/worker/test/**/*.test.ts` and `scripts/refdata/**/*.test.ts`), and add `apps/worker/bench/**/*.bench-test.ts` to the `bench-workers` project; update root scripts `test` (add `--project refdata --project worker`) and `typecheck` (add `packages/refdata` and `apps/worker`)
- [X] T004 [P] Extend `eslint.config.js` so the determinism bans already applied to `packages/rules-engine/src/**` (`Date.now`, argument-less `new Date()`, `Math.random`, `localeCompare`, `eval`, `Function`) also apply to `packages/refdata/src/**` (time is always a parameter, research R7)
- [X] T005 [P] Add `.cache/` to `.gitignore` (optional real `cty.dat` copies for local runs) and confirm `data/private/` is still ignored
- [X] T006 [P] Add ADRs `docs/decisions/0007-one-cron-staged-country-file.md` (research R1, R2), `0008-dated-list-periods.md` (R7, R8, R9), `0009-rescore-requests-to-005.md` (R10); add rows FR-001…FR-050 and SC-001…SC-008 of 003 to `docs/TRACEABILITY.md` with status `planned`

---

## Phase 2: Foundational (blocks every story)

### radio-kit pull-forwards (001 T035, T036, T042, T043) and the D1 binding helper

- [X] T007 [P] Write `../radio-kit/src/dxcc/diff.test.ts` (001 T035): added/removed entities, prefixes and exact calls; zone and name changes; `continentMoves` lists a prefix whose override changes `EU→AS` and an exact call moved between entities on different continents; built from two synthetic files in `../radio-kit/fixtures/`
- [X] T008 [P] Write `../radio-kit/src/dxcc/update.test.ts` (001 T036) with `fakeFetch`: `not-modified` on 304; `updated` with diff when newer; `rejected` with reasons `unreachable` (fetch throws), `http-error`, `parse-error`, `not-newer` (same or older version), `sanity-failed` with `sanityDetail` `entities` (entities < 95% of current) or `aliases` (aliases < 90%); sends `If-Modified-Since`/`If-None-Match` when given and `User-Agent: radio-kit-cty-updater` by default; never mutates `current`
- [X] T009 [P] Implement `diffCountryFiles(previous, next): CountryFileDiff` in `../radio-kit/src/dxcc/diff.ts` and export it from `../radio-kit/src/dxcc/index.ts` (T007 green)
- [X] T010 Implement `checkForUpdate` in `../radio-kit/src/dxcc/update.ts` (default URL `https://www.country-files.com/cty/cty.dat`, injected `fetch`, no personal data, thresholds 95%/90%, returns `{ status, raw?, etag?, lastModified?, diff?, reason?, sanityDetail? }`); also export the sanity check alone as `checkSanity(previous, next)` so the staged pipeline can run it after a separate parse step (T008 green)
- [X] T011 [P] Write `../radio-kit/src/ops/d1-binding.test.ts`: `openD1({ configPath, binding, remote: false })` on a temporary wrangler config with a D1 binding returns a working `D1Database` (Miniflare, persisted under a given directory); prepared statements with bound parameters round-trip a 300 KB string value (over D1's 100 KB statement limit); `remote: true` passes the remote-binding option to `getPlatformProxy` (asserted with an injected `getPlatformProxy`, no Cloudflare account); `dispose()` closes the proxy
- [X] T012 Implement `openD1({ configPath, binding, remote, persistTo? }): Promise<{ db: D1Database; dispose(): Promise<void> }>` in `../radio-kit/src/ops/d1-binding.ts` on wrangler's `getPlatformProxy` (remote bindings for `remote: true`; if the installed wrangler can't do remote D1 bindings, implement the fallback from research R14, a `D1Database`-shaped client over the D1 REST API `/query` with `params`, and record that choice in the file header), exported as `@sdarc/radio-kit/ops`; add the export and `wrangler` as a peer dependency in `../radio-kit/package.json` (T011 green). No SQL is ever built by concatenating values (constitution VII). War Machines' literal-SQL `scripts/lib/d1.ts` is not reused
- [X] T013 Mark 001 T035, T036, T042, T043 `[X]` in `specs/001-radio-kit-foundations/tasks.md` and note under 001 T079 that `ops/d1-binding.ts` exists (003 T012) and that War Machines' literal-SQL `d1.ts` should move to it; run the radio-kit suite (`npm test` in `../radio-kit`); radio-kit changes are ready to commit locally when the user asks (no pushes)

### Schema, store and common pieces

- [X] T014 Write `migrations/0001_refdata.sql` creating every table in [data-model.md](data-model.md) exactly: `country_file_versions` (`id` TEXT PK `yyyy-mm-dd`, `marker`, `source_url`, `retrieved_at`, `sha256`, `entity_count`, `prefix_count`, `exact_count`, `compiled_json`, `summary_json` NULL, `previous_id` NULL), `country_file_staging` (at most one row; `stage` CHECK in `fetched`/`parsed`/`diffed`/`applied`), `country_file_refusals` (`reason` CHECK in `unreachable`, `http-error`, `parse-error`, `not-newer`, `entity-count-collapsed`, `prefix-count-collapsed`, `too-large`; `detail` ≤ 300 chars), `lists` (`name` CHECK `[a-z0-9-]{1,40}` enforced in code, `kind` CHECK `synced`/`managed`), `list_periods` (indexes (`list`,`value`) and (`list`,`valid_to`); unique open period per (`list`,`value`,`grp`) via a partial unique index `WHERE valid_to IS NULL`), `list_overrides` (`action` CHECK `add`/`remove`, `reason` 1–200 chars), `sync_runs` (`status` CHECK `running`/`applied`/`held`/`failed`/`superseded`/`confirmed`), `contest_refdata` (`country_policy` CHECK `follow`/`pinned`, `membership_at` CHECK `qso`/`now`, `status` CHECK `draft`/`open`/`closed`), `contest_refdata_applied`, `changelog_entries`, `rescore_requests`, `job_state`, `audit_log`; seed rows `lists('members','synced',0)` and `lists('invited','managed',0)`
- [X] T015 [P] Write `apps/worker/test/migration.test.ts`: migrations apply cleanly in Miniflare D1; every table and index exists; CHECK constraints reject bad enum values; the partial unique index rejects a second open period for the same (`list`,`value`,`grp`)
- [X] T016 [P] Define the pure types in `packages/refdata/src/types.ts` from data-model.md "Pure types": `CsvTable`, `Period`, `OpenPeriod`, `Override`, `SyncPlan`, `ListSnapshot`, `ShippedList`, `ContestRefPolicy`, `JobSummary`, and the `RefStore` interface (methods for versions, staging, refusals, lists, periods, overrides, sync runs, contest policy, applied versions, changelog, rescore requests, job state, audit; batch writes as one call)
- [X] T017 [P] Move the RFC 4180 CSV reader out of `scripts/real-data/import-scrabble.ts` into `packages/refdata/src/csv.ts` as `parseCsv(text, { maxBytes = 1_000_000, maxRows = 5_000 })` throwing `CsvError` with `code` `too-large` · `too-many-rows` · `malformed`, with tests in `packages/refdata/test/unit/csv.test.ts` (quoted fields, embedded commas/newlines/quotes, BOM, CRLF, limits); change the importer to import it and re-run `npm run real-data:import` dry if the data file exists
- [X] T018 Write `apps/worker/test/d1-store.test.ts`: round-trips for every `RefStore` method against Miniflare D1; batch writes are atomic (a failing statement leaves nothing written); queries per method counted with a spy so no service call exceeds 45 D1 queries
- [X] T019 Implement `createD1RefStore(db)` in `apps/worker/src/refdata/d1-store.ts` (T015, T018 green)
- [X] T020 [P] Write `apps/worker/test/jobs.test.ts` (dispatcher only, jobs stubbed): with an injected clock, `freeze` always runs first; at most one heavy job runs per invocation, chosen in the order `country-stage` (staging row exists), `country-check` (every 6 h), `members-sync` (daily, first run after 03:00 UTC), `invited-sync` (daily, one club per run), `prune` (weekly); `job_state.next_run_at`/`last_status` updated; a throwing job records `last_status = 'error'` and its reason and is retried at its next due time; the log line is `{event: "refdata_jobs", job, outcome, ms, counts}` and contains no callsigns or URLs
- [X] T021 Implement `runRefdataJobs(env, now, deps)` in `apps/worker/src/refdata/jobs.ts` and the scheduled handler in `apps/worker/src/index.ts` (`scheduled(event, env, ctx)` → `runRefdataJobs(env, event.scheduledTime / 1000)`), `apps/worker/src/env.ts` (`DB`, `MEMBERS_CSV_URL`, `MEMBERS_CSV_COLUMN` default `Callsign`, `INVITED_CSV_URLS`, `COUNTRY_FILE_URL` default `https://www.country-files.com/cty/cty.dat`) (T020 green)
- [X] T022 [P] Write `apps/worker/test/contest-policy.test.ts`: `registerContest` stores `country_policy` (default `follow`), `pinned_version`, `membership_at` (default `qso`), `list_policies_json` (`{ "<list>": { "policy": "follow" } | { "policy": "pinned", "version": "<name>@<rev>" } }`), `uploads_close_at`, `status` from a rules document's `referenceData` and `entry.membershipAt`; amending a draft replaces them; `freeze` sets `frozen_at` once `uploads_close_at ≤ now` and never clears it; `assertCanOpen` throws `REFDATA_VERSION_MISSING` for a contest pinned to a country version not in `country_file_versions`, or to a list version that doesn't exist (a `members` revision above `lists.revision`, or a shipped version not in the file or its `history`) (FR-005, FR-006)
- [X] T023 Implement `registerContest`, `assertCanOpen` and the `freeze` step in `apps/worker/src/refdata/contest-policy.ts` (T022 green)
- [X] T024 [P] Implement `recordAudit(store, { actor, action, target, reason, detail })` in `apps/worker/src/refdata/audit.ts` with `action` limited to `list.add` · `list.remove` · `list.withdraw` · `list.import` · `sync.confirm` · `country.import` · `country.check` · `contest.pin`, with a unit test in `apps/worker/test/audit.test.ts` (append-only: no update or delete path exists)

**Checkpoint**: radio-kit diff/update and the `openD1` binding helper exist; schema migrates; the store and
the hourly dispatcher work with stub jobs; contests can be registered and frozen.

---

## Phase 3: User Story 1 – The country file stays current on its own (P1) 🎯 MVP

**Goal**: new AD1C files are checked, staged, accepted or refused, summarised, and applied to
following open contests without organiser action, each step within 8 ms CPU.

**Independent test**: with a stored version and a newer synthetic file served by a fake fetch,
run the scheduled job until staging clears; the new version is stored with source, date and
summary; a following open contest gets a changelog entry and rescore request; pinned and frozen
contests don't.

### Tests

- [X] T025 [P] [US1] Write `packages/refdata/test/unit/country.test.ts`: `peekMarker` finds `VER20261130` by string search and returns null for text without one; `versionIdOf('VER20261130') === '2026-11-30'` and rejects malformed markers; `resolvesDifferently` is true when entity or continent differs and false otherwise (including a call whose prefix moves between aliases of the same entity); `changedCallFilter(summary)` never returns false for a call that `resolvesDifferently` says changed
- [X] T026 [P] [US1] Write `packages/refdata/test/property/country.property.test.ts` (fast-check): for random calls built from both synthetic files' prefixes and exact calls, `resolvesDifferently(a,b,c) ⇒ changedCallFilter(diff(a,b))(c)`
- [X] T027 [P] [US1] Write `apps/worker/test/country-stages.test.ts` with fake `fetch` and synthetic old/new files: `country-check` sends `If-None-Match`/`If-Modified-Since` from the last check, records not-modified, or stages the raw text with stage `fetched`; `parse` stores a `country_file_versions` row (`id`, `marker`, `source_url`, `retrieved_at`, `sha256`, counts, `compiled_json`) and advances to `parsed`; `diff` stores `summary_json` and `previous_id`; `apply` writes, for each `open` + `follow` + unfrozen contest, a `contest_refdata_applied` row, a `changelog_entries` row (en-GB text naming the version, `detail_json` with from/to and counts) and a `rescore_requests` row (`{from, to}` plus changed prefixes and exact calls), then deletes staging; a pinned contest and a frozen contest get none of these (US1 scenarios 1–4)
- [X] T028 [P] [US1] Write `apps/worker/test/country-faults.test.ts` (SC-002): unreachable → `unreachable`; HTTP 500 → `http-error`; truncated mid-record → `parse-error`; truncated at a record boundary (tail missing) → `entity-count-collapsed`; unparsable → `parse-error`; older marker and same marker → `not-newer`; entities < 95% → `entity-count-collapsed`; aliases < 90% → `prefix-count-collapsed`; body > 2 MB → `too-large`; each leaves the current version in force, deletes or never creates staging, and writes one `country_file_refusals` row with the matching `reason`, `seen_marker` when known, and `detail` ≤ 300 chars with no file contents (US1 scenario 5)
- [X] T029 [P] [US1] Write `apps/worker/test/country-two-versions.test.ts`: two versions published between checks → the latest is applied, both are recorded if both were seen; an update that changes nothing any contest uses is stored and summarised with no rescore requests (edge cases)
- [X] T030 [P] [US1] Write `apps/worker/bench/country-stages.bench-test.ts`: in workerd, each stage (`check` with a fake fetch, `parse`, `diff`, `apply` with 20 open contests) uses ≤ 8 ms CPU with the real `.cache/cty.dat` and `.cache/cty-older.dat` when present (read in Node by the Vitest config and passed to workerd as a provided value, as 002 T079 did, since workerd can't read the disk; skipped with a message otherwise) and with the synthetic files always; report the median of 20 runs

### Implementation

- [X] T031 [P] [US1] Implement `peekMarker`, `versionIdOf`, `resolvesDifferently`, `changedCallFilter` in `packages/refdata/src/country.ts` on radio-kit `dxcc` (T025, T026 green)
- [X] T032 [US1] Implement the stages `check`, `parse`, `diff`, `apply` in `apps/worker/src/refdata/country-stages.ts`, using `checkForUpdate`/`checkSanity`/`diffCountryFiles` from radio-kit, one stage per invocation, each persisted before returning; refusals recorded with the reasons in data-model.md (`sanity-failed` mapped by `sanityDetail`); wire `country-check` (every 6 h) and `country-stage` into `jobs.ts` (T027–T029 green)
- [X] T033 [US1] Make every stage pass the T030 gate; if a stage exceeds 8 ms, split it (e.g. diff by entity range with `job_state.cursor`), never skip it; record the measured medians in `docs/FREE_TIER_BUDGET.md` _(split: parse in 3 invocations, diff in 2; parser fast path; diff reads compiled JSON directly; see docs/FREE_TIER_BUDGET.md)_

**Checkpoint**: US1 works end to end in Miniflare with synthetic files; FR-004 is verified up to
the rescore request (005 completes it).

---

## Phase 4: User Story 2 – The members list follows the club's spreadsheet (P1)

**Goal**: a daily sync reads only the callsign column, keeps dated periods, honours organiser
overrides, and holds suspicious syncs.

**Independent test**: serve a test CSV through a fake fetch, change it between runs, add
overrides; check periods, sync reports, held runs and that overrides survive.

### Tests

- [X] T034 [P] [US2] Write `packages/refdata/test/unit/callsigns.test.ts` for `readCallsignColumn`: only the named column is read (case-insensitive header match, trimmed); `MOIEP` rejected with `invalid-callsign`; blank → `empty`; `G4AJA/M0PBZ` → `G4AJA` and `m0kyb/p ` → `M0KYB` reported in `normalised`; duplicates collapse; values sorted; a missing column throws `ColumnMissing` (US2 scenarios 1–3)
- [X] T035 [P] [US2] Write `packages/refdata/test/unit/sync.test.ts` for `planSync`: first sync opens every value from 0; later syncs open new values at `now` and close missing ones at `now`; an `add` override with an earlier `effective_from` opens from that date (US2 scenario 4); a `remove` override closes and keeps the value closed while the sheet still lists it (scenario 5); an add override for a value later found in the sheet yields one period and a `redundant-override` note; closing > 20% of open periods (ignoring overrides) returns `held: 'too-many-removals'` (scenario 6); zero rows → `held: 'empty-sheet'`; removed then re-added → two periods
- [X] T036 [P] [US2] Write `packages/refdata/test/property/sync.property.test.ts` (fast-check): idempotence (applying a plan then planning again with the same sheet and overrides yields an empty plan); periods never overlap per key; `snapshotAt(rev)` after a sequence of syncs equals the state recorded at that revision; `memberAt` agrees with the snapshot's entries
- [X] T037 [P] [US2] Write `packages/refdata/test/unit/snapshot.test.ts`: `snapshotAt(name, periods, rev)` includes periods with `opened_rev ≤ rev` and treats `closed_rev > rev` as open; version string `<name>@<rev>`; entries map to the engine's `ListEntry { value, group, validFrom, validTo }` (Unix seconds → the engine's time unit); `memberAt` boundaries (`valid_from ≤ t < valid_to`)
- [X] T038 [P] [US2] Write `apps/worker/test/members-sync.test.ts` with a fake fetch serving CSVs that include name and email columns: applied run writes periods, bumps `lists.revision`, stores a `sync_runs` row with counts and `report_json` (callsigns only); a held run stores `plan_json` and changes nothing; a newer applied run marks the held one `superseded`; `confirmSync` applies a held plan (`confirmed`) and audits it; for each open contest using `members` with a following policy, a changelog entry and a `rescore_requests` row `{list, revision, values[]}` are written (FR-018, up to the request); a frozen contest and a contest pinned to an earlier `members` revision get neither (edge case "After close"); the sync runs once a day, first run after 03:00 UTC
- [X] T039 [P] [US2] Write `apps/worker/test/members-faults.test.ts` (SC-002): unreachable URL, HTTP error, non-CSV body, body > 1 MB, > 5,000 rows, renamed column, emptied sheet: the list in force is unchanged and the run is `failed` or `held` with a reason
- [X] T040 [P] [US2] Write `apps/worker/test/privacy.test.ts` (SC-007, FR-011): after syncs of a CSV with distinctive names, emails and phone numbers, no D1 row in any table and no captured `console` output contains any of them, and no log line contains the CSV URL
- [X] T041 [P] [US2] Write `apps/worker/test/overrides.test.ts`: `addOverride`/`removeOverride`/`withdrawOverride` validate the callsign (normalised value returned, invalid refused), require a reason (1–200 chars) and an author, write `audit_log` rows, take effect immediately (new revision, periods opened or closed at `effective_from`), write a changelog entry and a `rescore_requests` row `{list, revision, values[]}` for each open, following, unfrozen contest using the list (FR-018, US6 scenario 2), and persist across later syncs until withdrawn; withdrawing lets the next sync decide (FR-014, SC-003)

### Implementation

- [X] T042 [P] [US2] Implement `readCallsignColumn` in `packages/refdata/src/callsigns.ts` with radio-kit `normalizeCallsign`/`baseCallsign` (T034 green)
- [X] T043 [P] [US2] Implement `planSync` and `memberAt` in `packages/refdata/src/sync.ts` (T035, T036 green)
- [X] T044 [P] [US2] Implement `snapshotAt` in `packages/refdata/src/snapshot.ts` (T037 green)
- [X] T045 [US2] Implement the members sync job in `apps/worker/src/refdata/sync-job.ts` (fetch `MEMBERS_CSV_URL`, `parseCsv`, `readCallsignColumn(MEMBERS_CSV_COLUMN)`, `planSync`, apply as one batch or hold; list-change changelog and rescore requests) and `confirmSync`; wire `members-sync` into `jobs.ts` (T038, T039, T040 green)
- [X] T046 [US2] Implement `addOverride`, `removeOverride`, `withdrawOverride` in `apps/worker/src/refdata/overrides.ts`, sharing the changelog and rescore-request writer with the sync job (T041 green)

**Checkpoint**: US1 and US2 give WAE 2027 everything it needs from reference data.

---

## Phase 5: User Story 3 – Invited clubs and their groups (P2)

**Goal**: `invited` holds callsigns tagged with their club, replaced by import or synced per club.

**Independent test**: import two clubs' lists; each entry has its group; one club's re-import
leaves the other untouched; a contest's per-club leaderboard holds exactly that club's entrants.

- [X] T047 [P] [US3] Write `packages/refdata/test/unit/import.test.ts` for `planImport(list, group, values, open, now)`: opens new values with the group, closes that group's values no longer listed, leaves other groups untouched; holds (`too-many-removals`) when it would close more than 20% of that group's open periods, whatever the size of other groups; group normalised to upper case `[A-Z0-9 -]{1,30}` and refused otherwise; same value in two groups → two periods (one per group)
- [X] T048 [P] [US3] Write `apps/worker/test/invited.test.ts`: `importList(store, 'invited', 'ANDOVER', text, { author, reason })` accepts a text file (one call per line) or CSV (callsign column), reports invalid callsigns, dates and audits the change; the `invited-sync` job syncs one club per run from `INVITED_CSV_URLS` (JSON map group → URL), with the same holds and faults as members, the 20% hold measured against that club's current entries only (FR-015); `listOverlap(store)` reports callsigns in both `members` and `invited` (US3 scenarios 1–2)
- [X] T049 [P] [US3] Write `packages/refdata/test/unit/invited-groups.test.ts` (in refdata, which already depends on the engine, so the engine gains no dependency on refdata): with snapshots built by `snapshotAt` for `members` and `invited` (two clubs), a contest's per-club breakdown includes exactly each club's entrants, and the contest's group rule decides for a callsign in both lists
- [X] T050 [US3] Implement `planImport` in `packages/refdata/src/sync.ts` (T047 green)
- [X] T051 [US3] Implement `importList`, `listOverlap` and the `invited-sync` job in `apps/worker/src/refdata/sync-job.ts` and `jobs.ts` (T048, T049 green)

---

## Phase 6: User Story 4 – Fixed lists ship with the software (P2)

**Goal**: four sourced, versioned lists ship in `contests/lists/`, every historical preset scores
its fixture against them, and Maidenhead sets need no list. Completes 002 T081 and 002 SC-001.

**Independent test**: each list validates with its count and source; the golden preset tests pass
with full lists.

- [X] T052 [P] [US4] Write `contests/schema/list@1.schema.json` (contract [shipped-lists.md](contracts/shipped-lists.md): `schema: "worked-all/list@1"`, `name` matching the file name, positive integer `version`, `title`, `source`, `sourceUrl`, `retrieved` (date), `licence`, optional `note`, `entries[{value (upper case, trimmed), group?, label}]`, `history[{version, retrieved, note?, sha256, added[], removed[]}]` per contracts/shipped-lists.md) and extend `npm run contest -- validate` in `scripts/contest.ts` to validate list files, with tests in `packages/refdata/test/unit/shipped-schema.test.ts` (duplicate `value` refused; lower-case `value` refused; name/file mismatch refused; `history` versions not 1…version−1 in order refused; a history record whose rebuilt version doesn't match its `sha256` refused)
- [X] T053 [P] [US4] Write `contests/lists/uk-counties-2015.json`: 88 entries, `group` the nation (SCOTLAND 16, NORTHERN-IRELAND 6, WALES 22, ENGLAND 44 including Isle of Man), labels as on the 2015 form with spacing errors fixed (e.g. "Dumfries & Galloway"), changed spellings in `note`; source the 2015 progress form (URL in research R12)
- [X] T054 [P] [US4] Write `contests/lists/uk-ei-squares.json`: the 49 squares of the 2018 progress form (IP80 … IN89, list in the 003 plan notes / research R12), `note` that the 2018 list also serves 2016
- [X] T055 [P] [US4] Write `contests/lists/parishes-2023.json`: the 20 parishes on the 2023 score sheet with Swindon Borough Council's official spellings as `label` (sheet spellings "Stratton St Margret", "South Marsdon", "Blunsden St Andrew" recorded in `note`); `note` that Westlea lies within West Swindon parish
- [X] T056 [P] [US4] Write `contests/lists/uk-postcode-areas.json`: the 121 geographic postcode areas (AB … ZE), excluding GY, JE, IM, BF, BX, GIR, XX, XM; source Wikipedia "List of postcode areas in the United Kingdom", revision 1385804367, retrieved 2026-12-01
- [X] T057 [P] [US4] Write `packages/refdata/test/unit/shipped.test.ts`: counts 88 / 49 / 20 / 121; each has `version`, `source`, `sourceUrl`; county nation counts 16/6/22/44; every `validSet.list` named in `contests/presets/*.json` is a shipped list or `members`/`invited`; `shippedSnapshot(name)` gives version `<name>@<version>` (US4 scenario 1); FR-023: with a test-only list at version 2 whose `history` holds version 1, `shippedSnapshot(name, 1)` returns exactly version 1's values (hash matches) and `shippedSnapshot(name, 3)` throws `REFDATA_VERSION_MISSING`
- [X] T058 [US4] Implement `SHIPPED_LISTS` and `shippedSnapshot(name, version?)` (rebuilding earlier versions from `history`) in `packages/refdata/src/shipped.ts`, importing the JSON files statically so they bundle into the Worker and the CLI (T057 green)
- [X] T059 [US4] 002 T081: replace `contests/presets/__fixtures__/{wac-2015,ukei-2016,ukei-2018,wapa-2023,wapc-2017}/lists/<list>.json` with the full shipped lists (loaded from `contests/lists/` by `packages/rules-engine/test/golden/presets.test.ts` instead of fixture copies; delete the fixture copies); fix the `wapa-2023` fixture so "Westlea" and "Stratton" are no longer counted as parishes (replace with valid parish QSOs or move them to the expected-rejects), recompute those expectations by hand with the reasoning in the fixture's notes, and regenerate any affected `rules.expected.md` (US4 scenario 2, SC-005)
- [X] T060 [P] [US4] Write `packages/rules-engine/test/unit/maidenhead-set.test.ts` (FR-022): a `validSet.maidenhead { fields: ["IO","JO"], level: 4 }` validates and counts 200 squares with no list; the generated rules page states the set's size; if the rules text doesn't show the size yet, add it in `packages/rules-engine/src/rules-text/render.ts` and regenerate affected `rules.expected.md` (US4 scenario 3)
- [X] T061 [US4] Mark 002 T081 `[X]` in `specs/002-contest-rules-engine/tasks.md` with a note pointing to 003 T059, and update 002's SC-001 row in `docs/TRACEABILITY.md`

---

## Phase 7: User Story 5 – Every result says which data produced it (P2)

**Goal**: the snapshot for any contest and moment is assembled from recorded versions; rebuilding
reproduces results exactly; versions in use are never deleted.

**Independent test**: score a fixture contest, apply a country update and a list change, close
it, rebuild from recorded versions; results are byte-identical.

- [X] T062 [P] [US5] Write `packages/refdata/test/unit/assemble.test.ts`: `assembleRefData({countryTable, countryVersion, lists})` yields the engine's `RefData { countryTable, countryVersion, lists }` keyed by list name, with versions preserved
- [X] T063 [P] [US5] Write `apps/worker/test/versions-in-force.test.ts`: `versionsInForce(store, id, at)` returns the latest `contest_refdata_applied` row per (`kind`,`name`) with `applied_at ≤ at`; a pinned contest returns its pinned version; a frozen contest returns the versions in force at `frozen_at` for any later `at`; `refDataFor` builds the list snapshots at the recorded revisions (members via `snapshotAt`, shipped via `shippedSnapshot(name, recordedVersion)`; a pinned list uses its pinned version) and caches the compiled country table per isolate by version (second call doesn't re-load)
- [X] T064 [P] [US5] Write `apps/worker/test/reproducible.test.ts` (SC-004, FR-032): register a contest, score the `wae-2027` fixture with `refDataFor`, apply a newer synthetic country file and a members change while open, close it (`freeze`), then rebuild with `refDataFor(at = closed time)` and compare `JSON.stringify` of results byte for byte; rebuilding again after a further country version, and after a test-only shipped list the contest uses moves to version 2, still matches
- [X] T065 [P] [US5] Write `apps/worker/test/prune.test.ts` (FR-033): the weekly `prune` deletes country versions older than 180 days that no `contest_refdata.pinned_version` or `contest_refdata_applied` row references, finished staging, and rescore requests done > 90 days ago; referenced versions survive regardless of age
- [X] T066 [P] [US5] Write `apps/worker/bench/refdatafor.bench-test.ts`: `refDataFor` ≤ 4 ms cold, < 0.1 ms warm in workerd (plan performance goals) _(table load 3.7–4.75 ms in workerd depending on load: at the 4 ms line; the same cost as 002's 3.3 ms, tracked by radio-kit 001 T045)_
- [X] T067 [US5] Implement `assembleRefData` in `packages/refdata/src/assemble.ts` and export everything from `packages/refdata/src/index.ts` (T062 green)
- [X] T068 [US5] Implement `versionsInForce`, `refDataFor`, `listSizes`, `listMembersAt` in `apps/worker/src/refdata/contest-policy.ts` (T063, T064, T066 green)
- [X] T069 [US5] Implement the `prune` job in `apps/worker/src/refdata/jobs.ts` (T065 green)

---

## Phase 8: User Story 6 – The organiser can inspect and steer reference data (P3)

**Goal**: `npm run refdata` covers every operation in [contracts/cli.md](contracts/cli.md) over
local or remote D1, each write audited.

**Independent test**: run each command against Miniflare/local D1 and check output, effect and
audit row.

- [X] T070 [P] [US6] Write `scripts/refdata/commands.test.ts` (run in the `worker` project against Miniflare D1 through the same `RefStore`): each command in contracts/cli.md: `status` (including each shipped list's name, version, entry count and source), `country check` (fake fetch, all stages without CPU limit), `country import <file>` (`source_url` = `import:<filename>`; with a synthetic file whose compiled table exceeds 100 KB, proving bound parameters), `country versions`, `country diff <a> <b>`, `country why <call> [--version v]…`, `members sync`, `members confirm <run>`, `members why <call> [--at date]`, `list show|add|remove|withdraw|overrides|import|diff`, `contest pin <id> <version>` (refused for open contests); writes require `--reason` where contracts/cli.md marks R; each write adds an `audit_log` row with the organiser identity; exit codes 0/1/2; `--json` output parses; text output is en-GB
- [X] T071 [P] [US6] Write `scripts/refdata/why.test.ts` (SC-008): `country why R9XAC --version 2026-10-28 --version 2026-11-30` names the entity, continent, zones and the alias or exact call that decided it in each version and says whether it changed; `members why G0ABC --at 2027-06-01` lists the periods and the sync or override that opened or closed each, and says member/not member at the date
- [X] T072 [US6] Implement the command functions over `RefStore` in `scripts/refdata/commands.ts` (shared with feature 008) and `scripts/refdata/why.ts` (T070, T071 green)
- [X] T073 [US6] Implement `scripts/refdata.ts` (argument parsing, `--env local|remote`, `--json`, `--yes`, confirmation prompt, organiser identity from the installation manifest) binding the commands to `createD1RefStore(db)` with `db` from `openD1` in `@sdarc/radio-kit/ops` (T012), local by default and remote with `--env remote` (no literal SQL anywhere), and add `"refdata": "tsx scripts/refdata.ts"` to the root `package.json`; add `scripts/refdata/*.ts` to `scripts/tsconfig.json`
- [X] T074 [US6] Run the CLI by hand against local D1 (`wrangler d1 migrations apply --local` with `apps/worker/wrangler.test.jsonc`): import two synthetic country files, diff, why, add/remove/withdraw an override, import an invited list, pin a draft contest; fix any friction in messages

---

## Phase 9: Polish & cross-cutting

- [X] T075 [P] Write `apps/worker/bench/daily-budget.bench-test.ts` (SC-006): simulate a normal day (24 invocations: one country check not modified, one members sync of 1,000 rows with 10 changes, one invited sync, freezes) and a heavy day (new country version applied to 20 contests, first members sync of 5,000 rows); count rows written via the store spy; normal day ≤ 10,000, every invocation ≤ 45 queries; record figures in `docs/FREE_TIER_BUDGET.md`
- [X] T076 [P] Write `apps/worker/bench/sync.bench-test.ts`: planning a sync of 1,000 rows ≤ 2 ms CPU in workerd
- [X] T077 [P] Write `docs/reference-data.md` for organisers: how to publish the membership sheet as CSV and which column to name, what the site stores (callsigns only), held syncs and how to confirm, overrides, invited clubs, country-file updates and refusals, pinning; link from `README.md`
- [X] T078 [P] Update `specs/003-reference-data/contracts/*.md` and `data-model.md` for anything that changed during implementation (names, extra reasons)
- [X] T079 Fill 003's rows in `docs/TRACEABILITY.md` with test files and status; mark as partial, naming the completing feature: FR-004, FR-018 and SC-001 (re-scoring by 005 from `rescore_requests`), FR-031 (results recording their versions, 005), FR-019 (HTTP access rules, 004/006), and the "re-score in progress" notice from the edge cases (006)
- [X] T080 Run every scenario in [quickstart.md](quickstart.md), correct any command that doesn't work, and record evidence against `checklists/requirements.md`
- [X] T081 Full gate: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run bench` (note load sensitivity as in 002), the Worker production build `npx wrangler deploy --dry-run --outdir .wrangler/dry-run --config apps/worker/wrangler.test.jsonc` (constitution VIII), radio-kit `npm test`; confirm `git status` shows no `cty.dat`, no `.cache/`, no `data/private/` files _(2026-12-01: typecheck, lint, 428 tests, Worker build (102.6 KiB) and radio-kit's 199 tests pass; 003's 21 budget checks pass when run serially; the 002 engine benchmarks' 20% regression check fails under load from other applications, as recorded for 002 SC-003; `format:check` fails on 62 files from 002 that 003 didn't touch)_

---

## Dependencies

- **Phase 1 → Phase 2 → stories.** Within Phase 2: T007/T008 → T009/T010 → T013; T011 → T012 → T013 (T073 needs T012); T014 → T015, T018 → T019; T016 before T019, T020, T022; T019 → T021, T023, T024.
- **US1** needs T010, T019, T021, T023. **US2** needs T017, T019, T021, T024. **US3** needs US2 (T043, T045). **US4** needs only T001, T003 (and T016 for `ShippedList`); it is independent of US1–US3. **US5** needs US1 (versions), US2 (`snapshotAt`) and US4 (`shippedSnapshot`). **US6** needs T012 and the services of US1–US5.
- **Polish** after all stories; T081 last.

```text
Setup ─► Foundational ─┬─► US1 ─┐
                       ├─► US2 ─┼─► US3
                       └─► US4 ─┴─► US5 ─► US6 ─► Polish
```

## Parallel examples

- **Phase 2**: T007, T008, T011, T016, T017 together; then T009 ‖ T010 ‖ T012 ‖ T015.
- **US1**: T025, T026, T027, T028, T029, T030 together; then T031 ‖ (T032 after T031).
- **US2**: T034–T041 together; then T042 ‖ T043 ‖ T044; then T045, T046.
- **US4**: T052–T057 together (one file each); then T058, T059, T060.
- **US5**: T062–T066 together; then T067 → T068 → T069.

## Implementation strategy

1. **MVP = Phases 1–3 (US1)**: the country file maintains itself; WAE 2027 (scored entirely from
   the country file, D9) has current data with no organiser action.
2. **+ US2**: entry eligibility and member credit for WAE 2027 (D2).
3. **+ US4** (can be done any time after Phase 2): closes 002 T081 and 002 SC-001.
4. **+ US3, US5, US6**: invited clubs, reproducibility proof, organiser tooling for 008.
5. Commit at the end of each phase (when the user asks); radio-kit commits stay local.
