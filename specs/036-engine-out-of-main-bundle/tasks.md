# Tasks: Rules engine out of the main bundle

**Input**: Design documents from `specs/036-engine-out-of-main-bundle/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/engine-entries.md,
contracts/build-guard.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists.

**Working copy**: the worktree `L:/Projects/Radio/SDARC/WorkedAll-036`, branch
`036-engine-out-of-main-bundle`. On Windows, run the Workers vitest pool from an upper-case drive
path (`cd L:/Projects/...`).

**Sizes**: gzipped, as `scripts/check-bundle.ts` measures them. The "main chunk" is the
`<script type="module" src>` in `apps/web/dist/index.html`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 lighter first visit, US2 engine pages still work, US3 it stays light

## Phase 1: Setup

**Purpose**: let build-time code in `apps/web/tooling/` be type-checked, linted and tested.

- [X] T001 Add `"tooling"` to `include` in `apps/web/tsconfig.json` (now `["src", "vite.config.ts"]`). (Done: the folder is `apps/web/tooling/`, because `.gitignore` ignores every `build/`. ESLint already lints all `.ts` with Node globals, which suits build code, so `eslint.config.*` is unchanged.) Then run `npm run typecheck` and `npm run lint`.
- [X] T002 In `vitest.config.ts`, add a Node-environment project named `web-build` that includes `apps/web/tooling/**/*.test.ts`, next to the `web` (jsdom) project. Check that `npx vitest run --project web-build` reports "no test files" without erroring.

---

## Phase 2: Foundational

**Purpose**: record the starting point that every story is measured against (FR-010).

- [X] T003 Run `npm run build` on the branch as it is and write the main chunk's size and the largest chunk's name and size into `specs/036-engine-out-of-main-bundle/research.md` under "Measured outcome", in a "Before (branch)" column. Expected: about 150.0 KB, with the main chunk the largest.

**Checkpoint**: baseline recorded.

---

## Phase 3: User Story 1 - A first visit is lighter (Priority: P1) 🎯 MVP

**Goal**: the main chunk no longer carries the engine. First pages load only the main chunk.

**Independent Test**:
- `npm run build` shows the main chunk at most 110 KB;
- `npx playwright test tests/e2e/first-page-weight.spec.ts` passes on desktop and phone.

### Tests for User Story 1

- [X] T004 [P] [US1] Write `packages/rules-engine/test/letters-entry.test.ts`:
  - `charValue` and `letterValue` imported from `@worked-all/rules-engine/letters` are the same functions (`toBe`) as those from `@worked-all/rules-engine`;
  - `charValue('Q', lv)` gives the same value through both entries for a small `LetterValues` fixture.
  It must fail: the entry doesn't exist yet.
- [X] T005 [P] [US1] Write `tests/e2e/first-page-weight.spec.ts` (contracts/build-guard.md, table):
  - Set up a letter-value contest with one entrant who has contacts, following `tests/e2e/callsign-tiles.spec.ts`'s `beforeAll` (`cli`, `registerViaUi`, `useClock`, the Scrabble template with `secretBonuses` removed).
  - Read the main chunk's file name from the page's `<script type="module" src>`.
  - Record every request whose URL ends in `.js` from a fresh context, then open in turn: `/`, the contest page, its leaderboard, the entrant's page and, signed in, My Contacts.
  - Assert that the only script requested is the main chunk.
  - Then open the contest's Results tab and assert the scripts are the main chunk plus one Results chunk.
  - On failure, list the unexpected file names.
  Also fetch the main chunk, gzip it in the test (`node:zlib`) and assert it is at most 110 KB.
  Today the engine sits *inside* the main chunk, so the script list already passes. The size check
  is what must fail before T007.

### Implementation for User Story 1

- [X] T006 [US1] Create `packages/rules-engine/src/letters.ts`, which only re-exports `charValue`, `letterValue` and `type LetterValueResult` from `./points/letter-values.js`, and `type LetterValues` from `./schema/types.js` (contracts/engine-entries.md). Add `"./letters": "./src/letters.ts"` to `exports` in `packages/rules-engine/package.json`, keeping `".": "./src/index.ts"`. T004 passes.
- [X] T007 [US1] In `apps/web/src/frame/CallsignTiles.tsx`, import `charValue` and `type LetterValues` from `@worked-all/rules-engine/letters` instead of `@worked-all/rules-engine`. Check that no other file in the main chunk imports a value from the root entry: list the web sources in a source-map build, as in research R1. Run `npm run build`: the main chunk is at most 110 KB (109.0 KB in the experiment).
- [X] T008 [US1] Update `scripts/check-bundle.ts` (contracts/build-guard.md):
  - read the main chunk's name from `apps/web/dist/index.html`;
  - print `Main chunk: <file>, <n> KB gzipped`;
  - say which chunk is the largest in the OK and over-budget lines;
  - fail with a clear message if `index.html` has no module script.
  Keep `LIMIT_KB = 200` and the exit codes.
- [X] T009 [US1] Run T005 on both Playwright projects; it passes. Run `tests/e2e/callsign-tiles.spec.ts` too: tiles and letter values are unchanged (FR-005).

**Checkpoint**: US1 complete. The main chunk is light and first pages load only it.

---

## Phase 4: User Story 2 - Pages that need the engine still work (Priority: P1)

**Goal**: engine pages load and behave exactly as before. A chunk that fails to load never leaves a
blank screen (FR-004, FR-006).

**Independent Test**:
- the full suite and the engine-page e2e journeys pass unchanged;
- a lazy chunk routed to 404 leads to one reload and then the error state with **Reload**.

### Tests for User Story 2

- [X] T010 [P] [US2] Write `apps/web/src/lib/reload-once.test.ts` for `installReloadOnce({ win, storage, now })` (data-model.md, "Reload-once marker"):
  - a `vite:preloadError` event calls `preventDefault()`, sets `sessionStorage["wa.reloadedForUpdate"]` to `now()` and calls `location.reload()`;
  - a second failure within 60 s of the stored time doesn't reload and returns control (no `preventDefault`), so the error reaches the boundary;
  - after 60 s it reloads again.
  It must fail: the module doesn't exist.
- [X] T011 [P] [US2] Write `apps/web/src/frame/lazy-boundary.test.tsx`:
  - a child that throws a chunk-load error (`TypeError: Failed to fetch dynamically imported module`) inside `<LazyBoundary>` shows the site's error summary: "This page didn't load. It may have been updated.", plus a **Reload** button that calls `location.reload()`;
  - the message is in a `role="alert"` region and the button is reachable by keyboard;
  - a child that throws any other error re-throws it rather than hiding it.
  It must fail.
- [X] T012 [P] [US2] Extend `tests/e2e/first-page-weight.spec.ts` with a failing case:
  - route the Playground page's chunk (any request matching `/assets/Playground-*.js`) to a 404 and open `/playground`;
  - expect the error text and a **Reload** button (after the one automatic reload);
  - run axe at 320 and 1280 px with no serious findings (constitution IX).

### Implementation for User Story 2

- [X] T013 [US2] Create `apps/web/src/lib/reload-once.ts` exporting `installReloadOnce` (T010). Call it once in `apps/web/src/main.tsx` before rendering. The key is `"wa.reloadedForUpdate"` and the window is 60 s.
- [X] T014 [US2] Create `apps/web/src/frame/LazyBoundary.tsx`:
  - a class error boundary that catches only chunk-load errors (message matches `Failed to fetch dynamically imported module`, `Importing a module script failed` or `error loading dynamically imported module`);
  - it renders `ErrorSummary` from `apps/web/src/frame/forms.tsx` with the text from T011 and a **Reload** button;
  - other errors are re-thrown.
  T011 passes.
- [X] T015 [US2] Wrap every route-level `<Suspense>` in `apps/web/src/App.tsx` (15 of them) and the one in `apps/web/src/pages/Contest.tsx` in `<LazyBoundary>`. Prefer a small `LazyRoute` helper in `LazyBoundary.tsx` (`LazyBoundary` + `Suspense` with the given fallback) over repeating both. Keep every existing fallback text as it is. T012 passes.
- [X] T016 [US2] Parity (FR-004, SC-003), with no expectation changed:
  - `npm test`, including the engine's golden historical schemes and the parity tests;
  - the e2e journeys for the engine pages: `playground.spec.ts`, `upload.spec.ts`, `secret-bonuses.spec.ts`, `wrapped.spec.ts`, `organiser.spec.ts`, `amend.spec.ts`, `bingo.spec.ts`.
  Record anything that needed a change; none is expected.

**Checkpoint**: US2 complete. Engine pages are unchanged and lazy-load failures are handled.

---

## Phase 5: User Story 3 - It stays light (Priority: P2)

**Goal**: a change that pulls engine code back into the main chunk fails the build and names the
files (FR-007, SC-004).

**Independent Test**: point `CallsignTiles` back at the root entry and use `compileContest`.
`npm run build` fails, naming `compile/compile.ts`.

### Tests for User Story 3

- [X] T017 [P] [US3] Write `apps/web/tooling/main-chunk-guard.test.ts` for `engineModulesIn(modules)` (contracts/build-guard.md):
  - POSIX and Windows absolute ids under `packages/rules-engine/src/` are reduced to `compile/compile.ts`-style paths with forward slashes;
  - `points/letter-values.ts` and `validate/issues.ts` are allowed;
  - modules with `renderedLength: 0` are ignored;
  - non-engine modules are ignored;
  - the result is sorted.
  Also cover the error message builder: at most 20 names, then "and N more", and it mentions `@worked-all/rules-engine/letters` and ADR-0039.
  It must fail.

### Implementation for User Story 3

- [X] T018 [US3] Create `apps/web/tooling/main-chunk-guard.ts` exporting `MAIN_CHUNK_ENGINE_ALLOWED`, `engineModulesIn`, the message builder, and `mainChunkGuard()`. The plugin has `name: 'main-chunk-guard'` and `apply: 'build'`. Its `generateBundle` checks each chunk with `isEntry` and calls `this.error(message)` when the list isn't empty. T017 passes.
- [X] T019 [US3] Register `mainChunkGuard()` in `plugins` in `apps/web/vite.config.ts`, after `react()` and `flags()`. `npm run build` passes.
- [X] T020 [US3] Prove the guard (quickstart step 2):
  - temporarily import `compileContest` from `@worked-all/rules-engine` in `CallsignTiles.tsx` and use it;
  - `npm run build` fails with "The main chunk carries rules engine code: …", naming `compile/compile.ts`;
  - revert, and paste the message into the ADR (T022).

**Checkpoint**: all stories complete.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T021 Rebase `036-engine-out-of-main-bundle` on `main` once PRs #48 (ADR-0038) and #49 (035, radio-kit v0.11.1) are merged, and resolve `Account.tsx` (035 adds a lazy `Suspense` there: wrap it in `LazyRoute` too). Re-run `npm run build`. Write the "After" numbers (main chunk, largest chunk, the engine chunks) into `research.md` "Measured outcome" and into the plan's Summary.
- [ ] T022 [P] Write `docs/decisions/0039-engine-out-of-main-chunk.md`, following the ADR-0037 format. Cover:
  - context: R1's cause and the before/after sizes;
  - the decision: the `./letters` entry, the guard, the main-chunk report and the lazy-load handling;
  - consequences;
  - alternatives: `sideEffects: false`, copying `charValue`, lazy tiles, an ESLint rule.
  Leave the 200 KB limit to ADR-0038, and say the owner may set a main-chunk limit.
- [ ] T023 [P] Add 036 rows to `docs/TRACEABILITY.md` mapping FR-001–FR-010 and SC-001–SC-005 to:
  - `letters-entry.test.ts` and `main-chunk-guard.test.ts`;
  - `reload-once.test.ts` and `lazy-boundary.test.tsx`;
  - `first-page-weight.spec.ts`, `callsign-tiles.spec.ts`;
  - the build guard and the parity suites.
- [X] T024 [P] In `apps/web/src/frame/CallsignTiles.tsx`, add a one-line comment above the import: it uses the narrow entry so the tiles don't pull the engine into the main chunk (ADR-0039).
- [ ] T025 Run every check: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build` (memory: run build before push), and the whole e2e suite `npx playwright test`. Don't run another build or test at the same time, because the phone timing tests are sensitive to load. Mark the spec's checklist and this file.
- [ ] T026 Walk through `specs/036-engine-out-of-main-bundle/quickstart.md` steps 1–6.
- [ ] T027 **Ask the owner** before pushing and opening the PR. In the PR, report the measured sizes and ask whether to change the build's limit or add a main-chunk limit (FR-010, US3 scenario 2). Don't change the limit without that decision.

