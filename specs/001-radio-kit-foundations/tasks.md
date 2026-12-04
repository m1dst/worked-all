---
description: "Task list for 001 radio-kit Shared Foundations"
---

# Tasks: radio-kit Shared Foundations

**Input**: Design documents from `specs/001-radio-kit-foundations/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (VIII) mandates test-first, and FR-060 makes War Machines'
existing suite the regression gate. Test tasks come before their implementation, and they must
fail first.

**Paths**: three sibling repositories under `L:\Projects\Radio\SDARC\`: `radio-kit/` (new),
`WarMachines/` (origin, tag `cc0b1c7`) and `WorkedAll/` (this repository). Every path below starts with one of them.

**Story order** (from spec priorities): US1 (P1) → US2 (P1) → US5 (P2) → US3 (P2) → US4 (P3).
Releases: US1 + US2 + US5 = **v0.1.0**; US3 = **v0.2.0**; US4 = **v0.3.0** (research R12).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US5 from spec.md

---

## Phase 1: Setup

**Purpose**: create the repository and its tooling. **Gate**: T001 needs the owner's explicit authorisation.

- [ ] T001 OWNER GATE: obtain explicit authorisation to create the public GitHub repository `m1dst/radio-kit` (constitution workflow; plan gate 1). Do not proceed past T002 without it _(2026-12-02: the owner chose a **private** repository for now; `m1dst/radio-kit` was created private and `main` pushed. The owner will issue read-only tokens for CI and installs, so it can stay private: the release and adoption tasks must install the `github:` dependency with a token from a secret)_ _(open, owner step: the owner chose a private repository (2026-12-02); public only once other clubs are invited (009 FR-016a))_
- [X] T002 Create the local repository `radio-kit/` (`git init -b main`), add `LICENSE` (MIT, same holder as `WarMachines/LICENSE`), `.gitignore` (node_modules, coverage, `.cache/`, `*.dat` except `fixtures/cty/*.dat`), `.gitattributes`, `.nvmrc` (copy of `WarMachines/.nvmrc`), `.prettierrc.json` and `.prettierignore` (copies from War Machines) _(done locally from kit commit 366a605 (2026-12-01): LICENSE, .gitignore, .gitattributes, .nvmrc)_
- [X] T003 Create `radio-kit/package.json`: `"name": "@sdarc/radio-kit"`, `"type": "module"`, `"private": false`, `"engines": {"node": ">=22.12.0"}`, `"exports"` for `./adif`, `./ham`, `./dxcc`, `./auth`, `./http`, `./imports`, `./ops`, `./web`, `./testing`, each mapping to `./src/<module>/index.ts`; optional `peerDependencies` `react >=19` and `wrangler >=4` with `peerDependenciesMeta` optional; devDependencies at War Machines' versions (typescript, vitest, @cloudflare/vitest-pool-workers, @cloudflare/workers-types, eslint, typescript-eslint, prettier, tsx, fast-check); no `prepare` script (research R2) _(done locally (kit 366a605, extended by Worked All 003–017): `@sdarc/radio-kit`, type module, engines, every subpath export)_
- [X] T004 [P] Create `radio-kit/tsconfig.json` with War Machines' base flags **plus** `exactOptionalPropertyTypes: true` (the union of both consumers' strictest settings, research R2), `noEmit`, `moduleResolution: Bundler`, `types: ["@cloudflare/workers-types"]` for `src/{auth,http,imports}`, and separate `tsconfig.ops.json` (Node types) and `tsconfig.web.json` (DOM, JSX react-jsx) _(done locally: `tsconfig.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`)_
- [X] T005 [P] Create `radio-kit/eslint.config.js` adapted from `WarMachines/eslint.config.js`, adding a rule banning `eval`, `new Function` and `Math.random` in `src/{adif,ham,dxcc}` _(Worked All 018 T003 (kit 226e90e): War Machines' rules plus bans on eval, new Function and Math.random in all shipped `src/` code)_
- [X] T006 [P] Create `radio-kit/vitest.config.ts` with projects `pure` (src/adif, ham, dxcc, testing), `workers` (src/auth, http, imports, using `@cloudflare/vitest-pool-workers` and `test/wrangler.test.jsonc`), `ops` (Node), `web` (jsdom) _(done locally by Worked All 004 T008: projects `pure`, `ops`, `workers`, `web`)_
- [X] T007 [P] Create `radio-kit/README.md` (purpose, module table from `WorkedAll/specs/001-radio-kit-foundations/contracts/modules.md`, install line `github:m1dst/radio-kit#vX.Y.Z`, "run scripts with tsx" note), `radio-kit/CHANGELOG.md` (Unreleased section), and `radio-kit/GOVERNANCE.md` (adopts Worked All constitution VI and VII and War Machines' security principles by reference; PRs state consumer impact; semver while 0.x per research R13) _(done locally (kit 366a605); README module table brought up to date by Worked All 018 (kit 70dc853); CHANGELOG since 013)_
- [X] T008 [P] Create `radio-kit/docs/decisions/0001-single-package-subpath-exports.md` (research R1), `0002-typescript-source-no-build.md` (R2), `0003-github-tag-pinning.md` (R3, decision D5), `0004-product-identity.md` (R4), `0005-country-file-not-committed.md` (R6) _(Worked All 018 T018 (kit 70dc853): `docs/decisions/0001`–`0005`; 0003 is named `tag-pinning`)_
- [ ] T009 Create `radio-kit/.github/workflows/ci.yml`: on PR and main, `npm ci`, lint, `prettier --check`, typecheck (all tsconfigs), `vitest run` (all projects); Node from `.nvmrc` _(open, blocked: a hosted workflow needs the repository pushed (owner, T013). Its steps run locally in `npm run release:check` (Worked All 018))_
- [X] T010 Create the stub entry points `radio-kit/src/{adif,ham,dxcc,auth,http,imports,ops,web,testing}/index.ts` (each `export {}`) so every subpath resolves; run `npm install` and commit `package-lock.json` _(superseded: real modules replaced the stubs (kit 366a605 onwards))_

**Checkpoint**: `npm run lint && npm run typecheck && npm test` passes on an empty kit.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: prove the consumption model works before extracting anything.

- [X] T011 Create the consumption smoke test `radio-kit/test/consumer-smoke/` (a throwaway consumer package installing the kit by `file:`) that imports `@sdarc/radio-kit/ham` under `tsx`, `tsc` (with War Machines' `tsconfig.base.json` flags), Vitest, **and `@cloudflare/vitest-pool-workers`**. Add `server.deps.inline: [/@sdarc\/radio-kit/]` only if the Workers pool fails, and record the outcome in `docs/decisions/0002-typescript-source-no-build.md` (plan risk 1) _(superseded by two real consumers: Worked All (from 003) and War Machines (017) install the kit by `file:` and run it under tsx, tsc, Vitest, Vite and Wrangler in their full checks)_
- [X] T012 [P] Implement `radio-kit/src/testing/index.ts` scaffolding: `fakeFetch(responses)` returning a `typeof fetch`, and an ADIF text builder `adif(records: Record<string,string>[])` producing valid `<FIELD:len>value<EOR>` text _(done in the local, unpublished kit)_
- [ ] T013 Push `radio-kit` to `github.com/m1dst/radio-kit` (only after T001), enable branch protection on `main` requiring CI, and confirm the CI run is green _(open, owner step: push (docs/LAUNCH.md step 4); branch protection after it)_

**Checkpoint**: the kit installs from GitHub into a scratch consumer and all four toolchains compile it.

---

## Phase 3: User Story 1 - Shared log-handling foundations (P1) 🎯 MVP

**Goal**: `adif` and `ham` modules with War Machines-identical behaviour; War Machines and Worked All consume them.
**Independent Test**: War Machines' parsing and normalisation tests pass unchanged on the kit (quickstart US1).

### Tests for User Story 1 (write first, must fail)

- [X] T014 [P] [US1] Copy `WarMachines/packages/adif-parser/test/adif.test.ts` to `radio-kit/src/adif/adif.test.ts`, changing only import paths; copy `WarMachines/tests/fixtures/adif/edge-cases.adi` to `radio-kit/test/fixtures/adif/edge-cases.adi` _(done in the local, unpublished kit)_
- [X] T015 [P] [US1] Copy the callsign/band/time/locator/qso/hash cases from `WarMachines/packages/shared/test/shared.test.ts` to `radio-kit/src/ham/ham.test.ts` (import paths only); exclude `keys`, `errors`, `api` and `logo` cases (other stories or product-specific) _(done in the local, unpublished kit)_
- [X] T016 [P] [US1] Add `radio-kit/src/adif/extended-fields.test.ts`: records containing `PROP_MODE, SAT_NAME, POTA_REF, SOTA_REF, WWFF_REF, IOTA, SIG, SIG_INFO, STATE, CNTY, TX_PWR, MY_GRIDSQUARE, BAND_RX` yield the extended optional fields of `QsoInput` (FR-010); records without them yield output deep-equal to War Machines' parser (golden: parse `edge-cases.adi` and compare against a JSON snapshot produced by War Machines' current parser in T017) _(done in the local, unpublished kit)_
- [X] T017 [US1] In `WarMachines/` on branch `011-adopt-radio-kit-v0.1`, add the characterisation script `WarMachines/scripts/characterise-shared.ts` that writes JSON snapshots of current parser, normalisation, station-resolution and fingerprint output for `tests/fixtures/adif/edge-cases.adi` and a 200-callsign list; copy the outputs to `radio-kit/test/fixtures/characterisation/*.json` (research R11) _(done by Worked All 017 T003–T005: `scripts/characterise-shared.ts` and its snapshots at `048f1ea`, on War Machines' branch `011-adopt-radio-kit`)_
- [X] T018 [P] [US1] Add `radio-kit/src/ham/locator-distance.test.ts` for the new `locatorCentre(locator) → {lat, lon}` (centre of the 4/6/8-character square) and `distanceKm(a, b)` (great-circle, mean Earth radius 6371 km, integer-rounded by callers); cases: `IO91` ↔ `JO62` ≈ 930 km, the same square → 0, antipodal squares, invalid locator → null _(done in the local, unpublished kit)_
- [X] T019 [P] [US1] Add `radio-kit/src/ham/characterisation.test.ts` asserting kit output equals the T017 snapshots exactly _(Worked All 017 (kit 00434d4): `src/ham/war-machines-characterisation.test.ts`, with the accepted differences D1 and D2)_

### Implementation for User Story 1

- [X] T020 [P] [US1] Move `WarMachines/packages/shared/src/{callsign,bands,time,locator,hash}.ts` to `radio-kit/src/ham/` with unchanged behaviour (type-only edits allowed for the kit's `exactOptionalPropertyTypes: true`; header comment noting the origin `war-machines@cc0b1c7`) _(done in the local, unpublished kit)_
- [X] T021 [US1] Move `WarMachines/packages/shared/src/qso.ts` to `radio-kit/src/ham/qso.ts`, **removing** `LEGACY_MODES`, `isFt8`, `isModeAllowed`, `isBandAllowed`, `describeBands` and `describeModes` (product-specific, FR-012, contracts/modules.md), and extending `QsoInput`/`isQsoInputShape` with the optional extended fields from T016, each `≤ QSO_FIELD_MAX` (32) characters except `sigInfo` and `satName` (≤ 32) _(done in the local, unpublished kit)_
- [X] T022 [P] [US1] Implement `locatorCentre` and `distanceKm` in `radio-kit/src/ham/geo.ts`, and export them _(done in the local, unpublished kit)_
- [X] T023 [US1] Create `radio-kit/src/ham/index.ts` exporting exactly the `ham` surface in `contracts/modules.md` (including `canonicalJson`, `sha256Hex`, `toHex`) _(done in the local, unpublished kit)_
- [X] T024 [US1] Move `WarMachines/packages/adif-parser/src/index.ts` to `radio-kit/src/adif/parse.ts` (import from `../ham/index.js`), add extended-field extraction, and create `radio-kit/src/adif/index.ts` _(done in the local, unpublished kit)_
- [X] T025 [US1] Make T014–T019 pass (tests in `radio-kit/src/adif/` and `radio-kit/src/ham/`); run `npm test -- --project pure` in `radio-kit/` _(done in the local, unpublished kit)_

### Adoption for User Story 1

- [X] T026 [US1] In `WarMachines/`, create the War Machines feature spec `WarMachines/specs/011-adopt-radio-kit/spec.md` (its own Spec Kit process, FR-061), copying this feature's acceptance criteria and SC-001/SC-002/SC-007 as War Machines requirements, with a Rollback section (revert the dependency bump; no data migration) _(Worked All 017 T002)_
- [X] T027 [US1] In `WarMachines/`, add `"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"` (after T058 tags it; use `npm link` until then), delete `packages/adif-parser/` and the moved `packages/shared/src/*` files, keep product parts in `packages/shared` (`api.ts`, game error codes, `LEGACY_MODES`, `isFt8`, `describeBands`, `describeModes`, `logo.ts`), and update every import in `apps/` and `scripts/` to `@sdarc/radio-kit/ham` or `/adif` _(Worked All 017 stage 1 (`ad3a9c6`), linked as `file:../radio-kit` until the tag; the switch to `#v0.1.0` is T059)_
- [X] T028 [US1] In `WarMachines/`, run `npm run ci:local`; every suite must pass with `git diff -- '*.test.ts' 'tests/**'` showing only import-path changes (FR-060). Record the evidence in the PR description _(Worked All 017: `ci:local` green after every stage; tests changed beyond import paths only for the owner-accepted differences D1–D19 (War Machines spec 011))_
- [X] T029 [P] [US1] In `WorkedAll/`, create the root `package.json` (`"workspaces": ["packages/*"]`, `"type": "module"`, engines from `.nvmrc`) with `"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"`, plus `tsconfig.base.json` matching the kit's flags; `npm install`; add `WorkedAll/scripts/kit-smoke.test.ts` that imports `normalizeQso` and `parseAdif` from the kit and asserts one known record (FR-062) _(done with the folder link (`file:../radio-kit`, Worked All 003/009/013); the tag itself is T059 (owner))_

**Checkpoint**: US1 complete; War Machines PR for v0.1 ready but not merged until T058 tags v0.1.0.

---

## Phase 4: User Story 2 - Country (DXCC) lookup (P1)

**Goal**: `dxcc` module: parse AD1C `cty.dat`, compile, lookup, WPX, version, diff, update (contracts/dxcc.md).
**Independent Test**: grammar, lookup, WPX and update tests pass; parity report against SdarcFunctions ≥ 2,000 calls (quickstart US2).

### Tests for User Story 2 (write first, must fail)

- [X] T030 [P] [US2] Create synthetic country files in `radio-kit/fixtures/cty/`: `basic.dat` (6 entities including DL (Germany, CQ 14, ITU 28, EU) and one `*` WAE-only, multi-line alias lists, `;` termination), `overrides.dat` (aliases with `(cq)`, `[itu]`, `<lat/lon>`, `{CONT}`, `~utc~` in varied order), `exact.dat` (`=` exact calls, including `=CALL/P` and a `=VER20261130` marker), and `malformed/*.dat` (missing header field, bad zone `CQ 41`, unterminated alias list, continent `XX`), each with expected error line numbers in `malformed/expected.json`. Never copy the real `cty.dat` (research R6) _(done in the local kit; overrides and exact calls live in `basic.dat` rather than separate files)_
- [X] T031 [P] [US2] Write `radio-kit/src/dxcc/parse.test.ts`: header field conversions (longitude **+W in file → +E**, UTC offset **sign inverted**), `waeOnly` from a leading `*`, aliases across continuation lines, first-wins duplicate prefixes, primary prefixes unique within a file and used as the entity's stable id (`*IT9` → id `IT9`, `waeOnly: true`), exact calls, version `{ id: "VER20261130", date: "2026-11-30" }`, the marker excluded from `exactCalls`, and malformed files throwing `CountryFileError` with the expected `line` (FR-020, FR-024, data-model validation: "zones are integers in range (CQ 1–40, ITU 1–90); continent in the set") _(done in the local, unpublished kit)_
- [X] T032 [P] [US2] Write `radio-kit/src/dxcc/lookup.test.ts`, table-driven from contracts/dxcc.md "Lookup algorithm" and spec 001 edge cases: `DL1ABC` → Germany/EU/14/28; a WAE-only entity's result has `entity.waeOnly === true`; exact call beats prefix; longest prefix; overrides applied; `F/M1DST/P` → France; `EA8/DL1ABC` → Canary Is.; `M1DST/QRP`, `/P`, `/M`, `/A` ignored; `MM0XYZ/MM` → `{kind:"none", reason:"maritime-mobile"}`; `/AM` → aeronautical-mobile; `W1ABC/4` uses the base entity with call-area zones; no match → `{kind:"unknown", reason:"no-match"}`; invalid → `invalid-callsign`; `VER20261130` never matches _(done in the local, unpublished kit)_
- [X] T033 [P] [US2] Write `radio-kit/src/dxcc/wpx.test.ts` from contracts/dxcc.md's WPX table verbatim (`N8BJQ→N8`, `WD8ABC→WD8`, `OE25ABC→OE25`, `LY1000X→LY1000`, `N8BJQ/W1→W1`, `EA8/DL1ABC→EA8`, `PA/N8BJQ→PA0`, `F/M1DST→F0`, `XEFTJW→XE0`, `RAEM→RA0`, `N8BJQ/P`/`/M`/`/MM`/`/AM`/`/A`/`/E`/`/J`/`/QRP`→`N8`, `N8BJQ/3→N3`) _(done in the local, unpublished kit)_
- [X] T034 [P] [US2] Write `radio-kit/src/dxcc/compile.test.ts`: `compileCountryTable` is deterministic (byte-identical `JSON.stringify` across runs, sorted keys, `format: "radio-kit/cty-compiled@1"`); `loadCompiledTable` rejects other formats; and a fast-check **property**: for generated calls, `lookup(loadCompiledTable(compile(f)), c)` deep-equals `lookup(f, c)` _(done in the local, unpublished kit)_
- [X] T035 [P] [US2] Write `radio-kit/src/dxcc/diff.test.ts`: added/removed entities, prefixes and exact calls; zone and name changes; `continentMoves` lists a prefix whose override changes `EU→AS` and an exact call moved between entities on different continents
- [X] T036 [P] [US2] Write `radio-kit/src/dxcc/update.test.ts` with `fakeFetch`: `not-modified` on 304; `updated` with diff when newer; `rejected` with reasons `unreachable` (fetch throws), `parse-error`, `not-newer` (same or older version), `sanity-failed` (entities < 95% or aliases < 90% of current, data-model UpdateResult); sends `If-Modified-Since` when given and `User-Agent: radio-kit-cty-updater` by default; never mutates `current`

### Implementation for User Story 2

- [ ] T037 [P] [US2] Implement `radio-kit/src/dxcc/types.ts` (Entity, Alias, CountryFile, CompiledCountryTable, LookupResult, CountryFileDiff, UpdateResult exactly as data-model.md) and `radio-kit/src/dxcc/dxcc-codes.ts` (country-file entity → ARRL DXCC number, derived from the **ADIF specification's DXCC Entity Code enumeration** matched by name and prefix, with the ADIF version in a header comment; entities without a code, including all CQ/WAE-only ones, → null) _(partly done: `src/dxcc/types.ts` (Worked All 003). Open, deferred: the ARRL DXCC number table (`dxcc-codes.ts`) has no consumer yet)_
- [X] T038 [US2] Implement `parseCountryFile` in `radio-kit/src/dxcc/parse.ts` per the grammar in contracts/dxcc.md (T031 green) _(done in the local, unpublished kit)_
- [X] T039 [US2] Implement `lookup` in `radio-kit/src/dxcc/lookup.ts` per the 6-step algorithm, with suffix designator sets `P M A QRP QRPP LH B J E`, no-entity `MM AM`, and deterministic prefix comparison (length, then code-unit order) (T032 green) _(done in the local, unpublished kit)_
- [X] T040 [P] [US2] Implement `wpxPrefix` in `radio-kit/src/dxcc/wpx.ts` (T033 green) _(done in the local, unpublished kit)_
- [X] T041 [US2] Implement `compileCountryTable` / `loadCompiledTable` in `radio-kit/src/dxcc/compile.ts`, with lookup working over both representations (T034 green) _(done in the local, unpublished kit)_
- [X] T042 [P] [US2] Implement `diffCountryFiles` in `radio-kit/src/dxcc/diff.ts` (T035 green) _(done locally for Worked All 003 T009: also `prefixesChanged`, `exactChanged`, `affectedPrefixes`, `affectedExact`)_
- [X] T043 [US2] Implement `checkForUpdate` in `radio-kit/src/dxcc/update.ts` (default URL `https://www.country-files.com/cty/cty.dat`, injected `fetch`, no personal data, sanity thresholds 95%/90%) (T036 green) _(done locally for Worked All 003 T008/T010: also exports `fetchCountryFile`, `checkSanity`, `isNewer`, `peekVersionMarker` so products can run the steps separately; `http-error` and `too-large` reasons added; `sanity-failed` carries `sanityDetail`)_
- [X] T044 [US2] Create `radio-kit/src/dxcc/index.ts` exporting the API in contracts/dxcc.md, and `radio-kit/src/dxcc/cli.ts` (`fetch --out <path>`, `info <path>` printing version and entity counts, `lookup <path> <call…>`), run with `tsx` _(`src/dxcc/index.ts` done (Worked All 003); the CLI is superseded by Worked All's `npm run refdata` country-file commands (003))_
- [X] T045 [US2] Add the workerd benchmark `radio-kit/bench/dxcc.bench.ts` (Workers pool) using a compiled table generated at bench time from a locally fetched `cty.dat` (`.cache/cty.dat`, gitignored; skip with a notice if absent): assert table load < 2 ms and 500 lookups < 1 ms (FR-026, SC-004); `npm run bench` _(Worked All 020 (kit f8b9f1a, e7ed273): `bench/dxcc.bench-test.ts`, `npm run bench` in workerd. Load 1.9–2.4 ms after loading the compiled table as a read-only view (was 4.4 ms); 500 lookups 0.21–0.31 ms. 001's 2 ms load target settled at 3 ms by the owner on 2026-12-04 (parsing the JSON alone takes about 2.4 ms))_
- [X] T046 [US2] Create the reference-corpus generator `radio-kit/tools/corpus/build.ts` and test `radio-kit/test/corpus.test.ts`: from a given `cty.dat`, emit every alias prefix with a synthetic suffix (expected: that alias's entity, continent and zones after overrides), every exact call (expected: its entry), plus the hand-verified special cases in `radio-kit/tools/corpus/special-cases.json` (portable prefixes, `/MM`, `/AM`, call-area digits, `=VER`); ≥ 2,000 calls; optional `--extra data/private/wae2025-calls.txt` (D4); `npm run corpus -- --cty <file>` (FR-025, research R9, D11). Optional and informational only, not a gate: `radio-kit/tools/parity-sdarcfunctions/` (.NET, compiled against a local SdarcFunctions checkout by path, nothing vendored) _(Worked All 020 (kit c889341, f1d73c3): `buildCorpus`/`runCorpus` in `src/dxcc/corpus.ts`, special cases in `src/dxcc/corpus-special-cases.ts` (a TypeScript module, not JSON), `npm run corpus`; the .NET parity tool stays out of scope (D11))_
- [X] T047 [US2] Run the reference corpus against the current `cty.dat`, fix every kit bug it reveals, and commit only a summary (file version, call count, agreement 100%) to `radio-kit/docs/corpus/cty-VERyyyymmdd.md` (SC-003) _(Worked All 020 (kit 0fa695a): VER20261130 agrees 7,615/7,615; no lookup fix needed; summary `docs/corpus/cty-VER20261130.md` (counts only))_

**Checkpoint**: US2 complete; `dxcc` ready for v0.1.0.

---

## Phase 5: User Story 5 - Safe release and adoption process (P2)

**Goal**: tags, changelog discipline, the pin check and forkability. Needed **before** tagging v0.1.0.
**Independent Test**: the pin check fails on `file:`; release drill v0.1.1 (quickstart US5).

### Tests for User Story 5

- [X] T048 [P] [US5] Write `radio-kit/src/ops/check-kit-pin.test.ts` with fixture `package.json`/`package-lock.json` pairs: passes for `github:m1dst/radio-kit#v0.1.0` with a 40-hex SHA in the lock; fails, naming the problem, for `file:../radio-kit`, `link:`, a bare path, `latest`, `#main`, `#semver:^0.1`, a missing lock entry, a lock without SHA, and two kit copies in the lock (contracts/releases.md) _(Worked All 018 T006 (kit 7d2742f, eaf6f59): `src/ops/kit-pin.test.ts`, with the placeholder owner `example`)_
- [X] T049 [P] [US5] Write `radio-kit/test/forkability.test.ts`: `grep`-style scan of `src/**` finds no `m1dst` except the default country-file URL constant and no account IDs, URLs or secrets (SC-006, constitution II) _(Worked All 018 T017 (kit bdc8776): `test/forkability.test.ts` (owner and club names everywhere; installation rules in shipped code))_

### Implementation for User Story 5

- [X] T050 [US5] Implement `radio-kit/src/ops/check-kit-pin.ts` (reads `package.json` and `package-lock.json` from cwd; exit code 1 with one line per problem), export it from `radio-kit/src/ops/index.ts`, and make it runnable as `tsx node_modules/@sdarc/radio-kit/src/ops/check-kit-pin.ts` _(Worked All 018 T007 (kit 7d2742f, eaf6f59): `kitPinProblems`, `src/ops/check-kit-pin.ts [--strict]`; a folder link is pending in local mode)_
- [X] T051 [P] [US5] Add a `radio-kit/.github/pull_request_template.md` with sections Summary, Modules touched, **Consumer impact** (none / additive / breaking + action), Tests, and a CHANGELOG checkbox _(Worked All 018 T019 (kit 70dc853): `.github/pull_request_template.md`, with Rollback added)_
- [X] T052 [P] [US5] Add `radio-kit/scripts/release.ts` (tsx): refuses unless on a clean `main` with green local checks, moves CHANGELOG "Unreleased" to `## vX.Y.Z (date)`, commits, creates an annotated tag, and prints (does not run) the `git push --follow-tags` command _(superseded by Worked All 013's `npm run release:check` (ADR-0020): a script that creates tags was rejected; the owner tags (docs/LAUNCH.md step 5))_
- [X] T053 [P] [US5] In `WorkedAll/`, add `"check:kit-pin": "tsx node_modules/@sdarc/radio-kit/src/ops/check-kit-pin.ts"` to `WorkedAll/package.json`, and a CI workflow `WorkedAll/.github/workflows/ci.yml` running install, lint, typecheck, tests and `check:kit-pin` _(Worked All 009 (CI workflow) and 018 T008 (`check:kit-pin`, local mode in CI; strict after the tag, LAUNCH step 7))_
- [X] T054 [P] [US5] In `WarMachines/` (011 branch), add `check:kit-pin` to `WarMachines/package.json` and a step in `WarMachines/.github/workflows/ci.yml` and `scripts/ci-local.ts` _(Worked All 018 T009 (War Machines `011-adopt-radio-kit`): `check:kit-pin` in package.json, `ci:local` and ci.yml (local mode), and the kit checkout in hosted CI (T009b); strict mode is owner step 3)_

**Checkpoint**: release machinery in place.

---

## Release v0.1.0 (US1 + US2 + US5)

- [X] T055 Update `radio-kit/CHANGELOG.md` Unreleased: `adif` (extended fields, feature), `ham` (extracted; new `locatorCentre`, `distanceKm`), `dxcc` (new), `ops/check-kit-pin` (new), `testing` (new) _(done across features: the 0.1.0 section (013) and Unreleased entries (016–018))_
- [X] T056 OWNER GATE: confirm AD1C country-file terms and the ADIF specification's usage terms in a browser (plan gate 2; research R6) and record the outcome in `radio-kit/docs/decisions/0005-country-file-not-committed.md` _(AD1C half done: the country files are under the MIT licence (https://www.country-files.com/copyright/; text copied by the owner on 2026-12-04 and quoted in kit ADR-0005). ADIF: no terms are stated; adif.org calls it an open standard (2026-12-04, recorded in kit ADR-0005). Accepted by the owner on 2026-12-04)_
- [X] T057 Run the steps of `radio-kit/.github/workflows/ci.yml` locally (lint, typecheck, all tests, bench) and confirm green _(Worked All 018: `npm run release:check` runs lint, format, typecheck and tests (no bench: T045 open))_
- [ ] T058 Run `npx tsx scripts/release.ts 0.1.0` in `radio-kit/`, then push the tag (with owner approval for the push) _(open, owner step: tag v0.1.0 (release.ts superseded by release:check, T052); first decide whether 0.1.0 includes "Unreleased" (LAUNCH step 5))_
- [ ] T059 Re-point `WarMachines/package.json` (011 branch) and `WorkedAll/package.json` to `#v0.1.0`, run their CIs (T028, T029, T053, T054), and open the War Machines PR with the Rollback section; merge only when green and approved by the owner _(open, owner step)_

---

## Phase 6: User Story 3 - Shared sign-in, request handling and import protocol (P2)

**Goal**: `auth`, `http`, `imports` parameterised by `ProductIdentity`; War Machines credentials keep working.
**Independent Test**: War Machines' integration and e2e suites unchanged; a key and session from before the switch work after it (quickstart US3).

### Tests for User Story 3 (write first, must fail)

- [X] T060 [P] [US3] Create `radio-kit/test/schema.sql` from `contracts/schema.md` (War Machines' exact table and index definitions for `players, player_aliases, credentials, sessions, registration_allowlist, imports, import_batches, rate_limits, audit_log`), and the CI check `radio-kit/scripts/check-schema-parity.ts`, which fails if any column, constraint or index in `test/schema.sql` differs from `WarMachines/migrations/0001_initial.sql` (fetched at a pinned commit), and add that check as a step in `radio-kit/.github/workflows/ci.yml` _(partly done by Worked All 004 T013: `radio-kit/test/schema.sql` exists, without `audit_log` (research R2 of 004); the CI parity check against War Machines is still to do)_ _(done locally (Worked All 004): `test/schema.sql` for the workers test project)_
- [X] T061 [P] [US3] Copy `WarMachines/apps/worker/test/auth.test.ts` and the auth helpers in `helpers.ts` to `radio-kit/src/auth/auth.test.ts`, parameterised over two identities (War Machines' and a test identity), changing only imports and setup _(done locally by Worked All 004 T012, run over War Machines' identity and policy and a second product's)_
- [X] T062 [P] [US3] Write `radio-kit/src/auth/compat.test.ts`: verifiers computed by the kit with War Machines' identity equal **golden verifiers** captured from War Machines' current code for fixed keys, recovery codes and session tokens (capture script `WarMachines/scripts/characterise-auth.ts`, research R11); `formatAccessKey`/`normalizeAccessKey` round-trip with `WM` and `WA`; a `WA-` key fails verification under War Machines' identity and vice versa (US3 AS1–AS2) _(done locally by Worked All 004 T009/T010: golden values from War Machines at `048f1ea`, `src/auth/__golden__/war-machines.json`)_
- [X] T063 [P] [US3] Write `radio-kit/src/http/http.test.ts` from War Machines' router, body-limit, error-envelope, CSRF and header behaviour (`apps/worker/test/api.test.ts` cases), including `defineErrorCodes` merging kit and product codes with a type-level test that product codes cannot redefine kit codes _(done locally by Worked All 004 T014)_
- [X] T064 [P] [US3] Write `radio-kit/src/imports/imports.test.ts` from `WarMachines/apps/worker/test/imports.test.ts` protocol cases (same batch token twice → applied once; batch out of order; replace-mode finalisation calls the product's removal hook; counters), with a fake `apply()` (US3 AS3)
- [X] T065 [P] [US3] Write `radio-kit/src/auth/identity.test.ts`: `ProductIdentity` validation per data-model ("`productId` `[a-z][a-z0-9-]{2,30}`", "`keyPrefix` 2 uppercase letters", "`sessionCookie` must start `__Host-`", "`backup.extension` starts with `.`"), with no defaults: a missing field is a type error and a runtime error _(done locally by Worked All 004 T011)_

### Implementation for User Story 3

- [X] T066 [US3] Implement `radio-kit/src/auth/identity.ts` (`ProductIdentity` type, `defineProductIdentity()` validator) and `radio-kit/src/auth/identities.md` documenting War Machines' and Worked All's values from contracts/product-identity.md _(done locally by Worked All 004 T017: `identity.ts`, and `identities.ts` instead of `identities.md`, so the tests can pin the values)_
- [X] T067 [US3] Move `WarMachines/packages/shared/src/keys.ts` and `apps/worker/src/auth/{crypto,session,guards}.ts` to `radio-kit/src/auth/`, replacing every literal (`WM`, `war-machines/...\0` domains, `__Host-wm_session`, the `unsalted:` fallback) with `identity` fields; expose `createAuth(identity, env)` per contracts/modules.md (T061, T062, T065 green) _(done locally by Worked All 004 T017, with a per-product `AuthPolicy`: limits, registration rule, Turnstile actions, callsign validation, audit builder; see Worked All ADR-0011)_
- [X] T068 [US3] Move `WarMachines/apps/worker/src/http/*` and the generic part of `packages/shared/src/errors.ts` to `radio-kit/src/http/`; implement `KIT_ERROR_STATUS` (all current codes except `GAME_NOT_OPEN` and `GAME_COMPLETED`) and `defineErrorCodes` (T063 green) _(done locally by Worked All 004 T016; the test-clock header is a parameter of `createApiHandler`)_
- [X] T069 [US3] Extract the batch protocol from `WarMachines/apps/worker/src/routes/imports.ts` into `radio-kit/src/imports/protocol.ts` (`handleImportBatch({db, player, batch, identity, apply})`, `finaliseReplace`), treating `replace_games_json`/`affected_games_json` as opaque scope ids (T064 green)
- [X] T070 [US3] Create `radio-kit/src/{auth,http,imports}/index.ts` per contracts/modules.md; update the CHANGELOG (breaking: none for War Machines given its identity) _(done locally by Worked All 004 T016–T018 for `auth`, `http` and `web`; `imports` waits for Worked All 005)_
- [X] T071 [US3] In `WarMachines/` (branch `011-adopt-radio-kit-v0.2`), add `WarMachines/apps/worker/src/identity.ts` with War Machines' frozen identity (contracts/product-identity.md), switch the Worker to the kit's `auth`/`http`/`imports`, delete the moved files, and keep game codes in `packages/shared/src/errors.ts` via `defineErrorCodes` _(Worked All 017 stage 2 (`7bcc063`), on the one branch `011-adopt-radio-kit`)_
- [X] T072 [US3] In `WarMachines/`, perform the credential-continuity check from quickstart US3 (register `G0TST` on the pre-adoption build, keep the key and cookie, switch builds, then verify login and `/api/v1/auth/me`), then run `npm run test:integration && npm run test:e2e` unchanged; record the evidence in the PR _(superseded by Worked All 017: `apps/worker/test/identity.test.ts` and `auth.test.ts` (byte-identical to War Machines 048f1ea) verify keys and sessions made by the pre-switch code (017 FR-008, SC-004))_
- [ ] T073 [US3] Release `v0.2.0` (`scripts/release.ts`), bump War Machines (PR with Rollback section) and Worked All, and run both CIs _(open, owner step (release and bump))_

**Checkpoint**: US3 complete; Worked All features 004/005 unblocked.

---

## Phase 7: User Story 4 - Shared organiser tooling (P3)

**Goal**: `ops` (setup, deploy, doctor, backup, restore) and `web` plumbing, parameterised; War Machines' behaviour identical.
**Independent Test**: dry-run snapshots identical; a pre-adoption backup restores; Worked All setup touches only its own resources (quickstart US4).

### Tests for User Story 4 (write first, must fail)

- [X] T074 [US4] In `WarMachines/`, add characterisation snapshots before extraction: `WarMachines/scripts/test/characterise-ops.test.ts` capturing `deploy --dry-run` output, the generated `wrangler.jsonc`, manifest JSON shape and the backup header bytes for a fixed input (research R11); commit them to War Machines' 011 branch _(Worked All 017 T006/T007: `characterise-ops.test.ts` with the Wrangler configs and the id/domain rules; no backup header bytes, as the old layout was dropped (D3))_
- [X] T075 [P] [US4] Copy `WarMachines/scripts/test/{unit,integration,ci-checks}.test.ts` to `radio-kit/src/ops/*.test.ts`, parameterised by War Machines' identity, expecting identical output to the T074 snapshots _(superseded: the kit's ops have their own tests (Worked All 008/009), and War Machines' unit, integration and ci-checks suites run against its kit-backed tools (Worked All 017 stage 3))_
- [X] T076 [P] [US4] Write `radio-kit/src/ops/isolation.test.ts`: with two manifests (`.wm/` and `.wa/`) in one fake account, `provision`/`doctor`/`deploy` for one identity never reads, writes or deletes the other's resources, and doctor reports an identity clash when `productId`, `keyPrefix`, `cryptoDomain`, `sessionCookie` or `manifestDir` collide (FR-042, contracts/product-identity.md rule 1) _(Worked All 018 T011 (kit a5d8bee, 28cd824): `src/ops/isolation.test.ts`; identity clashes in `src/auth/identity.test.ts` (kit b5e2a0b))_
- [X] T077 [P] [US4] Write `radio-kit/src/ops/backup-compat.test.ts`: a `.wmbak` produced by the War Machines tooling at `cc0b1c7` (fixture committed) restores with the kit under War Machines' identity; a `.wabak` cannot be restored under War Machines' identity (US4 AS2) _(superseded by difference D3 (owner, 2026-12-04: old `.wmbak` files unsupported); a Worked All backup is refused under War Machines' magic (War Machines `scripts/test/unit.test.ts`))_
- [X] T078 [P] [US4] Copy the web tests covering `router`, `api`, `remembered-key`, `KeyDialog` and `RememberKey` from `WarMachines/apps/web/src/web.test.tsx` to `radio-kit/src/web/web.test.tsx`, parameterised by `webStoragePrefix` _(done locally by Worked All 004 T015)_

### Implementation for User Story 4

- [X] T079 [US4] Move `WarMachines/scripts/lib/*.ts` (except `geo.ts` and `qso-sources.ts`, which are product-specific) to `radio-kit/src/ops/lib/`, replacing product literals (`.wm`, `war-machines`, `.wmbak`, backup crypto strings) with `ProductIdentity` and an `OpsProductConfig { identity, migrationsDir, wranglerTemplate, productChecks? }` _(note from Worked All 003 T012: `radio-kit/src/ops/d1-binding.ts` (`openD1`, prepared statements via `getPlatformProxy`, local or remote) now exists; War Machines' literal-SQL `d1.ts` should move onto it rather than be copied)_ _(done differently: the kit's `ops` library (Worked All 008/009) with War Machines' adapters in `scripts/lib/` (Worked All 017 stage 3, `20d0e82`))_
- [X] T080 [US4] Move the entry logic of `WarMachines/scripts/{setup,deploy,doctor,backup,restore,check-migrations,check-portability}.ts` into `radio-kit/src/ops/{setup,deploy,doctor,backup,restore,check-migrations,check-portability}.ts` as `run*(config, argv)` functions; implement the "refuse to deploy if the identity differs from the manifest" rule (contracts/product-identity.md rule 3) (T075–T077 green) _(done differently: the kit's `ops` library (008/009) with product adapters (017); the identity rule by Worked All 018 (installation guards in both products' setup, deploy and doctor))_
- [X] T081 [US4] Move `WarMachines/apps/web/src/lib/{router.tsx,api.ts,remembered-key.ts}`, `components/{KeyDialog,RememberKey}.tsx` and the parser-worker plumbing from `features/upload/parser.worker.ts` to `radio-kit/src/web/`, with no CSS and product names from props or identity (T078 green) _(web plumbing done locally by Worked All 004 T018, with an optional password-manager form in `KeyDialog`; the parser-worker plumbing waits for Worked All 005)_
- [X] T082 [US4] In `WarMachines/` (branch `011-adopt-radio-kit-v0.3`), replace `scripts/{setup,deploy,doctor,backup,restore,check-migrations,check-portability}.ts` with thin wrappers calling the kit with War Machines' config, switch the web imports, delete the moved files, and verify the T074 snapshots are unchanged _(Worked All 017 stage 3 (`20d0e82`); the ops snapshots are unchanged except the account line recaptured for D15)_
- [ ] T083 [US4] In `WarMachines/`, run the quickstart US4 drill: a backup **before** the bump restores to a copy **after** it; `deploy:dry-run` output is identical; `doctor` is green; record the evidence in `WarMachines/specs/011-adopt-radio-kit/evidence.md` and the PR with a Rollback section _(open, owner step: after the tag (backups before the switch are unsupported by decision, 017 D3))_
- [ ] T084 [US4] Release `v0.3.0` with `radio-kit/scripts/release.ts`, bump `WarMachines/package.json` and `WorkedAll/package.json`, and run both CIs _(open, owner step)_

**Checkpoint**: all stories complete.

---

## Phase 8: Polish & cross-cutting

- [X] T085 [P] Verify SC-002: `radio-kit/scripts/check-no-duplicates.ts` scans `WarMachines/` and `WorkedAll/` for the kit's extracted function names and file names outside `node_modules` and fails on any copy _(Worked All 018 T014–T016 (kit ad4b4f4): `check:no-duplicates` in both products; names and bodies compared, no copies found)_
- [X] T086 [P] Update `WarMachines/docs/ARCHITECTURE.md` (repository layout, kit dependency) and add `WarMachines/docs/decisions/0019-adopt-radio-kit.md` _(Worked All 017 (War Machines cad174b): ARCHITECTURE.md, and the ADR numbered 0020-adopt-radio-kit)_
- [X] T087 [P] Update `WorkedAll/WORKED_ALL_SPEC.md` §3 with the final module list, and add `WorkedAll/docs/decisions/0001-radio-kit-dependency.md` _(Worked All 018: WORKED_ALL_SPEC §3 module table and pinning text; `docs/decisions/0001-radio-kit-dependency.md`)_
- [ ] T088 Run the release drill (quickstart US5) with `radio-kit/scripts/release.ts`: a one-line kit fix → `v0.3.1` → bump both products → both CIs green (SC-005); then point `WorkedAll/package.json` at a fork URL (`github:<fork>/radio-kit#v0.3.1`) on a scratch branch and confirm its CI passes (SC-006) _(open, owner step: needs tags and pushes)_
- [ ] T089 Run every scenario in `WorkedAll/specs/001-radio-kit-foundations/quickstart.md` and tick SC-001 … SC-007 in the spec's checklist with links to the evidence, and fill 001's rows in `WorkedAll/docs/TRACEABILITY.md` (requirement → test files) _(open, blocked: the quickstart scenarios need the released kit. 001's traceability rows were updated by Worked All 018)_
- [ ] T090 Production adoption: with the owner's authorisation, deploy War Machines on the kit; record evidence in `WarMachines/specs/011-adopt-radio-kit/evidence.md`; compare player counts, scores and leaderboards before and after (SC-007) _(open, owner step)_

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (T001–T010)** → **Foundational (T011–T013)** → stories.
- **US1 (T014–T029)** and **US2 (T030–T047)** are independent of each other (different modules) and can run in parallel after Foundational.
- **US5 (T048–T054)** can run in parallel with US1/US2, and must finish before **Release v0.1.0 (T055–T059)**.
- **US3 (T060–T073)** needs v0.1.0 (it uses `ham`).
- **US4 (T074–T084)** needs v0.2.0 (ops/web use `auth`/`http` types).
- **Polish (T085–T090)** after US4.

### External gates

- T001 (create repo), T056 (country-file terms), and the pushes and production deploys in T058, T059, T073, T084, T090 need the **owner's** explicit approval.
- War Machines PRs (T028/T059, T072/T073, T083/T084) follow War Machines' constitution: its own spec (T026), a Rollback section, and green CI.

### Cross-feature

- Worked All **002** (rules engine) can start once **v0.1.0** exists (or against `npm link` during T030–T047). Its merge to `main` is blocked by the pin check until the tag exists.

## Parallel Examples

```text
# After T013: run US1 and US2 tests in parallel
T014, T015, T016, T018   (adif/ham tests)      ‖   T030–T036 (dxcc tests)

# US2 implementation fan-out once T037/T038 exist
T040 wpx.ts  ‖  T042 diff.ts  ‖  (T039 lookup.ts → T041 compile.ts → T043 update.ts)

# US3 tests
T060 schema  ‖  T061 auth  ‖  T062 compat  ‖  T063 http  ‖  T064 imports  ‖  T065 identity
```

## Implementation Strategy

1. **MVP = v0.1.0** (US1 + US2 + US5): unblocks Worked All's engine (002) and reference data (003), and proves the extraction model on the lowest-risk code.
2. **v0.2.0** (US3) only after War Machines has run v0.1 in production without incident.
3. **v0.3.0** (US4) last, because it touches live deployment tooling; adopt in a quiet week, never near a month-end game finalisation (War Machines' grace period).
4. At every stage War Machines can roll back by reverting one dependency bump, with no data migration.
