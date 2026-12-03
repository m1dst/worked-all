---
description: "Task list for 010 Rules Playground"
---

# Tasks: Rules Playground

**Input**: Design documents from `specs/010-rules-playground/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (constitution VIII). Each implementation task names the test
task it turns green.

**Paths**: relative to the Worked All repository root. No radio-kit change is planned.

**Never**:
- send logs, contacts, supplied values or typed members in any request (FR-017);
- add a write to the site (FR-018);
- execute a document (FR-019);
- offer draft contests (FR-001);
- commit anything under `data/private/` or a real `cty.dat`.

**Story order**: Foundation → US2 core (the risk) → US1 → US2 UI → US3 → US4 → US5 → US6 → Polish.
The scoring core comes first because every result shown depends on its golden parity.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Wire the tests and scripts:
  - **`package.json`:** add `"playground": "tsx scripts/playground.ts"`.
  - **`vitest.config.ts`:**
    - add `scripts/playground/**/*.node.test.ts` to `admin-node`;
    - add `apps/web/bench/**/*.bench-test.ts` to `bench-node`.
  - **`scripts/tsconfig.json`:** include `playground/*.ts` (tests excluded).

  Confirm `data/private/` is git-ignored (`git check-ignore`).

---

## Phase 2: Foundational (blocks every story)

- [X] T002 [P] Move `lineDiff` from `scripts/admin/amend.ts` to `packages/rules-engine/src/rules-text/diff.ts` (exported as `lineDiff` from the package index) with `packages/rules-engine/test/unit/line-diff.test.ts`:
  - the removals-first tie-break (008);
  - equal inputs give only `' '` lines;
  - empty inputs.

  `scripts/admin/amend.ts` imports it from the package. `scripts/admin/amend.test.ts` stays green.
- [X] T003 [P] Move `moveContest` and `moveDate` from `scripts/admin/contest-new.ts` to `packages/rules-engine/src/schema/move.ts` (exported) with `packages/rules-engine/test/unit/move-contest.test.ts`:
  - the year shift of every date-time string;
  - 29 February clamping;
  - id and title.

  `contest-new.ts` imports them. `scripts/admin/contest-new.test.ts` stays green.
- [X] T004 [P] Extract the pure `rankScores` from `apps/worker/src/public/boards.ts` into `apps/worker/src/public/rank.ts`, and the pure `reduceAll` from `apps/worker/src/scoring/finish.ts` into `apps/worker/src/scoring/reduce-all.ts`. Neither module may import D1, cache or store modules. Re-export them from the old modules, so callers are unchanged.

  Add `apps/worker/test/pure-modules.test.ts`: the two modules' import lists hold only `@worked-all/*`, `@sdarc/radio-kit/ham` and each other (a source scan). The existing scoring, standings and preview tests stay green.
- [X] T005 [P] Write `apps/worker/test/playground-endpoints.test.ts`:
  - **`GET /playground`:**
    - `country` is `null` before a file, then the latest version;
    - `lists` holds every list's current version, with names and versions only and no entries;
    - `contests` holds published to final and never draft;
    - at most 3 queries (a counting DB);
    - a second call is served from the cache, until a list version changes.
  - **`GET /contests/:id/document`:**
    - the rules JSON for an open contest;
    - `404 NOT_FOUND` with the same message for a draft and an unknown id;
    - one query;
    - the cache follows the rules hash.
  - **Both:** the security headers; no `Set-Cookie`.
- [X] T006 Implement `apps/worker/src/http/routes/playground.ts` (`registerPlaygroundRoutes`, with the cached bodies through 006's `serve()`) and register it in `apps/worker/src/http/app.ts` (T005 green).

---

## Phase 3: User Story 2, part 1 - The scoring core (P1) 🎯 risk first

**Goal**: `scorePlayground` equals the engine's golden results for every preset (FR-006, SC-001).

**Independent test**: every preset's fixture logs and entrants scored by the core equal `expected.json`.

- [X] T007 [P] [US2] Write `apps/web/src/playground/score.test.ts` (jsdom `web` project). For every preset with `contests/presets/__fixtures__/<id>/expected.json`:
  - **The input:**
    - build the logs from its `log-*.adi` files and `entrants.json` (callsign, group);
    - build the lists from its `lists/` folder;
    - parse the synthetic `cty-test.dat` with radio-kit `parseCountryFile`.
  - **Checks:**
    - `scorePlayground` gives the same board totals, credits, entities, breakdowns and `reachedAt`;
    - the same awards;
    - the same standings order as `expected.json`.
  - **Also:**
    - two logs with the same callsign are merged into one entrant, with a note;
    - contacts outside the period are summarised as a reason count, not listed;
    - contacts missing a custom field are listed in `needsValue`, and a supplied value counts them;
    - `datesMovedBy` shifts the draft's period by whole years and leaves contacts unchanged;
    - `explain(callsign, fingerprint)` returns `explainQso`'s text per board;
    - a log's aliases: contacts made as an alias count, and contacts made as any other station are counted under the "not this station" reason;
    - declarations: changing a log's power declaration in a 2015-style draft moves the entrant between the power boards;
    - the rules page (SC-001): for every fixture with `rules.expected.md`, the playground's rules-page function (`renderRules` then `rulesViewToMarkdown`, through the same module the page uses) equals it exactly;
    - an invalid document throws before parsing any log;
    - the result is plain data (`structuredClone` succeeds).
- [X] T008 [P] [US2] Write `apps/worker/test/playground-parity.test.ts` (workerd): run the WAE 2027 and WAM 2022 cases of T007 through the same core inside workerd, with the same results (constitution IV: platform-independent).
- [X] T009 [US2] Implement `apps/web/src/playground/score.ts`, following research R2. It reuses:
  - from 005: `couldCount`, `windowOf` and the station resolution;
  - from 006: `rankScores` (T004);
  - `reduceAll` (T004);
  - from the engine: `allocateAwards`, `explainAwards`, `explainQso`;
  - `moveContest` (T003) for date fitting.

  T007 and T008 green.
- [X] T010 [P] [US2] Write `apps/web/src/playground/run.test.ts`:
  - `runPlayground` posts the logs' bytes to a worker (a fake `Worker` in jsdom) and never to `fetch` (a spy that fails the test);
  - progress messages reach the callback at most once a second, plus the end;
  - `cancel()` terminates the worker, and a later run starts a new one;
  - without `Worker`, it runs in-thread through a dynamic import (as 005's `run-preview.ts`).
- [X] T011 [US2] Implement `apps/web/src/playground/playground.worker.ts` and `apps/web/src/playground/run.ts` (T010 green).

---

## Phase 4: User Story 1 - Write a rules document and see what it means (P1)

**Goal**: start from a preset, contest, file or blank; live validation located in the text; the rules page.

**Independent test**: each preset loads valid with its golden rules text; a seeded mistake shows at its location.

- [X] T012 [P] [US1] Write `apps/web/src/playground/locate.test.ts`:
  - `locate(text, pointer)` returns the start and end offsets of the value at every path in every preset (checked by slicing and `JSON.parse` of the slice equalling the value at that pointer);
  - it handles escaped `~0`/`~1` keys, arrays, and pointers to missing members (the nearest parent);
  - `parseError(text)` turns `JSON.parse` errors into a line and column for a missing comma, a trailing comma and an unterminated string;
  - it works on text with `\r\n` line endings.
- [X] T013 [US1] Implement `apps/web/src/playground/locate.ts` (T012 green).
- [X] T014 [P] [US1] Write `apps/web/src/playground/sources.test.ts`:
  - `presets()` lists all 13 presets by title and year, without loading their text;
  - `presetText(id)` loads one;
  - `sampleLogs(id)` returns a fixture's logs and entrants, or none;
  - `contestDocument(id)` calls `GET /contests/:id/document`;
  - `readDocumentFile(file)` refuses files over 256 KB with the engine's limit message.
- [X] T015 [US1] Implement `apps/web/src/playground/sources.ts`, with `import.meta.glob('../../../../contests/presets/*.json', { query: '?raw' })` and the fixtures glob (T014 green).
- [X] T016 [P] [US1] Write `apps/web/src/pages/playground.test.tsx` (jsdom), for the draft region:
  - **Starting:**
    - the route renders lazily inside the frame, with the heading "Rules playground";
    - "Start from" a preset gives "✓ Valid" and the rules view (006's `RulesView`) with the preset's title;
    - replacing a changed draft asks first.
  - **Errors:**
    - deleting a leaderboard an award uses gives "✗ 1 error";
    - its issue button reads "Line N · /awards/… · …", and activating it sets the textarea's selection to the located range and focuses it;
    - the rules view keeps the last valid version, with the out-of-date notice;
    - malformed JSON gives the line and column.
  - **Limits:** a newer `schema` gives "this document needs a newer Worked All"; over 256 KB is refused.
  - **Never executed (FR-019):**
    - a document whose prose holds `<img src=x onerror=…>` and `<script>` text is shown as literal text (no element created);
    - a source scan finds no `eval`, `new Function` or `dangerouslySetInnerHTML` in `apps/web/src/playground/` or `Playground.tsx`.
  - **Accessibility:** the status is in an `aria-live` region, and severity is text (no colour-only state).
  - **The editor:** Tab inserts two spaces; Escape then Tab leaves it.
- [X] T017 [US1] Implement `apps/web/src/pages/Playground.tsx` (lazy route in `apps/web/src/App.tsx`, with links from Help and the footer) and `apps/web/src/playground/{Editor,Issues}.tsx` with the debounced validation (250 ms) and `lastValid` (T016 green).

---

## Phase 5: User Story 2, part 2 - Score logs in the page (P1)

**Goal**: add logs and samples, see standings, awards, breakdowns and explanations; re-score on change.

**Independent test**: the sample logs reproduce `expected.json` in the page; an edit re-scores without re-adding.

- [X] T018 [P] [US2] Write `apps/web/src/playground/refdata.test.ts`:
  - `playgroundRefData()` reads `GET /playground`, then the country table at that version (cached for the page), shipped lists from `@worked-all/refdata`, and synced lists from `GET /refdata/lists/…` only when `/auth/me` says signed in;
  - signed out, the synced lists are reported as unavailable;
  - `typedList('members', text)` parses `CALL` or `CALL GROUP` lines into a `ListSnapshot`, and reports invalid callsigns by line;
  - locally (`local: true`), synced lists are always typed;
  - a second `GET /playground` reporting a newer country version doesn't change the table the page is using until it reloads (spec edge case).
- [X] T019 [US2] Implement `apps/web/src/playground/refdata.ts` (T018 green).
- [X] T020 [P] [US2] Extend `apps/web/src/pages/playground.test.tsx`, for logs and results:
  - **Adding logs:**
    - "Add sample logs" for WAE 2027 adds three logs with their callsigns;
    - adding an ADIF file prefills the callsign from `STATION_CALLSIGN`;
    - an invalid callsign blocks scoring with a message;
    - "Also operated as" suggests the file's other station callsigns, and adding one counts its contacts;
    - a 2015-style draft shows a power picker per log, and changing it moves the entrant between boards.
  - **Results:**
    - the banner shows the country-file and list versions used (FR-009);
    - standings per board equal `expected.json`, as do the awards;
    - an entrant's panel shows each board's scores, credits, and reasons with counts;
    - "Explain a contact" shows the engine's text.
  - **Running:**
    - editing the draft re-scores without re-adding;
    - a progress bar with text, and "Cancel" stops a run;
    - "Fit the dates to these logs" appears when no contact is in the period, and the banner says "dates moved by N years".
  - **The rest:**
    - custom values entered for "needs a value" contacts count them;
    - over 50 logs or 100,000 contacts shows the season advice.
- [X] T021 [US2] Implement `apps/web/src/playground/{Logs,Results}.tsx` and their state hooks (T020 green).

---

## Phase 6: User Story 3 - Compare with another version (P2)

- [X] T022 [P] [US3] Write `apps/web/src/playground/compare.test.ts`:
  - **Rows:**
    - `compare(draftResult, baselineResult)` joins per board by callsign, with both totals, both ranks and the change;
    - rows are sorted by the draft's rank;
    - entrants missing on one side get `null`;
    - boards only in one version are `added` or `removed`.
  - **Rules text:** `rulesDiff(viewA, viewB)` uses `lineDiff` over `rulesViewToMarkdown`.
  - **End to end:** scoring WAE 2027 and a copy with `countOncePer` changed gives totals equal to scoring each alone.

  Then extend `playground.test.tsx`: "Compare with… the loaded version" shows the table with `▲`/`▼`/`=` and words, and the rules diff with `+ added` / `− removed` prefixes.
- [X] T023 [US3] Implement `apps/web/src/playground/compare.ts` and `Compare.tsx` (T022 green).

---

## Phase 7: User Story 4 - Keep, share and hand over (P2)

- [X] T024 [P] [US4] Write `apps/web/src/playground/share.test.ts` and `storage.test.ts`:
  - **Share links:**
    - `shareLink(text)` makes `#d=…` and `openShareLink` round-trips it for every preset;
    - presets give links under 2,500 characters;
    - over 8,000 characters is refused with the "download instead" message;
    - a tampered payload (bad base64, bad deflate, bad JSON) gives an invalid draft with the reason, never an exception.
  - **Storage:**
    - `saveDraft` and `loadDraft` round-trip `{ v: 1, text, source }`;
    - logs are never in what's stored;
    - storage that throws makes them no-ops, with `storageAvailable` false.

  Then extend `playground.test.tsx`:
  - reloading restores the draft, and "Discard draft" clears it;
  - "Download" gives `<id>.json` with two-space indentation, and warns for an invalid draft;
  - opening `/playground#d=…` loads the shared draft.

  Also write `scripts/admin/playground-handover.test.ts` (worker project): the download function's output for WAE 2027 with one change passes `contest check` unchanged (FR-015).
- [X] T025 [US4] Implement `apps/web/src/playground/{share,storage}.ts` and the actions (T024 green).

---

## Phase 8: User Story 5 - On the organiser's computer (P2)

- [X] T026 [P] [US5] Write `scripts/playground/server.node.test.ts`, calling the server's request handler directly:
  - **Requests:**
    - a `Host` other than `127.0.0.1:<port>` or `localhost:<port>` gets 421;
    - a `PUT` without a same-origin `Origin` gets 403;
    - `GET /api/v1/playground` returns `local: true` and `synthetic` true without `.cache/cty.dat` (a temporary root), false with a file;
    - `GET /api/v1/refdata/country/:version` returns the compiled table.
  - **Drafts:**
    - `GET /api/v1/playground/drafts` lists only `*.json` directly in `data/private/contests/`;
    - names outside `^[a-z0-9-]{1,64}\.json$` (`../x.json`, `x.js`) get 400;
    - a `PUT` writes the file there, refuses over 256 KB, and refuses when `isPrivatePath` says the folder isn't ignored (a temporary git repository without the ignore rule).
  - **Files:** other paths serve `apps/web/dist` files, with `index.html` for `/playground`, and 404 JSON for unknown `/api/` paths.

  Also: `main(['--no-open', '--port', '0'])` starts and listens on 127.0.0.1 only (the server address).
- [X] T027 [US5] Implement `scripts/playground/server.ts` and `scripts/playground.ts` (with `isMain`, port fallback, a rebuild when `apps/web/dist` is stale, and the browser opener). Add the opener's `process.platform` branch to `scripts/ops/cross-platform.ts` `ALLOWED`, with its reason. Extend `playground.test.tsx`: with `local: true`, the page shows "On this computer", the drafts menu, "Save to this computer", and the synthetic banner when `synthetic` is set (T026 green).

---

## Phase 9: User Story 6 - Members, signed out (P3)

- [X] T028 [US6] Extend `playground.test.tsx` for signed out and signed in:
  - **Signed out:** a WAM 2022 draft shows "The members list needs you to sign in; or type playground members", and typed members make the sample logs score as `expected.json`.
  - **Signed in:** the synced lists are fetched, and the typed box isn't shown.
  - **No request leaks:** across the whole session, no request body or URL contains a log's text, a log callsign or a typed member (a fetch spy; the jsdom half of SC-005).

  Implement anything missing in `Logs.tsx` and `refdata.ts`.

---

## Phase 10: Polish & cross-cutting

- [X] T029 [P] Write `tests/e2e/playground.spec.ts` (desktop and phone):
  - **The flow:**
    - from a preset, a seeded mistake, the error jump, the fix;
    - the sample logs' standings, an explanation, the comparison;
    - a share link opened in a new page.
  - **Download and hand-over:** the downloaded file passes `npm run admin -- contest check` (the `cli` helper).
  - **Checks:**
    - keyboard only for US1–US4;
    - axe in both themes;
    - request interception: no request carries the logs' text or callsigns, and nothing but GETs (SC-005, FR-018);
    - an edit updates the status within 1 s (SC-003).
- [X] T030 [P] Write `apps/web/bench/playground.bench-test.ts`: 5 synthetic logs totalling 20,000 contacts against WAE 2027 (three boards), timed in Node, under 5 s. Record the result and the phone estimate (005's factor) in `docs/FREE_TIER_BUDGET.md` (SC-002).
- [X] T031 [P] Docs:
  - `docs/playground.md`: the organiser's guide (start from, validation, logs, compare, share, download and `contest draft`, `npm run playground`, privacy);
  - links from Help (`apps/web/src/pages/Help.tsx`), `docs/OPERATIONS.md` ("Before the contest opens") and the README;
  - `docs/TRACEABILITY.md` 010 rows;
  - `docs/FREE_TIER_BUDGET.md` 010 section (the endpoints' queries and caching; 0 Worker CPU per contact);
  - `docs/decisions/0016-rules-playground-in-the-browser.md`.
- [X] T032 Bundle check: `npm run build`. The main chunk grows by ≤ 1 KB gzipped against 009 (94.6 KB), and the playground chunk is separate. Record both sizes (SC-006).
- [X] T033 Run the quickstart scenarios. Time SC-004 (preset to accepted download, under 15 minutes). Record the evidence in `specs/010-rules-playground/checklists/requirements.md`.
- [X] T034 Run the full gate:
  - lint, typecheck, `npm test`, e2e, build;
  - every `check:*` (009);
  - `npm run deploy -- --dry-run`;
  - `git status` shows no forbidden files;
  - the benches if the machine is idle (closing 008 T032 and 007 T049 if they pass).

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories → Polish.
- **Within Phase 2:** T002 ‖ T003 ‖ T004 ‖ T005; T005 → T006.
- **By story:**
  - **US2 core:** T007 ‖ T008 → T009 (needs T002–T004); T010 → T011.
  - **US1:** T012 → T013; T014 → T015 (needs T006); T016 → T017.
  - **US2 UI:** needs T009, T011, T015, T017; T018 → T019; T020 → T021.
  - **US3:** needs US2 UI.
  - **US4:** needs US1.
  - **US5:** needs US1 and US2 UI.
  - **US6:** needs US2 UI.
- **Polish:** last; T034 at the end.

```text
Setup ─► Foundational ─► US2 core ─► US1 ─► US2 UI ─► US3
                                      └─► US4      └─► US5 ─► US6 ─► Polish
```

## Parallel examples

- **Phase 2:** T002 ‖ T003 ‖ T004 ‖ T005.
- **US2 core:** T007 ‖ T008 ‖ T010.
- **US1:** T012 ‖ T014 ‖ T016.
- **Polish:** T029 ‖ T030 ‖ T031.

## Implementation strategy

1. **MVP = US2 core + US1 + US2 UI:** a draft, validated, its rules page, scored against logs.
2. **+ US3** comparison; **+ US4** keep, share, hand over.
3. **+ US5** local playground; **+ US6** signed-out polish.
4. Commit at the end of each phase when the user asks.
