# Implementation Plan: radio-kit Shared Foundations

**Branch**: `001-radio-kit-foundations` (specs on `specs/001-002-foundations`) | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-radio-kit-foundations/spec.md`

## Summary

Create `@sdarc/radio-kit`, a single public MIT repository (`m1dst/radio-kit`) holding one npm
package with subpath-exported modules (`adif`, `ham`, `dxcc`, `auth`, `http`, `imports`, `ops`,
`web`, `testing`). Products consume TypeScript source through GitHub tag dependencies (D5).
The generic code is extracted from War Machines without behaviour change. War Machines' names
(`WM`, `war-machines/…`, `__Host-wm_session`, `.wm/`) become `ProductIdentity` parameters, so
existing keys, sessions and backups keep working. A new `dxcc` module parses AD1C `cty.dat`
(D9), compiles it to a fast lookup table for the Worker, computes WPX prefixes, and updates the
file safely. Delivery is three releases (`v0.1` pure modules, `v0.2` platform, `v0.3` tooling and
web). War Machines adopts each release in its own governed PR, and Worked All consumes them from
the start.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`), ES2023 modules; Node ≥ 22.12 for tooling (War Machines' `.nvmrc`)

**Primary Dependencies**: none at runtime for `adif`/`ham`/`dxcc`. Optional peer dependencies: `react` ≥ 19 (`web`), `wrangler` ≥ 4 (`ops`, invoked as a CLI). Dev: Vitest 4, `@cloudflare/vitest-pool-workers`, `@cloudflare/workers-types`, ESLint, Prettier, `tsx`

**Storage**: none owned. `auth`/`imports` run against a product's D1 using the documented schema ([contracts/schema.md](contracts/schema.md)). Country files are product installation data

**Testing**: Vitest (unit, property tests for normalisation and lookup); Workers pool with D1 for `auth`/`http`/`imports`; reference-corpus test for `dxcc` (R9, D11); War Machines' full suite for adoption

**Target Platform**: Cloudflare Workers (workerd) for `ham`/`dxcc`/`auth`/`http`/`imports`; modern browsers for `adif`/`ham`/`dxcc`/`web`; Node via `tsx` on Windows/macOS/Linux for `ops`

**Project Type**: library (shared source package) plus CLI building blocks

**Performance Goals**: compiled country table loads in < 2 ms and 500 lookups take < 1 ms on workerd; ADIF parse of 20,000 records in < 3 s in a browser worker (War Machines' current behaviour, which must not regress)

**Constraints**: Free plan, 10 ms CPU per Worker invocation (constitution I); zero behaviour change for War Machines (FR-060); no real `cty.dat` committed (R6); every product name parameterised, with no defaults (R4)

**Scale/Scope**: ~4,000 lines extracted from War Machines (shared 900, adif 220, worker auth/http 480, import protocol ~200, scripts/lib 1,300, ops entry points ~900, web ~250) plus ~800 lines of new `dxcc`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Free-Tier First | Compiled country table avoids parsing per request (R7); no new Cloudflare products; `ops` keeps the Free-plan provisioning | Pass |
| II. Portable, Club-Owned | Public MIT kit; a fork repoints one dependency line (SC-006); no IDs or secrets in the kit; `ProductIdentity` keeps products isolated in one account (FR-042) | Pass |
| III. Contests Are Data | Not applicable (no contest logic in the kit) | N/A |
| IV. Deterministic Scoring | Lookup and normalisation are pure and deterministic; versions exposed (FR-024) | Pass |
| V. Frozen Rules / Reproducible | Country-file version marker plus diff support enable recorded updates (constitution 1.1.0) | Pass |
| VI. Shared Foundations, One Copy | This feature implements it: duplicates removed from War Machines (FR-063, SC-002); tag pinning plus pin check | Pass |
| VII. Security and Privacy | Auth extracted byte-for-byte compatible (same verifier construction, entropy, cookie flags, CSRF); no weakening permitted. Updater sends no personal data (R6) | Pass |
| VIII. Test-First | Characterisation tests first (R11); War Machines' suite unchanged as the regression gate; reference corpus for `dxcc` | Pass |
| IX. Accessible, On-Brand | `web` components are unstyled and keep War Machines' accessible markup; products theme them | Pass |
| Workflow | Repo creation needs owner authorisation (gate task); War Machines adoption follows War Machines' constitution (its spec plus a PR with a Rollback section) | Pass, with gate |

No violations. Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-radio-kit-foundations/
├── plan.md              # This file
├── research.md          # Phase 0: R1–R13
├── data-model.md        # Phase 1: kit-level entities
├── quickstart.md        # Phase 1: validation scenarios
├── contracts/
│   ├── modules.md           # Public surface of every subpath export
│   ├── product-identity.md  # Product parameters (War Machines vs Worked All)
│   ├── dxcc.md              # Country file, lookup, WPX, compile, update, diff
│   ├── schema.md            # D1 tables required by auth/imports
│   └── releases.md          # Tagging, changelog, pinning, pin check
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code

**New repository `m1dst/radio-kit`:**

```text
radio-kit/
├── package.json            # "@sdarc/radio-kit", "type":"module", "exports": { "./adif", "./ham", "./dxcc", "./auth", "./http", "./imports", "./ops", "./web", "./testing" }
├── src/
│   ├── adif/               # from war-machines packages/adif-parser (+ extended fields, FR-010)
│   ├── ham/                # callsign, bands, modes, time, locator, qso (normalise, resolveStation, fingerprint)
│   ├── dxcc/               # NEW: parse, compile, lookup, wpx, version, diff, update
│   ├── auth/               # keys, crypto, sessions, guards, rate limits (ProductIdentity-driven)
│   ├── http/               # router, body limits, error envelope, headers, CSRF
│   ├── imports/            # batch protocol (tokens, merge/replace), product supplies apply()
│   ├── ops/                # setup, deploy, doctor, backup, restore, manifest, wrangler, d1, check-kit-pin
│   ├── web/                # router, api client, KeyDialog, RememberKey, ADIF parse worker plumbing
│   └── testing/            # fixtures and helpers for consumers (synthetic cty files, ADIF builders)
├── test/                   # unit + workers-pool tests; test/schema.sql mirrors contracts/schema.md
├── fixtures/cty/           # synthetic country files (every syntax feature), never the real cty.dat
├── tools/corpus/              # reference-corpus generator (R9)
├── tools/parity-sdarcfunctions/   # optional, informational .NET comparison (R9, D11)
├── docs/decisions/         # kit ADRs
├── CHANGELOG.md  GOVERNANCE.md  LICENSE  README.md
└── .github/workflows/ci.yml
```

**War Machines (adoption, its own spec `specs/011-adopt-radio-kit` in that repo):**
`packages/adif-parser` is removed; `packages/shared` keeps only game-specific parts (`api.ts`,
game error codes, `logo.ts` if not generic) and re-exports nothing from the kit;
`apps/worker/src/auth`, `http` and the batch protocol in `routes/imports.ts` call the kit with War
Machines' `ProductIdentity`; `scripts/*` become thin wrappers over `@sdarc/radio-kit/ops`.

**Worked All (this repo):** `package.json` adds `"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"`;
`packages/product-identity` (or `apps/worker/src/identity.ts`) defines Worked All's identity;
CI runs `check-kit-pin`.

**Structure Decision**: one kit repository with one package and subpath exports (R1), consumed as
TypeScript source (R2). The adoption work lives in each product's own repository under its own
governance.

## Phase 0: Research

Complete. See [research.md](research.md). No unresolved NEEDS CLARIFICATION. Owner actions
carried as gate tasks:

1. **Authorise creating the public `m1dst/radio-kit` repository** (constitution workflow).
2. **Confirm AD1C country-file terms** in a browser (R6). The design does not depend on
   redistribution either way.
3. **Optional (D4)**: export WAE 2025 worked calls as extra reference-corpus cases.

## Phase 1: Design

- [data-model.md](data-model.md): ProductIdentity, KitRelease, CountryFile, CompiledCountryTable, LookupResult, WpxPrefix, CountryFileDiff, UpdateResult, ImportBatch, Session/Credential records.
- [contracts/modules.md](contracts/modules.md): every subpath export's public functions and types, with each one's War Machines origin.
- [contracts/product-identity.md](contracts/product-identity.md): exact parameter values per product.
- [contracts/dxcc.md](contracts/dxcc.md): parsing grammar, lookup algorithm, WPX rules, compile format, update and diff.
- [contracts/schema.md](contracts/schema.md): D1 tables and columns required by `auth` and `imports`.
- [contracts/releases.md](contracts/releases.md): versioning, changelog, pinning, pin check.
- [quickstart.md](quickstart.md): how to prove each story.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Workers vitest pool fails to transpile TS from `node_modules` | First adoption task; fallback `server.deps.inline` (R2) |
| A War Machines string or format subtly changes (key verifier, cookie, backup header) | `ProductIdentity` with no defaults; characterisation tests first (R11); adoption test "key created before, works after" |
| Kit source fails a consumer's stricter tsconfig | Kit compiles under the union of both products' strictest flags (R2) |
| Country-file lookup is wrong for some calls | Reference corpus generated from the file plus hand-verified special cases (R9) before each `dxcc` release |
| Licence of `cty.dat` unclear | Never committed; downloaded by the installation (R6) |
| Ops extraction regresses setup/deploy on a live installation | Last release (`v0.3`); snapshot tests of dry-run output; adopt in a separate PR with a rollback note |

## Constitution Check (post-design)

Re-evaluated after Phase 1. All gates still pass. The design adds no runtime dependencies, keeps
all product names parameterised with no defaults, and keeps the real country file out of every
repository. Complexity Tracking remains empty.

## Complexity Tracking

None.
