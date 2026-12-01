# Research: radio-kit Shared Foundations

**Feature**: [spec.md](spec.md) · **Date**: 2026-12-01

Each item: **Decision**, **Rationale**, **Alternatives considered**. Items marked *verified* were
tested or checked against primary sources on 2026-12-01.

---

## R1. Package shape: one package with subpath exports *(verified)*

**Decision**: radio-kit is a **single npm package**, `@sdarc/radio-kit`, whose modules are
subpath exports: `@sdarc/radio-kit/adif`, `/ham`, `/dxcc`, `/auth`, `/http`, `/imports`,
`/ops`, `/web`, `/testing`. Consumers install it as a GitHub tag dependency
(`"@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"`, decision D5).

**Rationale**: npm cannot install a sub-directory of a git repository (`#tag&path:` is a
pnpm/yarn feature, not npm), so a multi-package monorepo would force either publishing to a
registry or one git repo per module. Subpath exports keep one repo, one tag and one changelog,
while still letting a product use only what it imports (FR-002). Bundlers (Vite, Wrangler's
esbuild) only include imported modules, so the Worker never ships `ops` or `web` code.

**Alternatives considered**: npm-workspaces monorepo with per-module packages (cannot be
consumed from git by npm); publishing `@sdarc/*` to npmjs (needs an npm org and token, and
decision D5 chose tags); git submodules (awkward for clubs forking, bypass the lockfile).

## R2. Ship TypeScript source, no build step *(verified)*

**Decision**: The package exports `.ts` source directly, matching War Machines' workspace
convention. Consumers compile it with their existing tools.

**Verification** (scratch consumer with a `.ts`-only package in `node_modules`):

| Tool | Result |
|---|---|
| `tsx` 4.23 (all War Machines scripts) | works |
| `tsc` 5.9, `moduleResolution: Bundler`, strict | typechecks |
| Vitest 4 (default config) | works |
| Plain `node` 26 (type stripping) | **refuses** TS under `node_modules` (Node rule) |
| Vite / Wrangler (esbuild) | bundle TS dependencies natively |

**Consequences**: (a) organiser tooling must always run through `tsx`, as War Machines' `npm run`
scripts already do; documented in the ops contract. (b) The kit must compile cleanly under the
**strictest** settings either consumer uses (`strict`, `noUncheckedIndexedAccess`,
`verbatimModuleSyntax`, `isolatedModules`, `exactOptionalPropertyTypes: true`), because
consumers typecheck kit source with their own flags. The kit's own `tsconfig` turns all of
these on. (c) `@cloudflare/vitest-pool-workers` resolution of TS dependencies is verified in
the first adoption task (T-risk-1), with `server.deps.inline: [/@sdarc\/radio-kit/]` as the known fix.

**Alternatives considered**: compile to JS + `.d.ts` committed on a release branch (extra
release machinery, and source maps for debugging across repos get worse); an npm `prepare`
build on git install (slow installs and devDependencies on every consumer CI run).

## R3. Pinning and the "no local path" check

