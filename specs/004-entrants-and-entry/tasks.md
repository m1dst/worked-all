---
description: "Task list for 004 Entrants and Entry"
---

# Tasks: Entrants and Entry

**Input**: Design documents from `specs/004-entrants-and-entry/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: tests are REQUIRED and written first (constitution VIII). Each implementation task
names the test task it turns green.

**Paths**:
- All paths are relative to the Worked All repository root.
- `../radio-kit/` is the local, unpublished kit: no GitHub repository, and no pushes without owner
  approval.
- War Machines (`../WarMachines/`) is **read only**. Its adoption of the kit stays in 001, behind
  the owner gate.
- Worker code lives in `apps/worker/`, the SPA in `apps/web/`, e2e tests in `tests/e2e/`, the
  migration in `migrations/`, and the organiser CLI in `scripts/`.

**Never commit**:
- real member data, keys, recovery codes or session tokens (test fixtures use fixed synthetic
  values);
- generated wrangler configs (`*.generated.jsonc`, `wrangler.dev.jsonc`);
- anything under `data/private/`.

**Story order**: US1 (P1) → US2 (P1) → US3 (P1) → US4 (P2) → US5 (P2) → US6 (P3) → US7 (P3).
- US1 and US2 need Phase 2.
- US3 (frame and theme) styles the pages of US1/US2 and gates every later page.
- US4 needs US1.
- US5–US7 need US1 and US2.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [ ] T001 Create the `apps/web` workspace:
  - `apps/web/package.json`: `"name": "@worked-all/web"`, private, `"type": "module"`; dependencies `react` `^19.3.1`, `react-dom` `^19.3.1`, `@sdarc/radio-kit`; scripts `build` (`tsc -p tsconfig.json && vite build`) and `dev` (`vite`).
  - `apps/web/tsconfig.json`: extends `../../tsconfig.base.json`; libs `DOM`, `DOM.Iterable`; `jsx: react-jsx`; `types: ["vite/client"]`.
  - `apps/web/vite.config.ts`: `outDir: 'dist'`, `target: 'es2022'`, `sourcemap: false`; dev server on 5173 with `strictPort` and proxy `/api` → `http://127.0.0.1:8787`.
  - Directories `apps/web/src/{pages,frame,lib}/` and `apps/web/public/`.
- [ ] T002 Add root dev dependencies at War Machines' versions: `vite` `^8.4.0`, `@vitejs/plugin-react` `^6.3.0`, `@playwright/test` `^1.65.1`, `@axe-core/playwright` `^4.14.1`, `@testing-library/react` `^16.3.3`, `@testing-library/user-event` `^14.6.13`, `@types/react` `^19.3.3`, `@types/react-dom` `^19.3.0`. Also add `react` and `react-dom` as dev dependencies of `../radio-kit` (they are its peers), then run `npm install` in both repositories.
- [ ] T003 Extend the root `vitest.config.ts` and root scripts:
  - Add project `web` (jsdom, `apps/web/src/**/*.test.{ts,tsx}`, plugin-react). The kit's own tests run in `../radio-kit` (T008), not here.
  - Keep `worker` including `apps/worker/test/**/*.test.ts`, `scripts/refdata/**/*.test.ts` and `scripts/entrants/**/*.test.ts`.
  - Root `package.json`:
    - `test`: add `--project web`.
    - `typecheck`: add `apps/web/tsconfig.json`.
    - `build`: `npm run build -w @worked-all/web && wrangler deploy --dry-run --outdir .wrangler/build --config apps/worker/wrangler.test.jsonc`.
    - New scripts: `dev` (`tsx scripts/dev.ts`), `test:e2e` (`playwright test`) and `entrants` (`tsx scripts/entrants.ts`).
- [ ] T004 [P] Create `playwright.config.ts`:
  - `testDir: tests/e2e`, `workers: 1`.
  - Projects `desktop-chromium` and `phone-chromium` (viewport 360×780, `isMobile`).
  - `webServer` runs `npx tsx scripts/e2e-server.ts --port 8788` and checks `/api/v1/config`.
  - `WA_E2E_BASE_URL` skips the server.
- [ ] T005 [P] Extend `eslint.config.js`: lint TSX in `apps/web/src/**`, and enable `eslint-plugin-react-hooks` (`rules-of-hooks: error`, `exhaustive-deps: warn`). Add the plugin as a root dev dependency; it is a development tool, not a runtime dependency. It guards against War Machines' hooks-order bug, and T075's test is the second guard. Add the same plugin and rule to `../radio-kit`'s ESLint config for `src/web/**`. Ignore `apps/web/dist`, `playwright-report`, `test-results` and `.wrangler`. The determinism bans stay on engine and refdata only.
- [ ] T006 [P] Add to `.gitignore`: `apps/web/dist/`, `playwright-report/`, `test-results/`, `apps/worker/wrangler.dev.jsonc`, `*.generated.jsonc` and `.wrangler/`. Confirm `data/private/` is still ignored.
- [ ] T007 [P] Add the ADRs:
  - `docs/decisions/0010-withdraw-swl-entry.md` (research R9, D12).
  - `0011-kit-auth-policy.md` (R1, R2, R3, R6).
  - `0012-web-frame-and-theme.md` (R12, R13).
  - Add rows FR-001…FR-040 and SC-001…SC-012 of 004 to `docs/TRACEABILITY.md` with status `planned`.

---

## Phase 2: Foundational (blocks every story)

### radio-kit `http`, `auth`, `web` (001 T060–T063, T065–T068, T070, T078, T081; contracts/kit-modules.md)

