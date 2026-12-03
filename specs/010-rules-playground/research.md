# Research: Rules Playground (010)

Decisions for the plan, each with the reason and what else was considered. References are to the
state after 009 (commit 2a8995d).

## R1. Where the playground runs

- **Decision:** a new site page, `/playground`, loaded as its own chunk (React `lazy` plus a
  dynamic import), with scoring in a dedicated Web Worker (`playground.worker.ts`), like 005's
  upload preview. The page and the worker import the engine (`@worked-all/rules-engine`),
  `@worked-all/refdata` and radio-kit's `adif`, `ham` and `dxcc`. None of these are in the main
  chunk.
- **Rationale:**
  - FR-010: scoring runs off the main thread and is cancellable (terminate the worker).
  - FR-020: no Worker CPU per contact.
  - FR-021 and SC-006: other pages don't grow.
  - 005 already proved the engine runs in the browser (preview chunk 18.3 KB gzipped, worker
    19.8 KB).
- **Alternatives:**
  - Scoring on the Worker: Free-plan CPU, and the logs would leave the browser (FR-017).
  - A separate static site: two frames and two themes, and no signed-in lists.

## R2. Scoring core: one pure function, tested against the golden results

- **Decision:** `apps/web/src/playground/score.ts`, `scorePlayground(input)`, pure:
  1. `compileContest(draft, refdata)`;
  2. for each log, parse ADIF (`parseAdif`, `recordToQsoInput`), then resolve the station,
     normalise and fingerprint exactly as 005's preview (`resolveStation`, `normalizeQso`,
     `qsoFingerprint`, the shared `couldCount`/`windowOf`);
  3. enrich and evaluate each contact (`enrichQso`, `evaluateQso`); merge winners per entrant
     (`compareCredits`, `winnerKey`);
  4. reduce each board (`reduceBoard`); rank with the server's pure `rankScores` (006); allocate
     and explain awards (`allocateAwards`, `explainAwards`);
  5. explanations on demand per contact (`explainQso`), not for every contact up front (a
     20,000-contact log would otherwise build 20,000 strings per board).

  The worker calls it; the result is plain data.
- **Shared pure helpers:** `rankScores` (in `public/boards.ts`) and `reduceAll` (in
  `scoring/finish.ts`) live in modules that also import D1 and cache code. Their pure parts move
  to dependency-free modules (`public/rank.ts`, `scoring/reduce-all.ts`), which the Worker, 008's
  preview and the playground all import. Behaviour is unchanged, as the existing tests show.
- **Two logs with the same callsign** are merged into one entrant (as two uploads are).
- **Entry declarations** (power and the like) come from the draft's defaults, or from a value the
  user picks per entrant in the playground.
- **Rationale:** FR-006 and SC-001 demand engine-identical results. The golden harness (002) and the
  server's `reduceAll` already define them; the playground reuses the same pure pieces.
  - `apps/web/src/playground/score.test.ts` scores every preset's `__fixtures__/<id>` logs and
    entrants and compares with `expected.json`. The same test also runs in workerd and jsdom
    projects, as 002's runtime tests do.
- **Alternatives:**
  - Reusing 008's `contest preview`: it reads D1 and Node files.
  - A new engine entry point: no need; the engine's API is enough (constitution III: no new
    scoring behaviour).

## R3. Editing the document

