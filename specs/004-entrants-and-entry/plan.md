# Implementation Plan: Entrants and Entry

**Branch**: `004-entrants-and-entry` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-entrants-and-entry/spec.md`

## Summary

This feature gives entrants an identity, pages to use it, and entries that scoring can rely on.

- **radio-kit:** War Machines' sign-in, request handling and web plumbing are extracted into the
  local radio-kit (`auth`, `http`, `web`, doing 001 US3/US4 tasks early). They are parameterised
  by a product identity and an `AuthPolicy`, so Worked All gets `WA-` keys, `__Host-wa_session`,
  a `lists` registration mode, its own rate limits and its own audit rows, while War Machines'
  behaviour stays byte-identical.
- **Worker:** the Worker gains HTTP (`/api/v1`) for registration, sign-in, recovery, account,
  aliases, contests and entries.
  - Migration `0002_entrants.sql` adds the kit tables plus `settings`, `alias_requests`, a
    minimal `contests` registry, `entries` and `declaration_changes`.
  - Eligibility uses a new pure engine function, `checkEntry`, over 003's list snapshots only (no
    country table). Groups come from 003's `entrantContext`, and declaration locks from the
    engine.
- **Pages:** a new React app, `apps/web`, served by the Worker's static assets, establishes the
  blue-and-white frame and theme (light and dark, contrast-tested). It provides the register,
  sign-in, recover, account and contest-entry pages, verified with Playwright and axe at phone and
  desktop widths.
- **CLI:** `npm run entrants` provides the organiser hooks, with prepared statements via `openD1`.
- **D12:** short-wave listener entry is removed from the engine, schema, presets and rules text
  (engine 0.4.0, ADR 0010), with golden scores unchanged.

## Technical Context

**Language/Version**: TypeScript 5.9 strict, ES2023; React 19 (TSX) for `apps/web`

**Primary Dependencies**:
- **Runtime:** `@sdarc/radio-kit` (`auth`, `http`, `web` pulled forward from 001; `ham` callsign
  validation; `ops.openD1`), `@worked-all/rules-engine`, `@worked-all/refdata`, `react` and
  `react-dom` (the only new runtime dependencies, as War Machines ADR-0009).
- **Development:** `vite` 8, `@vitejs/plugin-react`, `@playwright/test`, `@axe-core/playwright`,
  `@testing-library/react`, `@testing-library/user-event`, `@types/react`, `@types/react-dom`,
  `eslint-plugin-react-hooks`,
  alongside the existing Vitest 4, `@cloudflare/vitest-plugin`, wrangler and fast-check. Versions
  match War Machines'.

**Storage**: Cloudflare D1 (migration 0002, [data-model.md](data-model.md)); browser
`localStorage` only for an opt-in remembered key and the theme choice

**Testing**:
- Unit: engine `checkEntry` and the D12 removal; the refdata context; kit auth, http and web, with
  golden verifiers.
- Workers integration: Miniflare D1 and migrations; `SELF.fetch` clients with a cookie jar and the
  test clock header.
- CLI tests over Miniflare D1.
- Web: jsdom and Testing Library for components; Playwright with axe for journeys.
- Workerd CPU benches per endpoint.

**Target Platform**: Cloudflare Workers (fetch, plus the existing scheduled handler); evergreen
browsers on phone and desktop; Node (CLI)

**Project Type**: web application (Worker API + SPA) + library changes + CLI

**Performance Goals**: each entrant endpoint ≤ 5 ms CPU in workerd and ≤ 10 D1 queries; the
largest JavaScript chunk ≤ 150 KB gzipped (checked in the build), so the first page is quick on a
phone; SC-001 journey under 2 minutes

**Constraints**:
- Free plan: 10 ms CPU and ≤ 45 queries per invocation; rows written stay far below 100k/day.
- No third-party assets apart from optional Turnstile.
- Callsigns only (constitution VII); no secrets in logs.
- War Machines' behaviour unchanged by the kit extraction.

**Scale/Scope**: ≤ 5,000 entrants, ≤ 20 contests, 6 pages, ~20 endpoints, ~25 CLI commands

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Compliance | Status |
|---|---|---|
| I. Free-Tier First | One Worker serves the SPA and API with one D1. Per-request CPU and query gates are run in workerd (R14). Clean-up rides 003's daily prune. Turnstile is optional and free | Pass |
| II. Portable | The club name, registration mode and Turnstile key are installation settings or secrets. Dev and e2e configs are generated and git-ignored with no real ids. Nothing names SDARC in code (US3 AS5) | Pass |
| III. Contests Are Data | Eligibility, groups and declarations come from the rules document. D12 is a generic vocabulary removal with an ADR, tests and engine 0.4.0. There are no contest-specific paths | Pass |
| IV. Deterministic | `checkEntry` is pure. The entrant context is a recorded projection (group fixed at entry; first upload set once). Re-scoring stays in 005 via rescore requests | Pass |
| V. Frozen / Reproducible | Deletion keeps final standings. Organiser changes affecting boards are audited and appear in the public changelog. Rules-hash changes are refused once open | Pass |
| VI. Shared Foundations | Auth, HTTP and web plumbing move **into radio-kit**, not copied. War Machines' adoption remains in 001 behind its gate. Kit changes (policy injection, `KeyDialog` password-manager form) are additive and logged | Pass |
| VII. Privacy and security | 130-bit keys and codes are stored only as verifiers. Session hashes live in a `__Host-` Secure HttpOnly SameSite cookie. Origin checks, JSON-only bodies, size limits, parameterised SQL (Worker and CLI), CSP and headers are applied. Client addresses are only salted hashes. Callsigns are never reopened (R6) | Pass |
| VIII. Test-first, history | Tests precede each module. Presets stay golden after D12 (SC-012). e2e and axe gates are added. The final gate includes the Worker and web production builds | Pass |
| IX. Accessible, on-brand | One token file, light and dark themes, an automated contrast test, axe at phone and desktop widths, keyboard journeys and visible focus. No state is shown by colour alone | Pass |

No violations. **Re-check after Phase 1:** still passing. The design adds one workspace (`apps/web`,
planned by the master spec) and two runtime dependencies, React and React DOM, justified above and
matching War Machines.

## Project Structure

### Documentation (this feature)

```text
specs/004-entrants-and-entry/
├── plan.md
├── research.md          # R1–R15
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md      # /api/v1 auth, account, contests, entries + worker services for 005–007
│   ├── cli.md           # npm run entrants (+ refdata contest register)
│   ├── kit-modules.md   # radio-kit auth/http/web, pulled forward
│   ├── pages.md         # frame, routes, theme tokens
│   └── engine-changes.md# D12 removal, checkEntry
└── tasks.md             # /speckit-tasks
```

### Source Code

```text
../radio-kit/src/auth/        # identity, crypto, keys, session, guards, limits, turnstile, createAuth (+ golden tests)
../radio-kit/src/http/        # router, body, errors, response headers, request log
../radio-kit/src/web/         # router, api client, remembered key, KeyDialog, RememberKey (no CSS)
packages/rules-engine/        # D12 removal; checkEntry; checkDeclarationChange(Contest); ENGINE_VERSION 0.4.0
contests/presets/*.json       # "swl" removed; golden rules text regenerated
migrations/0002_entrants.sql
apps/worker/src/
├── index.ts                  # fetch (/api/v1) + existing scheduled
├── identity.ts               # Worked All ProductIdentity + AuthPolicy
├── http/routes/{config,auth,me,contests,entries}.ts
├── entrants/{store,registration,aliases,deletion,export}.ts
├── entries/{store,service,context}.ts   # ensureEntry, markFirstUpload, entrantContextFor
└── refdata/prune.ts          # + auth clean-up
apps/worker/test/             # auth, registration modes, entries, aliases, deletion, privacy scan, migration 0002 (client.ts: test client)
apps/worker/bench/            # endpoint CPU/query benches
apps/web/                     # React SPA
├── index.html, vite.config.ts, public/_headers
├── src/{main,App}.tsx, src/theme.css, src/frame/, src/pages/{Home,Register,SignIn,Recover,Account,Enter,NotFound}.tsx
├── src/contrast.test.ts, src/**/*.test.tsx
tests/e2e/                    # Playwright: journeys, a11y, keyboard, overflow
playwright.config.ts
scripts/entrants.ts, scripts/entrants/commands.ts (+ tests)
scripts/refdata/commands.ts   # + contest register
scripts/dev.ts, scripts/e2e-server.ts
docs/decisions/0010-withdraw-swl-entry.md, 0011-kit-auth-policy.md, 0012-web-frame-and-theme.md
```

**Structure Decision**: follow War Machines' layout: `apps/worker` and `apps/web` served by one
Worker, root `migrations/`, root `tests/e2e`. This lets 006 extend the frame and 009 reuse the
kit's setup and deploy tooling. The kit receives only generic code; Worked All policy lives in
`apps/worker/src/identity.ts`.

## Phasing

1. **radio-kit:** port War Machines' tests for `auth`, `http` and `web`, including golden
   verifiers, then extract the modules with identity and policy injection. 199+ kit tests green.
2. **Engine D12 and `checkEntry`:** tests first; presets, schema and goldens regenerated and
   reviewed; ADR 0010.
3. **Data:** migration 0002 (including the `rescore_requests` rebuild); the Worker HTTP skeleton
   with the kit router and headers; `/config`.
4. **US1:** register, sign in, sign out, rotate key, modes, limits and Turnstile.
5. **US2:** contests registry (CLI `contest register`), entries service, eligibility, groups,
   declarations, `ensureEntry` and `markFirstUpload`.
6. **US3:** the `apps/web` frame, theme, contrast test and pages for US1/US2; then Playwright and
   axe.
7. **US4–US7:** recovery, aliases, organiser CLI, account, export and deletion, each with pages and
   tests.
8. **Polish:** benches into `docs/FREE_TIER_BUDGET.md`, privacy scan, traceability, quickstart
   run, the master spec §9 token table, and README.

## Dependencies and hand-offs

- **001**: T060–T063, T065–T068, T070, T078 and T081 are done here in the local kit. T064/T069
  (`imports`) go to 005. War Machines adoption (T071–T073, T082–T084) and releases stay owner-gated
  in 001. 001 `contracts/schema.md` is updated to remove `audit_log` from the kit-required tables
  (R2).
- **005** calls `ensureEntry`, `markFirstUpload` and `entrantContextFor`, processes `entrant`
  rescore requests, deletes a deleted entrant's contacts, and uses operator credit for club calls.
- **006** adds home, contest, rules, leaderboard and progress pages to the frame, and the list
  views from 003 FR-019 for signed-in entrants.
- **007** drives contest status transitions over the `contests` table and owns retention.
- **008** folds `npm run entrants` and `refdata contest register` into the admin CLI.
- **009** sets `IP_HASH_SALT` and the optional `TURNSTILE_SECRET_KEY`, and generates the
  production wrangler config with the assets binding.

## Complexity Tracking

No constitution violations to justify.