- [ ] T008 Split `../radio-kit/vitest.config.ts` into projects, as in 001 T006:
  - `pure` (Node): `src/{adif,ham,dxcc,testing}/**/*.test.ts`.
  - `ops` (Node): `src/ops/**/*.test.ts`.
  - `workers`: `@cloudflare/vitest-plugin` with `../radio-kit/test/wrangler.test.jsonc` (test-only, placeholder D1 id) and `src/{auth,http}/**/*.test.ts`. A setup file applies `test/schema.sql`.
  - `web` (jsdom with `@vitejs/plugin-react`): `src/web/**/*.test.tsx`.

  Add the kit dev dependencies `@cloudflare/vitest-plugin`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@vitejs/plugin-react`, `react`, `react-dom`, `@types/react` and `@types/react-dom` at WorkedAll's versions. Then confirm the existing 199 kit tests still pass under the `pure` and `ops` projects.
- [ ] T009 [P] Write `../radio-kit/scripts/characterise-auth.ts`. It imports War Machines' own `packages/shared/src/keys.ts` and `apps/worker/src/auth/crypto.ts` from `../WarMachines` (read only; record its commit hash in the output) and prints golden verifiers, formatted keys and the session cookie string for fixed raw keys, recovery codes and session tokens. Commit its output as `../radio-kit/src/auth/__golden__/war-machines.json`.
- [ ] T010 [P] Write `../radio-kit/src/auth/compat.test.ts` (001 T062):
  - With War Machines' identity, the kit's `accessKeyVerifier`, `recoveryCodeVerifier` and `sessionTokenHash` equal the T009 goldens.
  - `formatAccessKey`/`normalizeAccessKey` round-trip for `WM` and `WA`, including loose input (lower case, spaces, missing dashes, `I`/`L`→1, `O`→0) and rejection of `U`.
  - A `WA-` key gives `{ wrongProduct: true }` under War Machines' identity and vice versa.
  - The session cookie string is exactly `__Host-wm_session=<64 hex>; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax` for War Machines, with the `wa` cookie for Worked All.
- [ ] T011 [P] Write `../radio-kit/src/auth/identity.test.ts` (001 T065), validating per 001 data-model:
  - "`productId` `[a-z][a-z0-9-]{2,30}`"
  - "`keyPrefix` 2 uppercase letters"
  - "`sessionCookie` must start `__Host-`"
  - "`backup.extension` starts with `.`"

  There are no defaults: a missing field is a type error and a runtime error.
- [ ] T012 Write `../radio-kit/src/auth/auth.test.ts` (after T013, which provides `test/schema.sql`) (001 T061), adapted from `../WarMachines/apps/worker/test/auth.test.ts` and parameterised over War Machines' identity and policy and a test identity with a different policy. It runs in `@cloudflare/vitest-plugin` with `../radio-kit/test/schema.sql` and a tiny test Worker in `../radio-kit/test/auth-worker.ts`. Cases:
  - Register gives 201 with key and cookie; the plaintext key is never stored.
  - Duplicate registration and approved-alias clashes give `CALLSIGN_TAKEN`; 20 concurrent registrations give exactly one success.
  - `policy.mayRegister` refusals pass their code through.
  - Login is uniform for an unknown callsign and a wrong key (`INVALID_CREDENTIALS`).
  - Rate limits follow `policy.limits`, returning `RATE_LIMITED` with `Retry-After`.
  - Sessions expire after 30 days (`SESSION_EXPIRED`); logout and logout-all work.
  - Key rotation revokes the old key and other sessions; suspended accounts are blocked.
  - Recovery covers success, reuse, expiry, wrong callsign, and Turnstile only for the actions in `policy.turnstileOn`.
  - `policy.audit` is called for register, rotate and recover, and the kit writes no audit row itself.
- [ ] T013 [P] Write `../radio-kit/test/schema.sql` from 001 `contracts/schema.md`, **without `audit_log`** (research R2). Update `specs/001-radio-kit-foundations/contracts/schema.md` (remove the `audit_log` row and add the note "audit rows are written through `AuthPolicy.audit`") and `../radio-kit/CHANGELOG.md` (Unreleased).
- [ ] T014 [P] Write `../radio-kit/src/http/http.test.ts` (001 T063):
  - Router: params, HEAD via GET, `METHOD_NOT_ALLOWED` vs `NOT_FOUND`.
  - `readJson`: 415 for a non-JSON type, 413 for a declared or streamed oversize body, `VALIDATION_FAILED` for bad JSON.
  - The error envelope `{error:{code,message,details?},requestId}`.
  - `API_SECURITY_HEADERS` values.
  - `checkSameOrigin`: a missing or foreign origin gives `CSRF_REJECTED`; dev origins only in development.
  - `defineErrorCodes`: merges product codes, and a type-level test shows product codes can't redefine kit codes.
  - The test clock header `X-<prefix>-Test-Now` is honoured only when `ENVIRONMENT=test`.
- [ ] T015 [P] Write `../radio-kit/src/web/web.test.tsx` (001 T078, jsdom and Testing Library):
  - Router: `navigate` focuses `main h1`; `Link` passes modifier clicks through and sets `aria-current`.
  - `createApiClient`: parses the envelope, falls back to hints, reads `Retry-After`, fires `onSessionLost` on `SESSION_EXPIRED`.
  - `rememberedKey(prefix)`: survives a throwing `localStorage`.
  - `KeyDialog`:
    - Esc doesn't close it.
    - Continue stays disabled until "I have saved…" is ticked; copy and download tick it.
    - Focus moves into the dialog on open and returns to the opener on close.
    - With `passwordManager`, it renders a form with `autocomplete="username"` and a `type=password` `autocomplete="new-password"` field, submitted on Continue.
- [ ] T016 Implement `../radio-kit/src/http/{router,body,errors,response,origin,log,index}.ts` by moving War Machines' `apps/worker/src/http/*` and the generic error codes, parameterising the test-clock header by identity (T014 green).
- [ ] T017 Implement `../radio-kit/src/auth/{identity,keys,crypto,session,limits,turnstile,auth,index}.ts`:
  - `defineProductIdentity` and `createAuth(identity, policy)` per contracts/kit-modules.md.
  - Keys and codes: 17 random bytes as 26 Crockford base32 characters.
  - `sha256:` verifiers with identity domains (`<cryptoDomain>/access-key/v1\0`, `/recovery-code/v1\0`, `/session/v1\0`).
  - Session token: 32 random bytes as hex. Absolute 30-day expiry; `last_seen_at` touched at most hourly via `waitUntil`.
  - `hashClientAddress` with the `unsalted:` fallback from `ipHashFallbackSaltRoot`.
  - Fixed-window limits from `policy.limits`.
  - Turnstile only for `policy.turnstileOn`.
  - Audit via `policy.audit`.

  T010, T011 and T012 go green.
- [ ] T018 Implement `../radio-kit/src/web/{router.tsx,api.ts,remembered-key.ts,KeyDialog.tsx,RememberKey.tsx,index.ts}` by moving War Machines' plumbing with no CSS. Product text comes from props, and the optional `passwordManager` form is added (T015 green). Add `./auth`, `./http` and `./web` to `../radio-kit/package.json` exports with `react` as an optional peer, and update `../radio-kit/CHANGELOG.md`.

### Engine: D12 removal and `checkEntry` (contracts/engine-changes.md)

- [ ] T019 [P] Write tests in `packages/rules-engine/test/unit/d12.test.ts`:
  - A document with `entry.swl` (true or false) fails validation with `ENTRY_SWL_REMOVED` at `/entry/swl`, and the message names decision D12.
  - A predicate `{ "swl": { "eq": true } }` in `entry.entrants` or a leaderboard fails with `ENTRY_SWL_REMOVED` at its path.
  - `renderRules` for wae-2027 contains no "listener".

  Rewrite the listener cases in `boards.test.ts`, `us7.test.ts` and `rules-text.test.ts` to assert the removal.
- [ ] T020 [P] Write `packages/rules-engine/test/unit/check-entry.test.ts`:
  - `checkEntry` with `entrants: "anyone"` is always eligible.
  - The WAE 2027 rule is eligible for a callsign in `lists.members`, and for one in `lists.invited` with group ANDOVER.
  - G9ZZZ on no list is not eligible, with `rule` exactly `describeEntrantPredicate(wae2027.entry.entrants)`, which renders as "your callsign is on the members list or the invited list".
  - It works with `RefData['lists']` only, with no country table passed.
  - `checkDeclarationChange` accepts a `Contest`.
- [ ] T021 Remove listener entry:
  - Delete `swl` from `packages/rules-engine/src/schema/{spec,types,json-schema}.ts`, `validate/semantic.ts` (`ENTRANT_FIELDS`, adding the `ENTRY_SWL_REMOVED` check), `compile/compile.ts` (entrant field getter), `score/map.ts` (listener station-check skip), `rules-text/{render,describe}.ts` and `src/types.ts` (`EntrantContext.swl`).
  - Bump `src/version.ts` to `0.4.0` with a history line.
  - T019 goes green.
- [ ] T022 Implement `checkEntry(contest, entrant, lists)` in `packages/rules-engine/src/compile/entry.ts`, export it from `src/index.ts`, and change `checkDeclarationChange`'s first parameter to `Contest | CompiledContest` (T020 green).
- [ ] T023 Update the presets and fixtures for D12:
  - Remove `"swl"` from all 13 `contests/presets/*.json`, `contests/presets/__fixtures__/{boards-awards,wae-core}/contest.json`, `scripts/make-presets.ts`, `scripts/contest.ts`'s template, `packages/rules-engine/test/helpers/pipeline.ts`, `packages/rules-engine/bench/preview/preview.worker.ts` and `packages/refdata/test/unit/invited-groups.test.ts`.
  - Regenerate the schema with `npm run gen:schema` and the golden rules text with the existing generator. Review every diff: only the listener sentences may change.
  - Confirm the golden scores are unchanged (SC-012) with `npm test -- --project rules-engine`.

### Data and the Worker's HTTP skeleton

- [ ] T024 Write `apps/worker/test/migration-0002.test.ts`:
  - Every table, index and trigger in data-model.md exists.
  - `players` has no `display_name`.
  - `uq_live_access_key` rejects a second live key.
  - `rescore_requests` accepts `kind='entrant'` and keeps rows inserted before 0002, which the test inserts through 0001 only.
  - `declaration_changes` is append-only.
  - The `entries` CHECKs reject an unknown `status`, `entered_by` and `withdrawn_by`.
  - The PRAGMA `foreign_key_check` is clean.
- [ ] T025 Write `migrations/0002_entrants.sql` per data-model.md (T024 green). It contains:
  - The kit tables, exactly as `../radio-kit/test/schema.sql` minus `imports` and `import_batches` (those are 005's).
  - `settings`, `alias_requests` (unique partial index on `(player_id, callsign) WHERE status='requested'`), `contests` ("`status` CHECK IN (`draft`,`published`,`open`,`closed`,`judging`,`final`)"), `entries` (PK `(contest_id, player_id)`; "`status` CHECK IN (`incomplete`,`active`,`withdrawn`)"; "`entered_by` CHECK IN (`entrant`,`auto`,`organiser`)"; "`withdrawn_by` CHECK IN (`entrant`,`organiser`,`deletion`)"; `grp` "Upper case, ≤ 40 chars"), and `declaration_changes` with append-only triggers.
  - The `rescore_requests` rebuild: create `rescore_requests_new`, copy, drop, rename, then recreate `rescore_requests_pending`.
  - A header comment giving the rollback: restore the backup taken before applying.
- [ ] T026 [P] Write `apps/worker/test/http-skeleton.test.ts` (via `SELF.fetch`):
  - `GET /api/v1/config` returns `{ clubName, registrationMode: "lists" }` with no `turnstileSiteKey` when the secret is unset, and the site key when it is set.
  - Unknown paths give `NOT_FOUND` in the envelope.
  - A 17 KB JSON body gives `PAYLOAD_TOO_LARGE`; bodies are limited to 16 KB.
  - The security headers are present.
  - `X-Request-Id` is set.
  - A POST with a foreign `Origin` gives `CSRF_REJECTED`.
- [ ] T027 Implement the Worker skeleton:
  - `apps/worker/src/identity.ts`: Worked All's `ProductIdentity` (contracts/product-identity.md values: `worked-all`, `WA`, `__Host-wa_session`, `wa:`, `.wa`, `.wabak`) and `AuthPolicy`:
    - limits per research R4;
    - `mayRegister` by mode;
    - `turnstileOn: ['register','recover']`;
    - audit over 003's columns `target`/`reason`/`detail_json`;
    - `validateCallsign` from `@worked-all/refdata`'s `validateCallsign`, with the hint "letter O in place of zero" and `notACallsign` for SWL-style identifiers.
  - `apps/worker/src/http/app.ts`: the kit `Router`, `readJson(req, 16 * 1024)` for every body, request IDs, the JSON log line, merged response headers, and Worked All error codes via `defineErrorCodes` (`NOT_ON_LIST` 403, `ENTRY_NOT_ELIGIBLE` 403, `ENTRY_CLOSED` 409, `DECLARATION_UNKNOWN_OPTION` 400, `DECLARATION_LOCKED` 409, `ALIAS_UNAVAILABLE` 409, `ALIAS_LIMIT` 409).
  - `apps/worker/src/settings.ts`: typed get and set with a 30 s isolate cache.
  - `apps/worker/src/http/routes/config.ts`.
  - The `fetch` handler in `apps/worker/src/index.ts`, keeping `scheduled`.
  - Add `ENVIRONMENT`, `INSTALLATION_ID`, `IP_HASH_SALT`, `TURNSTILE_SECRET_KEY?` and `DEV_ALLOWED_ORIGINS?` to `apps/worker/src/env.ts`, and test vars to `apps/worker/wrangler.test.jsonc`.

  T026 goes green.
- [ ] T028 [P] Write `apps/worker/test/helpers/client.ts`: a `Client` over `SELF.fetch` with Origin `https://wa.test`, a per-client `CF-Connecting-IP`, `X-WA-Test-Now`, and its own cookie jar. Add helpers `registerAs(call)` and `loadLists({ members, invited })` (via 003's store). The contest helper arrives with the contests store in T046.
- [ ] T029 Write `scripts/dev.ts`. It:
  - renders `apps/worker/wrangler.dev.jsonc`, adding the assets binding to `apps/web/dist` with `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*"]`;
  - applies migrations to the local D1 and seeds `club.name = "Test Club"`;
  - writes a placeholder `apps/web/dist/index.html` if none exists;
  - runs `wrangler dev` on 8787 and Vite on 5173, with `--setup-only` and `--no-vite` options.

  Also write `scripts/e2e-server.ts`: a production web build, `.wrangler/e2e-state-<port>` wiped, migrations applied with `--persist-to`, `wrangler dev --port`, and `ENVIRONMENT=test`. Neither script contains real ids.
- [ ] T030 Create the SPA skeleton:
  - `apps/web/index.html` with `<noscript>` text.
  - `apps/web/src/main.tsx`.
  - `apps/web/src/App.tsx`: the kit `RouterProvider` and a route table for `/`, `/register`, `/signin`, `/recover`, `/account`, `/contests/:id/enter`, and not found.
  - `apps/web/src/lib/api.ts`: `createApiClient({ prefix: '/api/v1' })`.
  - `apps/web/src/lib/app-state.tsx`:
    - loads `/config` and `/auth/me`;
    - signs in with a remembered key (`rememberedKey('wa:')`), forgetting it on 401;
    - shows a session-lost banner.

    Write it fresh with hooks before any early return, and cover that in a test.
  - `apps/web/public/_headers` with the CSP from research R12 (no inline scripts; `script-src`/`frame-src` add `https://challenges.cloudflare.com`), nosniff, `X-Frame-Options: DENY`, HSTS, Permissions-Policy and COOP.

**Checkpoint**: kit modules green; engine 0.4.0 with goldens unchanged; migration 0002; the Worker answers `/api/v1/config`; the SPA builds.

---

## Phase 3: User Story 1 - Claim my callsign and sign in (P1) 🎯 MVP

**Goal**: an entrant registers a callsign, receives a `WA-` key once, signs in, signs out
(everywhere), and replaces their key, under the registration mode and rate limits.
**Independent Test**: spec US1 Independent Test; quickstart scenarios 1–2.

### Tests (write first, must fail)

- [ ] T031 [P] [US1] Write `apps/worker/test/register.test.ts`:
  - "g4oed/p" registers as G4OED, returns 201 with `accessKey` matching `^WA-([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$` and a `__Host-wa_session` cookie, and only a `sha256:` verifier is stored.
  - Refusals:
    - "MOIEP" gives `VALIDATION_FAILED` with the letter-O hint.
    - "SWL1066" gives `VALIDATION_FAILED` with `details.notACallsign`.
    - G4OED, G4OED/M and EA8/G4OED all give `CALLSIGN_TAKEN` once G4OED is registered.
  - 100 concurrent registrations of one callsign give exactly one 201 (SC-002).
  - The audit entry is `entrant.register`.
- [ ] T032 [P] [US1] Write `apps/worker/test/registration-modes.test.ts`:
  - Default `lists`: a callsign with an open `members` period, an open `invited` period, or on `registration_allowlist` registers; G9ZZZ gives `NOT_ON_LIST`; a callsign whose `members` period has closed gives `NOT_ON_LIST`.
  - `open` admits G9ZZZ.
  - The `NOT_ON_LIST` message reads "Registration is open to members of <club name> and invited clubs. Ask the organiser if you should be on the list.", with the club name from `settings` (spec US1 AS4).
  - `allowlist` admits allowlisted callsigns only (`NOT_ALLOWLISTED`).
  - `closed` gives `REGISTRATION_CLOSED`.
  - Turnstile is required when `TURNSTILE_SECRET_KEY` is set (fake `fetch` to siteverify; `TURNSTILE_FAILED`) and not otherwise.
- [ ] T033 [P] [US1] Write `apps/worker/test/sessions.test.ts`:
  - Login succeeds with a loosely typed key.
  - An unknown callsign and a wrong key both give `INVALID_CREDENTIALS`, with the same body apart from `requestId`.
  - A `WM-` key gives `details.wrongProduct`.
  - The 21st failure for one callsign within an hour gives `RATE_LIMITED` with `Retry-After` (SC-008), while an existing session still works.
  - After 30 days the session is `SESSION_EXPIRED`.
  - Logout ends one session; logout `{all:true}` ends both clients' sessions.
  - `rotate-key` makes the old key fail at once, ends the other session and keeps the current one.
  - `GET /auth/me` works.
  - A suspended account gives `ACCOUNT_SUSPENDED`.
- [ ] T034 [P] [US1] Write `apps/web/src/pages/auth.test.tsx` (jsdom, mocked API):
  - Register shows field errors (`aria-invalid`, `aria-describedby`, `role="alert"` summary), opens KeyDialog with the password-manager form, and stays on the dialog until it is confirmed.
  - Sign-in posts `{callsign, accessKey}` with `autocomplete` `username`/`current-password`, and shows "Try again after HH:MM" on `RATE_LIMITED`.
  - When `INVALID_CREDENTIALS` carries `details.wrongProduct`, sign-in says "That key belongs to another site (it doesn't start with WA-)".
  - Remember-on-this-device stores `wa:`-prefixed data only when ticked.
  - `?next=` is honoured.
- [ ] T035 [P] [US1] Write `tests/e2e/register-signin.spec.ts`:
  - Register a unique callsign; the key is shown once, and reloading doesn't show it again.
  - Sign in in a new browser context with the key, then sign out everywhere: the first context's next API call shows the session-lost banner.

### Implementation

- [ ] T036 [US1] Implement `apps/worker/src/entrants/registration.ts`:
  - `mayRegister(db, call, now)` per mode, with one indexed query against `list_periods` for open periods on `members`/`invited` plus `registration_allowlist`.
  - The clash check covers `players.callsign` (any status) and approved `player_aliases`.
- [ ] T037 [US1] Implement `apps/worker/src/http/routes/auth.ts`, mounting the kit's `register`, `login`, `logout`, `rotate-key` and `me` with Worked All's policy (T031, T032, T033 green). Confirm each handler stays within one read set and one `db.batch`.
- [ ] T038 [P] [US1] Implement `apps/web/src/pages/Register.tsx` and `SignIn.tsx` per contracts/pages.md, including the Turnstile widget injected only when `turnstileSiteKey` is present (T034 green).
- [ ] T039 [US1] Implement sign-out, sign-out-everywhere and replace-key controls in a minimal `apps/web/src/pages/Account.tsx` (completed in US7), and the session-lost banner in `apps/web/src/lib/app-state.tsx` (T035 green).

**Checkpoint**: US1 works end to end with unstyled pages.

---

## Phase 4: User Story 2 - Enter a contest (P1)

**Goal**: a signed-in entrant enters a published, open or closed-but-accepting contest if eligible,
with the right group and declarations. 005 can enter them automatically and record the first
upload.
**Independent Test**: spec US2 Independent Test; quickstart scenarios 3–4.

### Tests (write first, must fail)

- [ ] T040 [P] [US2] Write `scripts/refdata/contest-register.test.ts`:
  - `contest register contests/presets/wae-2027.json --status published --reason x` writes `contests` (title, `rules_hash`, period times) and `contest_refdata` (`status 'draft'`) in one batch, with the audit entry `contest.register`.
  - `--status open` maps to `open`; `closed` maps to `closed`.
  - An invalid document exits 1 with the engine's errors.
  - A `swl` document exits 1 with `ENTRY_SWL_REMOVED`.
  - Changing `rules_hash` of an open contest exits 1.
  - A missing `--reason` exits 2.
- [ ] T041 [P] [US2] Write `apps/worker/test/entries.test.ts` (003 test lists loaded: M1DST on members, M0ANA on invited ANDOVER, M0SWA on invited SWINDON):
  - M1DST enters wae-2027 (open): 201, `active`, `grp` null, `entered_by='entrant'`, audit `entry.enter`.
  - M0ANA gets `grp='ANDOVER'`.
  - G9ZZZ (open registration) gets `ENTRY_NOT_ELIGIBLE` with `details.rule` equal to the rules page's "Who can enter" wording.
  - Draft contests give `NOT_FOUND`; after `uploads_close_at`, `ENTRY_CLOSED`; a `published` contest can be entered.
  - Entering twice is idempotent.
  - Withdraw gives `withdrawn`; re-enter gives `active` with the same `entered_at`.
  - Withdrawal after uploads close gives `ENTRY_CLOSED`.
  - Without a session, `GET /contests` and `GET /contests/:id/entry` contain no entrant callsigns, and no route lists registered entrants (FR-035). A test walks the router's route table and asserts there is no `/entrants` path.
- [ ] T042 [P] [US2] Write `apps/worker/test/declarations.test.ts` with wac-2015 open (power, `lock: on-first-upload`):
  - Entering without a power gives `incomplete`.
  - An unknown option gives `DECLARATION_UNKNOWN_OPTION`.
  - Choosing 50W gives `active` and a `declaration_changes` row.
  - Changing to 10W before the first upload works.
  - After `markFirstUpload`, a change gives `DECLARATION_LOCKED`.
  - A contest with `lock: never` allows changes until uploads close.
  - With `groups.from: "declaration:<id>"`, the group follows the declared value.
- [ ] T043 [P] [US2] Write `apps/worker/test/entry-services.test.ts`:
  - `ensureEntry(…, 'auto')` creates an entry for an eligible entrant, returns `{eligible:false, rule}` otherwise, and is idempotent.
  - `markFirstUpload` sets `first_upload_at` once: a later call with an earlier or later time changes nothing, including after withdrawal and re-entry (FR-021).
  - `entrantContextFor` returns exactly `{entrantId, callsign, aliases, group, declarations, lists, firstUploadAt}` (FR-023).
  - `activeEntries` excludes withdrawn and incomplete entries.
  - An entrant on both `members` and `invited` ANDOVER gets ANDOVER.
  - A later change of the list group doesn't change the entry's group.
- [ ] T044 [P] [US2] Write `apps/web/src/pages/enter.test.tsx`:
  - The rule sentence is shown.
  - Eligible/ineligible states use text, not colour.
  - Declaration radio groups; locked declarations show "Locked: chosen at your first upload".
  - Enter, Save and Withdraw work.
  - Signed out, the page redirects to `/signin?next=` and keeps choices in `sessionStorage` `wa:pending-entry:<id>`.
- [ ] T045 [P] [US2] Write `tests/e2e/enter-contest.spec.ts`: register a members-list callsign, enter wae-2027 and see "Entered ✓"; a non-member sees the refusal sentence.

### Implementation

- [ ] T046 [US2] Implement `contest register` in `scripts/refdata/commands.ts` and a store helper `apps/worker/src/contests/store.ts` (`putContest`, `getContest`, `listPublic`, mapping status for 003's `registerContest`) (T040 green). Then add `registerContest(file, status)` to `apps/worker/test/helpers/client.ts` for T041–T045.
- [ ] T047 [US2] Implement `apps/worker/src/entries/context.ts`:
  - `listsAt(store, now)` builds `RefData['lists']` from 003's `listSnapshot` for the lists the contest uses, never loading the country table (research R8).
  - `entrantContextFor` uses 003's `entrantContext`.
- [ ] T048 [US2] Implement `apps/worker/src/entries/{store,service}.ts`:
  - `enter`, `setDeclarations`, `withdraw`, `ensureEntry`, `markFirstUpload` (`UPDATE … WHERE first_upload_at IS NULL`) and `activeEntries`.
  - Eligibility via `checkEntry`, the group per research R10, locks via `checkDeclarationChange`.
  - Each operation writes one batch: entry, `declaration_changes`, audit.

  T041, T042 and T043 go green.
- [ ] T049 [US2] Implement `apps/worker/src/http/routes/contests.ts` (`GET /contests`, `GET /contests/:id/entry`) and `entries.ts` (`POST /contests/:id/entry`, `/entry/declarations`, `/entry/withdraw`), with the `entrant-write` rate limit.
- [ ] T050 [US2] Implement `apps/web/src/pages/Enter.tsx` and a placeholder `Home.tsx` listing contests with entry links (T044, T045 green).

**Checkpoint**: WAE 2027 can be entered by members and both invited clubs with correct groups.

---

## Phase 5: User Story 3 - A site that looks and works like the club's (P1)

**Goal**: one blue-and-white frame and token theme, light and dark, accessible at 320 px and up.
**Independent Test**: spec US3 Independent Test; quickstart scenario 9.

### Tests (write first, must fail)

- [ ] T051 [P] [US3] Write `apps/web/src/contrast.test.ts`. It parses the `:root` (light), `[data-theme="dark"]` and `@media (prefers-color-scheme: dark)` blocks of `apps/web/src/theme.css`, and asserts:
  - `--wa-ink` on `--wa-white` and on `--wa-sky` is ≥ 7:1 in both themes.
  - `--wa-muted`, `--wa-blue` (links) and `--wa-danger` on every surface are ≥ 4.5:1.
  - `--wa-on-blue` on `--wa-blue` and white on `--wa-navy` are ≥ 4.5:1.
  - `--wa-focus` and `--wa-line` against adjacent surfaces are ≥ 3:1.
  - No colour literal appears in any `apps/web/src/**/*.css` file other than `theme.css`.
- [ ] T052 [P] [US3] Write `tests/e2e/a11y.spec.ts`. For every route, in both themes and in both projects (desktop and 360 px phone):
  - axe with tags `wcag2a`, `wcag2aa`, `wcag21aa` and `wcag22aa` finds no serious or critical violations (SC-011).
  - `document.documentElement.scrollWidth <= clientWidth` at 320 px.
  - Every interactive element is at least 24×24 CSS px.
  - HTML responses carry the `_headers` CSP (including `frame-ancestors 'none'`, with no `'unsafe-eval'` and no inline `script-src`), and `X-Content-Type-Options: nosniff` (FR-033).
  - Every request made during the page visits goes to the site's own origin (FR-040). Record them with `page.on('request')`; Turnstile is off in e2e.
- [ ] T053 [P] [US3] Write `tests/e2e/keyboard.spec.ts`. Register, sign in, enter a contest and withdraw using the keyboard only:
  - Focus is always visible and the skip link works.
  - The `h1` is focused after navigation.
  - KeyDialog traps focus and returns it to the opener.
- [ ] T054 [P] [US3] Write `apps/web/src/frame/frame.test.tsx`:
  - The header shows the `clubName` from `/config` and never a literal "SDARC". A grep test over `apps/web/src` and `apps/worker/src` finds no "SDARC" (US3 AS5, constitution II).
  - The theme switch (System, Light, Dark) persists as `wa:theme` and sets `data-theme`.
  - The skip link is present.
  - Errors are announced.

### Implementation

- [ ] T055 [US3] Write `apps/web/src/theme.css` with the tokens and dark values from contracts/pages.md, plus derived roles. Adjust values until T051 passes, and update the master spec §9 token table in `WORKED_ALL_SPEC.md` to match.
- [ ] T056 [US3] Implement `apps/web/src/frame/{Header,Footer,Layout,ThemeSwitch,SkipLink,Field,ErrorSummary,Button}.tsx` and `apps/web/src/styles.css`. Use tokens only, system fonts, visible `:focus-visible` outlines, `prefers-reduced-motion`, and responsive layout down to 320 px. Style KeyDialog through its class names (T054 green).
- [ ] T057 [US3] Apply the frame and components to the Register, SignIn, Enter, Home and NotFound pages, and fix every axe and keyboard finding (T052, T053 green).

**Checkpoint**: MVP (US1–US3): members and invited clubs can register, sign in and enter WAE 2027 on a phone.

---

## Phase 6: User Story 4 - Lost key: organiser-issued recovery (P2)

**Goal**: one organiser command plus one entrant action replaces a lost key.
**Independent Test**: spec US4 Independent Test; quickstart scenario 5.

### Tests (write first, must fail)

- [ ] T058 [P] [US4] Write `scripts/entrants/recovery.test.ts` (Miniflare D1):
  - `recovery issue G4OED --reason "lost key"` prints a `WA-` code once, stores only a verifier, sets `expires_at = now + 72 h`, revokes earlier unused codes and all sessions, and writes the audit entry `recovery.issue`.
  - It is refused for a suspended account (exit 1).
  - On a deleted account it restores the account (`entrant.restore`).
  - A missing `--reason` exits 2.
- [ ] T059 [P] [US4] Write `apps/worker/test/recover.test.ts`:
  - Redeeming gives a new key and cookie; the old key fails at once (SC-004); entries are unchanged.
  - Reuse, expiry, an unknown code and another callsign's code all give the same `RECOVERY_INVALID` body.
  - Turnstile is required when configured.
  - The rate limits `recover-ip` and `recover-fail-call` apply.
- [ ] T060 [P] [US4] Write `tests/e2e/recover.spec.ts`: issue a code through a test-only helper that calls the CLI function, redeem it at `/recover`, see the new key dialog, then sign in with the new key.

### Implementation

- [ ] T061 [US4] Implement `scripts/entrants.ts` (option parsing like `scripts/refdata.ts`: `--env`, `--as`, `--config`, `--json`, `--yes`, the remote-write confirmation, the migration check) and `scripts/entrants/commands.ts` with `recovery issue`, using the kit's `issueRecoveryCode` (T058 green).
- [ ] T062 [US4] Mount the kit's `recover` in `apps/worker/src/http/routes/auth.ts` with Turnstile and limits (T059 green), and implement `apps/web/src/pages/Recover.tsx` (`autocomplete="one-time-code"`, KeyDialog titled "Your new access key") (T060 green).

---

## Phase 7: User Story 5 - My other callsigns count as me (P2)

**Goal**: entrants request aliases; the organiser approves, rejects or revokes them; approved
aliases are exclusive and in the scoring context.
**Independent Test**: spec US5 Independent Test; quickstart scenario 6.

### Tests (write first, must fail)

- [ ] T063 [P] [US5] Write `apps/worker/test/aliases.test.ts`:
  - `POST /me/aliases {callsign:"M7ABC"}` returns 201 `requested`.
  - The entrant's own callsign, a registered callsign or an approved alias gives `ALIAS_UNAVAILABLE`.
  - A 6th open request gives `ALIAS_LIMIT`.
  - Withdrawing works.
  - Once approved, registering M7ABC gives `CALLSIGN_TAKEN`, M7ABC appears in `/me`, and `entrantContextFor` includes it.
  - Revoking makes M7ABC registrable again.
  - Approving a callsign revoked from another entrant deletes the revoked `player_aliases` row in the same batch.
- [ ] T064 [P] [US5] Write `scripts/entrants/aliases.test.ts`:
  - `aliases pending` lists requests.
  - `approve <id> --reason` writes `player_aliases`, audit `alias.approve` and an `entrant` rescore request with `cause:"alias"`.
  - Approving a callsign held by another entrant exits 1 and names the holder.
  - `aliases add`, `reject` and `revoke` work, each audited.
  - A missing reason exits 2.

### Implementation

- [ ] T065 [US5] Implement `apps/worker/src/entrants/aliases.ts` (request, withdraw, approve, add, reject, revoke, `isTaken`) and the `/me/aliases` routes in `apps/worker/src/http/routes/me.ts` (T063 green).
- [ ] T066 [US5] Add the `aliases` commands to `scripts/entrants/commands.ts` (T064 green), and an alias request section in `apps/web/src/pages/Account.tsx` with a request form and statuses as text.

---

## Phase 8: User Story 6 - The organiser manages entrants (P3)

**Goal**: the organiser hooks for 008: list and show, suspend and restore, entry corrections,
registration settings, all audited.
**Independent Test**: spec US6 Independent Test; quickstart scenario 7.

### Tests (write first, must fail)

- [ ] T067 [P] [US6] Write `scripts/entrants/entrants.test.ts`:
  - `entrants list --contest wae-2027 --json` gives callsign, group, declarations, entered, first upload and status, filtered by `--group` and `--status`.
  - `entrants show` never prints a verifier.
  - `suspend` revokes sessions and blocks login, recovery and the entry endpoints; standings data is untouched.
  - `restore` works.
  - Every command writes an audit entry with actor, time, target and reason (SC-007).
  - A missing `--reason` exits 2 and changes nothing (US6 AS4).
- [ ] T068 [P] [US6] Write `scripts/entrants/entries-admin.test.ts`:
  - `entries set-group wae-2027 M0ANA SWINDON --reason "Moved clubs"` updates `grp`, writes audit, a changelog entry `entrant-group` ("An entrant's club was corrected", with the reason unless `--private`) and an `entrant` rescore request.
  - `set-declaration` overrides a lock but not an unknown option.
  - `withdraw` and `restore` work, with a changelog entry for organiser withdrawals.
  - `add` works after uploads close and is refused for `final`.
- [ ] T069 [P] [US6] Write `scripts/entrants/registration.test.ts`:
  - `registration show` and `registration mode open --reason x` change what `/config` reports, after the cache TTL or a cache reset in the test.
  - `allowlist add` validates each callsign (MOIEP refused), takes at most 100 per call, and supports `remove`.
  - `settings club-name` works.

### Implementation

- [ ] T070 [US6] Implement `apps/worker/src/entrants/store.ts` (`listEntrants`, `showEntrant`, `suspend`, `restore`) and the `entrants` commands (T067 green).
- [ ] T071 [US6] Implement the `entries` commands over `apps/worker/src/entries/service.ts`, with organiser paths that skip locks but keep option validation, plus changelog and rescore writes (T068 green).
- [ ] T072 [US6] Implement the `registration`, `allowlist` and `settings` commands (T069 green).

---

## Phase 9: User Story 7 - My data, and leaving (P3)

**Goal**: entrants see and download their data, and delete their account without reopening the
callsign or changing anyone else's results.
**Independent Test**: spec US7 Independent Test; quickstart scenario 8.

### Tests (write first, must fail)

- [ ] T073 [P] [US7] Write `apps/worker/test/account.test.ts`:
  - `GET /me` returns the principal, `registeredAt`, aliases, requests, entries (with `locked`) and sessions.
  - `GET /me/export` returns an attachment `worked-all-<CALL>-data.json` with the declaration history and the entrant's own audit actions. A scan finds no `sha256:`, no 64-hex token, no `WA-` key and no client-address hash (FR-029, FR-032).
- [ ] T074 [P] [US7] Write `apps/worker/test/deletion.test.ts`:
  - `POST /me/delete` with the wrong `confirmCallsign` gives `VALIDATION_FAILED`.
  - Success deletes credentials, sessions and pending alias requests, revokes aliases, sets `status='deleted'` and keeps the callsign.
  - Entries in non-final contests are withdrawn (`withdrawn_by='deletion'`) with an `entrant` rescore request; entries in `final` contests are untouched.
  - Re-registering gives `CALLSIGN_TAKEN`.
  - Every other entrant's rows are unchanged (SC-010).
  - `entrants delete <CALL> --confirm <CALL> --reason` behaves the same, and `recovery issue` restores the account.
- [ ] T075 [P] [US7] Write `apps/web/src/pages/account.test.tsx` and `tests/e2e/account.spec.ts`:
  - Every item is visible; download triggers the export.
  - The delete dialog requires typing the callsign, then signs the entrant out.
  - Hooks are never called conditionally (render signed-out, then signed-in, with no React error).

### Implementation

- [ ] T076 [US7] Implement `apps/worker/src/entrants/{export,deletion}.ts` and the `/me`, `/me/export` and `/me/delete` routes, plus the `entrants delete` command (T073, T074 green).
- [ ] T077 [US7] Complete `apps/web/src/pages/Account.tsx` per contracts/pages.md: profile, aliases, entries, sessions, replace key, download, and delete with a typed confirmation dialog (T075 green).

---

## Phase 10: Polish & cross-cutting

- [ ] T078 [P] Write `apps/worker/test/privacy.test.ts` (SC-003). After a scripted season (register, sign in, enter, recover, alias, delete), scan every table, every captured log line and every export for:
  - `WA-` keys, recovery codes and session tokens;
  - plain client addresses (`CF-Connecting-IP` values);
  - names or emails from a fixture membership sheet.

  Only `sha256:` verifiers and 32-hex address hashes may appear.
- [ ] T079 [P] Add `apps/worker/bench/endpoints.bench-test.ts`:
  - Measures CPU in workerd for register, login, enter (with 5,000 members and 3 lists), declaration change and withdraw. Each must be ≤ 5 ms.
  - Counts D1 queries per request via the `countingDb` helper from 003. Each must be ≤ 10.
  - Records the results in `docs/FREE_TIER_BUDGET.md` under "004 entrant endpoints" (SC-009).
- [ ] T080 [P] Extend `apps/worker/src/refdata/prune.ts` (003's daily job) to delete, at most 1,000 rows each, sessions expired or revoked more than 7 days ago and `rate_limits` rows older than 1 day, and to revoke expired recovery codes. Add a test in `apps/worker/test/prune.test.ts`.
- [ ] T081 [P] Write `tests/e2e/dress-rehearsal.spec.ts` (SC-006, SC-001):
  - M1DST, G4OED, a Swindon and an Andover callsign register and enter wae-2027 on the phone project. Each journey is timed and must finish in under 2 minutes of scripted interaction. This scripted timing stands in for SC-001's "without help"; T084 adds a manual walk-through on a real phone, and the traceability row says so.
  - G9ZZZ is refused.
  - `activeEntries` grouped by `grp` gives exactly each club's entrants.
- [ ] T082 [P] Write `packages/rules-engine/test/unit/entry-eligibility-presets.test.ts` (SC-005): for every preset and wae-2027, a fixed set of test entrants gets `checkEntry` decisions that match the "Who can enter" sentence rendered by `renderRules`.
- [ ] T083 [P] Update the docs:
  - `README.md`: status; `npm run dev`, `npm run entrants` and `npm run test:e2e`.
  - `docs/reference-data.md`: the contest register command.
  - A new `docs/entrants.md` for organisers: registration modes, recovery, aliases, corrections and deletion.
  - `docs/TRACEABILITY.md`: 004 rows with their tests. Mark as partial until 005: FR-013, FR-020 and FR-030 (005 consumes the rescore requests and contacts), FR-018 (incomplete entries' contacts are excluded by 005's scorer through `activeEntries`), and FR-028 (005's upload routes must use `requireSession` without `allowSuspended`). Mark SC-001 as a scripted check plus a manual walk-through.
- [ ] T084 Run every scenario in [quickstart.md](quickstart.md) against a fresh local database, including a manual register-and-enter walk-through on a real phone (SC-001), and record the evidence in `specs/004-entrants-and-entry/checklists/requirements.md` under "Implementation evidence".
- [ ] T085 Run the full gate:
  - `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build` (Worker dry-run and web) and `npm run bench` (serially) in WorkedAll.
  - `npm test` and typecheck in `../radio-kit`.
  - Bundle budget: the largest JavaScript chunk in `apps/web/dist/assets` is ≤ 150 KB gzipped. The check runs as `scripts/check-bundle.ts`, wired into `npm run build`.
  - Confirm `git status` in both repositories shows no forbidden files.

---

## Dependencies

- **Phase order:** Phase 1 → Phase 2 → stories.
- **Within Phase 2:**
  - Kit: T008 first; T009 → T010; T013 → T012; then T010–T015 → T016/T017/T018 (T016 before T017, which uses the http errors).
  - Engine: T019/T020 → T021 → T022 → T023.
  - Data and Worker: T024 → T025; T017 + T025 → T026 → T027 → T028; T018 → T030; T027 → T029.
- **By story:**
  - **US1:** T027, T028, T030.
  - **US2:** US1 (sessions), T022, T025; plus 003's `listSnapshot`/`entrantContext`.
  - **US3:** the US1 and US2 pages (it styles and gates them).
  - **US4:** US1.
  - **US5:** US1 and T047 (the context).
  - **US6:** US2 (entries) and T061 (the CLI frame from US4).
  - **US7:** US2, US5 and T061.
- **Polish:** after all stories; T085 last.

```text
Setup ─► Foundational ─► US1 ─► US2 ─► US3 (MVP) ─┬─► US4 ─┬─► US6 ─┐
                                                  └─► US5 ─┴─► US7 ─┴─► Polish
```

## Parallel examples

- **Phase 2:**
  - First: T008 on its own, then T009, T011, T013, T014, T015, T019, T020 and T024 together.
  - Then: T010 ‖ T012 (after T013); T016 → T017 ‖ T018 ‖ T021 → T022 → T023.
- **US1:** T031–T035 together; then T036 → T037 ‖ T038 → T039.
- **US2:** T040–T045 together; then T046 ‖ T047 → T048 → T049 ‖ T050.
- **US3:** T051–T054 together; then T055 → T056 → T057.
- **US4–US7:** each story's tests together; US4 and US5 can proceed in parallel after US3.

## Implementation strategy

1. **Foundation:** kit modules extracted locally (War Machines untouched), engine 0.4.0 with goldens
   unchanged, migration 0002, Worker HTTP.
2. **MVP = US1 + US2 + US3:** register, sign in and enter WAE 2027 with correct clubs, on a phone,
   accessible. This is enough for 005 to build uploads on.
3. **+ US4, US5:** lost keys and callsign changes over a year-long contest.
4. **+ US6, US7:** organiser hooks for 008, and the privacy and deletion guarantees.
5. Commit at the end of each phase when the user asks. radio-kit commits stay local.