- **Decision:** a plain `<textarea>` (monospace, no wrapping) with a line-number gutter and the
  issues list beside it.
  - Validation runs on input, debounced 250 ms, on the main thread: `validateContest` on
    a 256 KB-capped document is a few milliseconds.
  - Each issue is a button: "Line 42, /awards/1/leaderboard: no leaderboard 'cw'". Activating it
    selects the location with `setSelectionRange` and focuses the editor.
  - Locations come from `locate(text, pointer)`, a small scanner over the JSON text that walks to
    a JSON Pointer and returns the start and end offsets (tested on every preset's paths). Text
    that isn't JSON is reported from `JSON.parse`'s message, converted to a line and column.
- **Rationale:**
  - FR-002 and FR-022: a native textarea is fully keyboard and screen-reader operable.
  - No dependency, and no editor bundle (CodeMirror or Monaco are 100–600 KB).
- **Alternatives:**
  - CodeMirror 6: accessible, but about 120 KB gzipped for a feature used a few times a year.
  - A form editor: out of scope (spec Assumptions).

## R4. Reference data in the browser

- **Decision:** one new public endpoint, `GET /api/v1/playground`, returns:
  - the site's current country-file version;
  - the current version of every list (`currentListVersion`): names and versions only, no
    entries;
  - the published, open, closed, judging and final contests (id, title, status).

  The country table then comes from the existing immutable `GET /refdata/country/:version`.
  Synced lists (members, invited clubs) come from the existing `GET /refdata/lists/:name/:rev`
  when signed in (FR-009). Shipped lists (`uk-ei-squares` and the like) are in
  `@worked-all/refdata` and bundled in the playground chunk.
- **Signed out**, or when a list is unavailable, the playground offers a "playground members" box.
  Callsigns typed there (with an optional group) become an in-memory `ListSnapshot` named for the
  list. They're never sent (FR-017).
- **Rationale:** FR-009 and FR-020 (one cached query set per page load). `currentVersionsFor`
  needs a registered contest, and a draft isn't one.
- **Alternative:** add versions to `/config`. Rejected: it's loaded on every page; the playground's
  needs belong to the playground.

## R5. Starting points

- **Presets:** `import.meta.glob('contests/presets/*.json', { query: '?raw' })`, lazily, one file
  at a time (13 files, 1–1.5 KB gzipped each).
- **Published contests:** a new public `GET /api/v1/contests/:id/document` returns the stored rules
  JSON for status published or later, through the same `serve()` cache as `/contests/:id/rules`.
  A draft contest gives `NOT_FOUND` (FR-001).
- **Files:** `<input type="file">` and drop, read with `File.text()`, capped at the engine's
  256 KB.
- **Share links:** see R7.
- **Local drafts:** see R9.
- **Sample logs:** the presets' synthetic fixture logs (`__fixtures__/<id>/log-*.adi` with
  `entrants.json`), lazily through `import.meta.glob(…, { query: '?raw' })`.
- **Rationale:** FR-001, FR-005; every source is public or local.

## R6. Comparison

- **Decision:** the baseline is a second document, scored over the same logs and reference data
  with the same worker call (`scorePlayground` twice).
  - Results are joined per board by entrant: both totals, both ranks, the change.
  - Boards in only one version are listed as added or removed (FR-012).
  - The rules pages are compared as lines of `rulesViewToMarkdown`. The diff is 008's `lineDiff`,
    moved to `@worked-all/rules-engine` (`rules-text/diff.ts`) so 008 and 010 share one copy.
  - Added lines are marked `+` and "added", removed ones `−` and "removed": text and symbol, not
    colour alone (FR-022).
- **Rationale:** a baseline scored exactly like the draft makes the two columns comparable by
  construction.

## R7. Share links

- **Decision:** `/playground#d=<payload>`. The payload is the document's minified JSON,
  compressed with the browser's `CompressionStream('deflate-raw')`, base64url-encoded.
  - The fragment never reaches the server.
  - Links longer than 8,000 characters are refused ("download the file instead"). Presets compress
    to 1.4–1.6 KB, about 2 KB as a link.
  - Opening a link decompresses (`DecompressionStream`), parses and validates; a failure at any
    step shows an invalid draft with the reason. Nothing is ever executed (FR-019).
- **Rationale:** FR-014: no server stores drafts. `CompressionStream` is in every evergreen
  browser, with no dependency.
- **Alternative:** a server-stored paste: needs storage, moderation and retention, and breaks
  FR-018.

## R8. Keeping drafts

- **Decision:** `localStorage['wa.playground.draft']` holds `{ text, source, savedAt }`, written
  debounced, with every access in `try/catch` (private windows).
  - Logs, supplied values and typed members are never stored (FR-013, FR-017).
  - "Discard draft" clears it.
- **Rationale:** a per-visitor convenience. War Machines and 004 use the same pattern for theme
  choice.