**Decision**: Products reference `github:m1dst/radio-kit#vX.Y.Z`. `package-lock.json` records the
resolved commit SHA, so a moved tag cannot silently change a build. The kit ships
`ops/check-kit-pin` (run in each product's CI) that fails when the dependency spec is a `file:`,
`link:`, branch, or untagged reference, or when the lock entry is missing its SHA (FR-004).
Local cross-repo development uses `npm link` (no `package.json` change) or a temporary
`file:` edit that the check rejects at commit or CI time.

**Alternatives considered**: npm `overrides` for local dev (easy to commit by accident);
trusting tags alone (tags are mutable on GitHub, but the lockfile SHA is not).

## R4. Product identity parameters and credential compatibility

**Decision**: Every product-specific name becomes a field of a `ProductIdentity` object passed to
kit modules ([contracts/product-identity.md](contracts/product-identity.md)). War Machines' values
are exactly today's literals, found by survey (24 files contain product names):

| Parameter | War Machines (must not change) | Worked All |
|---|---|---|
| Access-key prefix | `WM` | `WA` |
| Crypto domain root | `war-machines` (`war-machines/access-key/v1\0`, `/recovery-code/v1\0`, `/session/v1\0`) | `worked-all` |
| Session cookie | `__Host-wm_session` | `__Host-wa_session` |
| IP-hash fallback salt | `unsalted:${INSTALLATION_ID ?? 'war-machines'}` | `unsalted:${INSTALLATION_ID ?? 'worked-all'}` |
| Manifest directory | `.wm/` | `.wa/` |
| Backup extension / crypto domain | `.wmbak` / existing strings in `backup-crypto.ts` | `.wabak` / `worked-all/backup/v1` |
| Remembered-key storage key (web) | current War Machines key | product-prefixed |

**Rationale**: Verifiers are SHA-256 over `domain + key`, so changing a domain string would lock
out every War Machines player (spec US3 AS1, SC-001). Making each name a required parameter (no
defaults) means a product cannot accidentally inherit another's names (FR-031, US3 AS2).

**Alternatives considered**: a single `productId` string from which every name is derived
(cannot reproduce War Machines' existing literals exactly, e.g. `wm_` vs `war-machines`).

## R5. Error codes

**Decision**: The kit owns the generic codes (validation, auth, CSRF, rate limit, payload,
import conflict, quota, internal) and their statuses and hints. Products extend them with their
own codes (`GAME_NOT_OPEN`, `GAME_COMPLETED` stay in War Machines). Typed via
`defineErrorCodes({...KIT_ERROR_STATUS, ...productCodes})`. Codes are never renamed.

## R6. Country-file source, licence and versioning *(partly verified)*

**Decision**: Production file is AD1C's `cty.dat` from `https://www.country-files.com/cty/cty.dat`
(D9). **The real file is never committed** to radio-kit or the products. The updater downloads it
(FR-027), and products store it as installation data (Worked All: feature 003). Kit tests use
small **synthetic** fixture files in the same format that exercise every syntax feature.

**Verified**: on 2026-12-01 the file downloaded (107,562 bytes) carried version marker
`=VER20261130` as an exact-call entry inside the Canada block. It had 73 entities with continent
EU, including 6 `*` (CQ/WAE-only) entities overall (`*4U1V`, `*GM/s`, `*IG9`, `*IT9`, `*JW/b`,
`*TA1`).

**Not verified**: the site's licence and terms. country-files.com returned 403 to automated page
fetches, although the data file itself downloaded. Designing around redistribution (download,
don't commit) makes the project safe either way. **Open action for the owner**: confirm AD1C's
terms in a browser before release (tracked as a release-gate task). Updater etiquette: identify
as a generic client (no personal details), use conditional requests (`If-Modified-Since`), and
check at most once a day.

**Alternatives considered**: committing `cty.dat` (licence unclear, stale between commits);
`wl_cty.dat` (used by SdarcFunctions; same format, accepted for parity tests only).

## R7. Country lookup algorithm

**Decision**:

1. Normalise; if the whole call is an exact-call entry (`=CALL`, including `=CALL/P` forms as
   listed), use it.
2. Split on `/`. Classify segments: **suffix designators that never change entity** (`P`, `M`,
   `A`, `QRP`, `QRPP`, `LH`, `B`, `J`, `E`), **no-entity designators** (`MM`, `AM` → result
   `none`), **single digit** (call-area change: affects zone overrides only, e.g. `W1ABC/4`),
   and a **prefix designator** (a segment shorter than the base call that matches a country prefix,
   e.g. `F` in `F/M1DST`, `EA8` in `EA8/DL1ABC`). Ambiguous two-part calls take the shorter
   segment as the location when it matches a prefix (common logger practice; documented).
3. Longest-prefix match of the deciding segment against the alias table, applying that alias's
   zone, continent and position overrides.
4. The `=VER…` marker is excluded from matching (FR-024).

**Rationale**: Mirrors the behaviour logging programs apply to AD1C files, fixes SdarcFunctions'
known gaps (it trimmed characters from the end of the full call and ignored position overrides),
and is deterministic.

**Performance**: parsing a 107 KB file is too slow to repeat inside a 10 ms Worker request. The
kit therefore offers `compileCountryTable()`, which produces a compact serialisable form (prefix
map plus exact-call map). A product parses once at update time, stores the compiled JSON, and
loads it with `JSON.parse` once per isolate. Benchmarks (task) must show a load under 2 ms and
500 lookups under 1 ms on workerd.

## R8. CQ WPX prefix *(verified against the rules text)*

Source: CQ WPX rules §V.C.1 (cqwpx.com/rules.htm, 2026). Rules applied:

- The prefix is "the letter/numeral combination which forms the first part of the amateur
  call": everything up to and including the last digit of the leading letter/numeral group
  (`N8BJQ` → `N8`, `WD8ABC` → `WD8`, `OE25ABC` → `OE25`).
- "In cases of portable operation, the portable designator will then become the prefix"
  (`N8BJQ/W1` → `W1`; `EA8/DL1ABC` → `EA8`).
- "Portable designators without numbers will be assigned a zero (Ø) after the second letter"
  (`PA/N8BJQ` → `PA0`). For a one-letter designator the zero follows it (`F/M1DST` → `F0`),
  a documented interpretation.
- "All calls without numbers will be assigned a zero (Ø) after the first two letters"
  (`XEFTJW` → `XE0`, `RAEM` → `RA0`).
- "Maritime mobile, mobile, /A, /E, /J, /P, or other license class identifiers do not count as
  prefixes": `/P`, `/M`, `/MM`, `/AM`, `/A`, `/E`, `/J`, `/QRP` are ignored.
- A single-digit designator (`N8BJQ/3`) is not covered by the rules text. Documented
  interpretation: it replaces the call's digit (`N3`), as common logging software does.

## R9. Reference corpus for lookup correctness (revised by decision D11)

**Decision**: Prove `dxcc` against the country file itself, not against SdarcFunctions. Past contests
are assumed to have used current `cty.dat` data (D11), so the old lookup is not a parity target.
`radio-kit/tools/corpus/build.ts` generates a corpus of ≥ 2,000 calls from a given file: every alias
prefix with a synthetic suffix (expected: that alias's entity and overrides), every exact call
(expected: its entry), and the hand-verified special cases from spec 001's edge cases (portable
prefixes, `/MM`, `/AM`, call-area digits, `=VER`). The kit test checks 100% agreement (SC-003).
Run it against each new country-file version before a `dxcc` release; commit a summary, never the file.

**Optional, informational**: `tools/parity-sdarcfunctions/` (.NET; compiles against a local
SdarcFunctions checkout, nothing vendored) can still compare old and new lookups to help explain
differences in historical results. It is not a release gate.

## R10. Testing the platform modules inside the kit

**Decision**: Pure modules (`adif`, `ham`, `dxcc`) use plain Vitest. `auth`, `http` and
`imports` use `@cloudflare/vitest-pool-workers` with a D1 test database created from the kit's
**documented required schema** (`docs/schema.md`, mirrored as `test/schema.sql`). War Machines'
integration, e2e and portability suites remain the authoritative regression suite for adoption
(FR-060). Organiser tooling (`ops`) gets unit tests for argument parsing, manifest handling and
backup crypto, plus a dry-run integration test. Real Cloudflare calls happen only in the
adoption verification.

## R11. Characterise before extracting

**Decision**: Where War Machines coverage is thin, add **characterisation tests in War Machines
first**, on its current code, then extract. Known gaps from the survey: `scripts/lib/manifest.ts`,
`provision.ts` and `wrangler.ts` output formats; backup header compatibility across versions;
`web` remembered-key storage keys. Snapshot tests of setup and deploy dry-run output give the
"same prompts, outputs and exit codes" check (FR-041).

## R12. Release staging

| Release | Modules | Satisfies | Unblocks |
|---|---|---|---|
| `v0.1.0` | `adif`, `ham`, `dxcc` (+ updater, compiled table), `ops/check-kit-pin`, CI, CHANGELOG | US1, US2, US5 | Worked All 002 (engine), 003 |
| `v0.2.0` | `auth`, `http`, `imports`, error codes | US3 | Worked All 004, 005 |
| `v0.3.0` | `ops` (setup, deploy, doctor, backup, restore), `web` | US4 | Worked All 009 |
| `v1.0.0` | API frozen after both products run in production on it | — | — |

War Machines adopts each release in its own PR (FR-061), so each step is small and reversible.

## R13. Governance of the kit repository

**Decision**: radio-kit carries a short `GOVERNANCE.md` that adopts Worked All's constitution
principles VI and VII and War Machines' security principles by reference, keeps ADRs in
`docs/decisions/`, and requires every PR to state its consumer impact (none / additive /
breaking with migration notes). Semantic versioning: breaking changes bump the minor version
while `0.x`, and the major version from `1.0`.