---

## Dependencies & Execution Order

- **Setup (T001–T002)** comes first. It blocks T017–T018 (the tooling folder's tests and code).
- **Foundational (T003)**: the baseline must be measured before T007 changes the import.
- **US1 (T004–T009)** is the MVP and depends on T003.
- **US2 (T010–T016)** is independent of US1's code and can be built alongside it. T012 extends
  US1's e2e file (T005), so write it after T005.
- **US3 (T017–T020)** depends on T007: the guard must pass on a clean main chunk before it can be
  registered (T019).
- **Polish (T021–T027)** comes after all stories. T021 waits on PRs #48 and #49 merging.

## Parallel Opportunities

- T004 and T005 (engine test and e2e spec, different files).
- T010, T011 and T017 (three independent unit test files), once T001–T002 are done.
- T022, T023 and T024 (ADR, traceability, comment).

```text
# US1 tests together:
T004 packages/rules-engine/test/letters-entry.test.ts
T005 tests/e2e/first-page-weight.spec.ts

# US2 + US3 unit tests together:
T010 apps/web/src/lib/reload-once.test.ts
T011 apps/web/src/frame/lazy-boundary.test.tsx
T017 apps/web/tooling/main-chunk-guard.test.ts
```

## Implementation Strategy

1. **MVP (US1)**: T001–T009. This takes the main chunk from about 150 KB to about 109 KB. It's
   shippable on its own, though without the guard.
2. **US3 next** (T017–T020) in the same PR, so the saving can't erode right after landing.
3. **US2** (T010–T016) fixes a blank-screen gap that exists today, and runs the parity checks.
4. **Polish**: rebase onto 035 and ADR-0038, measure, write the ADR, then ask the owner.