## R9. The local playground (`npm run playground`)

- **Decision:** `scripts/playground.ts` builds the SPA if `apps/web/dist` is missing or older than
  the sources (`--rebuild` forces it). It then starts a small Node HTTP server on `127.0.0.1` that
  serves:
  - `apps/web/dist` (index.html for `/playground`);
  - `GET /api/v1/playground`, with `local: true`, the country version, `synthetic` (true when
    `.cache/cty.dat` is absent), the shipped lists and no contests;
  - `GET /api/v1/refdata/country/:version`: the compiled table, made once at start-up from
    `.cache/cty.dat` (or the synthetic file) with radio-kit's `parseCountryFile` and
    `compileCountryTable`;
  - `GET`/`PUT /api/v1/playground/drafts[/:name]`: lists, reads and writes `*.json` under
    `data/private/contests/` only. Names match `^[a-z0-9-]{1,64}\.json$`, and the file is checked
    with 008's `isPrivatePath` before writing.

  It refuses any `Host` other than `127.0.0.1:<port>` or `localhost:<port>` (DNS rebinding), and
  any write whose `Origin` isn't the same, then opens the browser (`--no-open` to skip).
- **The page** sees `local: true` and shows "On this computer", the drafts menu, and the
  synthetic-data banner when `synthetic` is true (FR-016).
- **Rationale:** FR-016: no Cloudflare account, no network, no D1. Reusing the built SPA means one
  playground.
- **Alternatives:**
  - `wrangler dev` with a local D1: needs migrations and a country import first, and is slower to
    start.
  - The Vite dev server: needs a local API anyway.
- **Cross-platform (009 FR-019):**
  - started with `process.execPath`;
  - paths through `node:path`;
  - the browser opened with the platform's opener through `spawn` without a shell. That's one
    `process.platform` branch, added to the cross-platform guard's reviewed list.

## R10. Moving the dates over the logs

- **Decision:** a "Fit the dates to these logs" control shifts the draft's dates by whole years
  (start, end, segments, uploads close) so its period covers the logs' first contact. It shifts
  for scoring only; the text in the editor is unchanged. It uses 008's `moveContest`, moved
  into `@worked-all/rules-engine` (`schema/move.ts`) so both share one copy.
  - Contacts keep their own times.
  - The results banner says "dates moved by N years for this playground".
- **Rationale:** FR-011. Past logs against next year's scheme is the commonest use.

## R11. Security and privacy

- **Logs** are read with `File.arrayBuffer()` and sent only to the playground's own Web Worker
  (`postMessage`), never to `fetch` (FR-017).
- **A test** wraps `fetch` and `XMLHttpRequest` during a full scoring session and asserts that
  no request body or URL contains a log line, a callsign from the logs, or a typed member
  (SC-005).
- **Documents** pass only through `JSON.parse` and `validateContest`. The page renders the
  validator's messages and the rules view as React text, never as HTML (FR-019).
- **No new cookies or storage** beyond R8. The new endpoints are `GET`s with no state.
- **Organiser prose** in a shared document is shown as text only, as on the rules page.

## R12. Performance and accessibility checks

- **SC-002:** a bench, `apps/web/bench/playground.bench-test.ts` (Node), scores 5 synthetic logs
  totalling 20,000 contacts against WAE 2027 (three boards), reported with 005's preview bench
  method. The phone figure is extrapolated from the same 5× CPU factor 005 used.
- **SC-003:** a jsdom test drives an edit and asserts the issues and rules view update within the
  debounce plus one frame. A Playwright test times it in Chromium.
- **SC-007:** an axe scan in both themes at phone and desktop widths
  (`tests/e2e/playground.spec.ts`), and a keyboard-only run of US1–US4.

## Free-plan figures

| What | Cost |
|---|---|
| `GET /playground` | 3 queries (country version, list versions, public contests), cached like `/contests` |
| `GET /contests/:id/document` | 1 query, cached by rules hash |
| Country table | the existing immutable, publicly cached endpoint |
| Scoring | 0 Worker CPU |
