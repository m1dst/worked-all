# Feature Specification: radio-kit Shared Foundations

**Feature Branch**: `001-radio-kit-foundations`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "radio-kit shared foundations: create a new @sdarc/radio-kit repository (m1dst/radio-kit, MIT, npm-workspaces monorepo of TypeScript-source packages, tagged releases consumed as GitHub tag dependencies per decision D5) by extracting everything generic from War Machines (ADIF parser, callsign/band/mode/time/locator/QSO normalisation and station resolution, access-key auth/sessions/recovery/rate limits with parameterised product prefixes, HTTP router/errors/headers, import batch protocol, Cloudflare setup/deploy/doctor/backup/restore tooling, unstyled web plumbing), adding a new DXCC country-file module ported from SdarcFunctions PrefixProcessorService (cty.dat/wl_cty.dat format, exact-call and override handling, continent, CQ/ITU zones, WPX prefix), then migrating War Machines onto the kit with no behaviour change (its full CI is the regression suite) and making Worked All consume the same tag. See WORKED_ALL_SPEC.md §3."

## Context

War Machines (live) and Worked All (new) need the same amateur-radio and platform foundations,
and a third product (Scrabble) is planned in its own repository (product decision D6). Today
those foundations exist only inside War Machines. Constitution principle VI requires one shared
copy. This feature creates that copy, **radio-kit**, proves it by moving War Machines onto it
with no visible change for players or organisers, and makes it available to Worked All.

**Actors**

- **Maintainer**: develops War Machines, Worked All and radio-kit (today one person, M1DST).
- **Club organiser**: installs, deploys, backs up and administers a club's War Machines or
  Worked All installation with the command-line tooling.
- **Player / entrant**: uses a club's site. They are affected only if something regresses.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Shared log-handling foundations (Priority: P1)

The maintainer can use one shared, versioned set of amateur-radio building blocks: reading ADIF
logs, normalising callsigns, bands, modes, times and Maidenhead locators, deciding which station
a QSO belongs to (including operator credit for club and contest calls), and fingerprinting QSOs.
War Machines and Worked All both use the same release of these blocks, so a fix made once applies
to both.

**Why this priority**: These blocks have no platform dependencies and are what Worked All's
rules engine (feature 002) needs first. Extracting them first unblocks 002 even if the riskier
platform pieces take longer.

**Independent Test**: Publish a kit release containing only these blocks. Point War Machines at
it, remove War Machines' own copies, and run War Machines' existing unit tests for parsing and
normalisation unchanged. They must all pass, with identical results on its ADIF edge-case fixture.

**Acceptance Scenarios**:

1. **Given** War Machines' ADIF edge-case fixture, **When** it is parsed and normalised by the kit release, **Then** every record, rejection reason and fingerprint is identical to War Machines' current output.
2. **Given** a QSO logged under a club call with the player as `OPERATOR`, **When** station resolution runs through the kit, **Then** the QSO is credited to the player as operator, as War Machines does today (its ADR-0018).
3. **Given** the kit release is tagged, **When** Worked All declares a dependency on that tag, **Then** Worked All's workspace installs and typechecks against it with no copied source.

---

### User Story 2 - Country (DXCC) lookup from a callsign (Priority: P1)

The maintainer can look up, for any worked callsign, its DXCC entity (name, code, primary
prefix), continent, CQ zone, ITU zone, and CQ WPX prefix, using a standard, dated country file.
Lookups honour exact-callsign entries, per-prefix overrides (continent, zones, position) and
portable forms such as `F/M1DST/P`. Answers follow the country file's own entries; past contests
are assumed to have used the same data (decision D11).

**Why this priority**: Worked All Europe 2027 (decision D1) is scored entirely from this lookup.
Without it, the first live contest cannot run.

**Independent Test**: Load the current `cty.dat`. Run a reference corpus of at least 2,000
callsigns through the kit: every alias prefix and exact call in the file (whose expected entity is
the file's own entry) plus hand-verified special cases. Entity, continent and zones must match
every expected result.

**Acceptance Scenarios**:

1. **Given** a country file and the call `DL1ABC`, **When** looked up, **Then** the result is Germany, continent EU, CQ zone 14, ITU zone 28.
2. **Given** a country file containing an exact-call entry (`=…`) that differs from its prefix's entity, **When** that exact call is looked up, **Then** the exact-call entity wins over any prefix match.
3. **Given** a prefix carrying a continent or zone override, **When** a call matching it is looked up, **Then** the override is applied.
4. **Given** `F/M1DST/P`, **When** looked up, **Then** the entity is France (the prefix designator decides), and the WPX prefix is `F0` under CQ WPX rules.
5. **Given** a call matching nothing (e.g. malformed or `/MM`), **When** looked up, **Then** the result is "unknown", not an error. Maritime mobile is reported as having no DXCC entity.
6. **Given** the current `cty.dat` (containing `=VER20261130`), **When** it is loaded, **Then** its version is reported as 2026-11-30, so that callers can record which version scored a contest.
7. **Given** an entity marked in the file as counting only for CQ/WAE lists (e.g. Sicily), **When** looked up, **Then** the result says so, so that rules can decide whether it counts as a separate country.
8. **Given** a newer `cty.dat` is published, **When** the updater runs, **Then** it reports the new version and a summary of changes, and offers the file only if it parsed completely and passed sanity checks.

---

### User Story 3 - Shared sign-in, request handling and log import protocol (Priority: P2)

The maintainer can use shared building blocks for passwordless access keys, sessions, organiser-
issued recovery codes, rate limiting, request routing, error responses, security headers, and the
idempotent batched log-import protocol. Each product configures its own names (cookie name, key
prefix such as `WM-` or `WA-`, crypto domain strings) so that products stay separate.

**Why this priority**: Worked All needs these before its upload and entrant features (004, 005).
It ranks below P1 because the engine work can proceed without them.

**Independent Test**: Move War Machines onto these blocks with its existing names. Run War
Machines' Workers-runtime integration tests (auth, imports, lifecycle) and its browser tests
unchanged. All must pass, and an access key and session created **before** the switch must still
work **after** it.

**Acceptance Scenarios**:

1. **Given** a War Machines player registered before the migration, **When** they sign in with their existing access key after it, **Then** sign-in succeeds and their existing session cookie remains valid. No player has to re-register or sign in again.
2. **Given** Worked All configured with its own names, **When** it issues an access key and session, **Then** they cannot be used against a War Machines installation, and vice versa.
3. **Given** an import retried with the same batch token, **When** it is received twice, **Then** it is applied once (unchanged War Machines semantics).
4. **Given** any API error, **When** returned, **Then** it uses the shared error envelope and stable error codes, and carries the security headers.

---

### User Story 4 - Shared organiser tooling (Priority: P3)

Club organisers use the same guided setup, deploy, health check ("doctor"), backup and restore
commands in every product. The commands are parameterised by product name, installation manifest
location and database migrations, so War Machines' commands behave exactly as before.

**Why this priority**: This is the largest and riskiest extraction, and Worked All does not need
it until its first deployment (feature 009). It can ship in a later kit release than P1–P3.

**Independent Test**: With War Machines on the kit tooling, run its setup (against a fresh
Cloudflare account or dry run), deploy dry run, doctor, and a backup-then-restore round trip on a
copy. Outputs, files written and exit codes must match the pre-migration tooling. A backup taken
**before** the migration must restore **after** it.

**Acceptance Scenarios**:

1. **Given** an existing War Machines installation, **When** the organiser runs deploy after the migration, **Then** it deploys to the same worker and database with no prompts and no data change.
2. **Given** a backup file created before the migration, **When** restored with the migrated tooling, **Then** it restores successfully (backup format unchanged or migrated transparently).
3. **Given** Worked All, **When** its organiser runs setup, **Then** it creates Worked All-named resources and a Worked All manifest, and never touches War Machines resources in the same Cloudflare account.

---

### User Story 5 - Safe release and adoption process (Priority: P2)

The maintainer can change shared behaviour safely. A change is made once in radio-kit, released
under a version tag with a changelog entry, and adopted by each product deliberately by bumping
its dependency. Each product's own test suite gates the bump. Local cross-repository development
is possible without ever committing a local-path dependency.

**Why this priority**: Without a disciplined process, the shared kit becomes a source of surprise
regressions in a live product.

**Independent Test**: Make a trivial change in the kit, tag a release, bump War Machines and
Worked All to it, and run both CIs. Separately, commit a local-path dependency on a branch and
confirm that CI fails with a clear message.

**Acceptance Scenarios**:

1. **Given** a product depending on kit `vX`, **When** kit `vX+1` is released, **Then** the product keeps using `vX` until its dependency is explicitly bumped.
2. **Given** a commit that points a product at a local copy of the kit, **When** CI runs, **Then** it fails and names the offending dependency.
3. **Given** a kit release, **When** its changelog is read, **Then** every behaviour change is listed with any required consumer action.

---

### Edge Cases

- **Existing credentials:** War Machines access keys, recovery codes and sessions are hashed with product-specific domain strings. The kit must let War Machines keep its exact existing values, or every live player would be locked out.
- **Database schema:** the kit's sign-in and import blocks depend on tables that each product's migrations create. The kit documents the required schema, but each product keeps owning its own migrations, and the migration that adopts the kit adds no new ones for War Machines.
- **Callsign forms:** `EA8/DL1ABC/P`, `M1DST/QRP`, `MM0XYZ/MM`, `GB2RS` (special event), `2E0ABC`, calls with a trailing digit designator (`M1DST/3`), and calls longer than 12 characters must behave exactly as today, or be explicitly documented in the lookup's rules (DXCC, WPX).
- **Country file:** missing or malformed lines, duplicate prefixes (first wins, as today), and files in either `cty.dat` or `wl_cty.dat` flavour must be handled. An unreadable file is a load error with a line number, never a silent empty lookup.
- **Updates:** the published file is unreachable, truncated, older than the current one, or materially smaller. In every case the updater keeps the current file and reports why.
- **WPX prefixes:** calls with no digit (e.g. `RAEM`) and portable designators that include a digit (`/3`), as defined by the CQ WPX rules.
- **Partial migration:** if War Machines' adoption PR fails CI, War Machines stays on its own code. The kit can still be released and consumed by Worked All.
- **Offline or forked clubs:** a club that forks a product must be able to install from its own fork of radio-kit by changing one dependency reference (constitution II).
- **Windows and Linux:** organiser tooling must keep working on both, as War Machines' tooling does today.

## Requirements *(mandatory)*

### Functional Requirements

**Repository and releases**

- **FR-001**: radio-kit MUST be a standalone, MIT-licensed source repository (`m1dst/radio-kit`), separate from War Machines and Worked All, containing only product-neutral code.
- **FR-002**: radio-kit MUST be split into independently consumable modules (log parsing; amateur-radio normalisation; country lookup; sign-in and sessions; request handling; import protocol; organiser tooling; web plumbing), so a product can depend on only what it uses.
- **FR-003**: Releases MUST be immutable version tags with a changelog entry per behaviour change. Products MUST depend on an explicit tag (decision D5).
- **FR-004**: Each product's CI MUST fail if a committed dependency points at a local path or a moving branch instead of a release tag.
- **FR-005**: radio-kit MUST have its own CI running its unit tests, typecheck and lint on every change.

**Log handling and normalisation (extracted, behaviour-preserving)**

- **FR-010**: The kit MUST provide ADIF parsing with behaviour identical to War Machines' current parser, extended to retain the additional optional fields Worked All needs (propagation mode, satellite name, POTA/SOTA/WWFF/IOTA/SIG references, state, county, transmit power, own grid, receive band). Extended fields MUST NOT change War Machines' results.
- **FR-011**: The kit MUST provide callsign normalisation and base-callsign extraction, band normalisation and frequency-to-band mapping, mode normalisation (including MFSK submodes), UTC date/time parsing, Maidenhead parsing, station resolution with operator credit, and QSO fingerprints, all behaving identically to War Machines' current code.
- **FR-012**: Where War Machines' current behaviour is product-specific, such as its FT8-only legacy default modes, that behaviour MUST stay in War Machines, not in the kit.

**Country lookup (new)**

- **FR-020**: The kit MUST load AD1C's `cty.dat` (country-files.com, decision D9) and other files in the same format, including `wl_cty.dat` for parity tests. It MUST support entity headers, alias prefix lists across continuation lines, exact-call entries (`=`), and CQ zone, ITU zone, continent and latitude/longitude overrides.
- **FR-021**: Lookup MUST return entity name, DXCC code where known, primary prefix, continent, CQ zone, ITU zone, approximate position, and whether the entity counts only on CQ/WAE lists. It MUST return "unknown" when nothing matches.
- **FR-022**: Matching MUST prefer an exact-call entry, then the longest matching prefix. Prefix designators in portable calls (`F/M1DST`) decide the entity, while suffix designators (`/P`, `/M`, `/QRP`, `/A`) do not change it. `/MM` and `/AM` MUST resolve to no entity.
- **FR-023**: The kit MUST compute the CQ WPX prefix of a callsign per the published CQ WPX rules, including designator handling and calls without digits.
- **FR-024**: A loaded country file MUST expose its version, read from the file's own version marker (an exact-call entry of the form `=VERyyyymmdd`, e.g. `=VER20261130`). The marker MUST NOT be returned as a real callsign match. Loading MUST be deterministic: the same file always gives the same lookup results.
- **FR-027**: The kit MUST provide an updater that fetches the latest `cty.dat` from its published location. Before offering the file as a new version, the updater MUST check that it parses completely, that its version is newer than the current one, and that it passes sanity checks (e.g. the entity count has not collapsed). It MUST report what changed (entities, prefixes and exact calls added or removed, and continent changes). It MUST never replace a good file with a bad one. When and how products apply updates is each product's decision (Worked All: feature 003).
- **FR-028**: Lookup MUST report any entity's continent as given in the file, after per-prefix and per-call overrides, so that products can define "European", "African" and so on purely from the file.
- **FR-025**: Lookup results MUST match a reference corpus of at least 2,000 callsigns: every alias prefix (with a synthetic suffix) and exact call in the country file, expected to resolve to the file's own entry, plus hand-verified special cases from Edge Cases. Comparison with SdarcFunctions' old lookup is optional and informational, not a release gate (decision D11).
- **FR-026**: Lookup MUST be fast enough to classify every QSO of an upload batch within a product's server request budget. Loading the file MUST be possible once per process rather than once per lookup.

**Sign-in, request handling, import protocol (extracted, parameterised)**

- **FR-030**: The kit MUST provide access-key issuance and verification, recovery codes, sessions, sign-out, key rotation, and rate limiting, with the security properties War Machines has today (constitution VII). It MUST be parameterised by product-specific names: key prefix, cookie name, crypto domain strings and salts.
- **FR-031**: War Machines MUST be able to configure the kit with its existing names so that every existing key, recovery code and session remains valid after migration.
- **FR-032**: The kit MUST provide request routing, bounded JSON body handling, the standard error envelope and error-code mapping, CSRF/origin checks, and security headers, behaving as War Machines does today.
- **FR-033**: The kit MUST provide the idempotent, batched import protocol (batch tokens, merge/replace modes) independent of any product's scoring. The product supplies the "apply these QSOs" step.
- **FR-034**: The kit MUST document the database tables and columns its sign-in and import blocks expect. It MUST NOT ship or run migrations itself.

**Organiser tooling (extracted, parameterised)**

- **FR-040**: The kit MUST provide guided setup, deploy (interactive and CI), doctor, backup, restore and shared helpers. These MUST be parameterised by product name, installation manifest directory, resource naming, migrations location and product-specific checks.
- **FR-041**: For War Machines, migrated tooling MUST produce the same resources, manifest, prompts, outputs and exit codes as before, and MUST restore backups made before the migration.
- **FR-042**: Tooling for one product MUST never read, modify or delete another product's resources or manifest, even in the same Cloudflare account.

**Web plumbing (extracted, unstyled)**

- **FR-050**: The kit MUST provide product-neutral web building blocks: a minimal client-side router, an API client with the error envelope, the access-key display and "remember my key" components, and background ADIF parsing for upload pages. These MUST carry no product styling.

**Adoption**

- **FR-060**: War Machines MUST be migrated onto a kit release with no change visible to players or organisers. Its complete existing test suite (unit, Workers integration, browser, migration and portability checks) MUST pass without changing any test expectation.
- **FR-061**: War Machines' adoption MUST follow War Machines' own governance (its constitution and Spec Kit process): a War Machines feature spec and a PR with a rollback section. This spec defines the acceptance criteria that PR must meet.
- **FR-062**: Worked All MUST consume the same kit release tag for all shared functionality and MUST contain no copy of kit code.
- **FR-063**: Removing War Machines' own copies of the extracted code MUST be part of its adoption, so that no duplicate remains (constitution VI).

### Key Entities

- **Kit release**: an immutable, tagged version of radio-kit with a changelog. Products reference exactly one release.
- **Kit module**: an independently consumable part of the kit (log parsing, normalisation, country lookup, sign-in, request handling, import protocol, tooling, web plumbing).
- **Product configuration**: the product-specific names and locations a product passes to kit modules: key prefix, cookie name, crypto domains, manifest directory, resource names, migrations path.
- **Country file**: a dated, versioned data file of DXCC entities, prefixes, exact calls and overrides.
- **Lookup result**: entity, code, primary prefix, continent, zones, position, WAE-only flag, WPX prefix, or "unknown".
- **Reference corpus**: callsigns with expected lookup results derived from the country file and hand-verified special cases, used to prove lookup correctness.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After War Machines adopts the kit, 100% of its existing automated tests pass with zero changed expectations, and zero players need to re-register or sign in again.
- **SC-002**: After adoption, no generic code exists in two places. A scan for the extracted modules finds them only in radio-kit.
- **SC-003**: Country lookup gives the expected result for 100% of the reference corpus (minimum 2,000 callsigns, including every special case in Edge Cases).
- **SC-004**: Classifying a 500-QSO upload batch, including country lookup and normalisation, completes within the server per-request budget recorded in each product's free-tier budget document.
- **SC-005**: A one-line fix in a shared module reaches both products by releasing one tag and bumping one dependency line in each product, with no other code edits.
- **SC-006**: A club that forks a product can build and deploy it from its own fork of radio-kit by changing only the dependency reference.
- **SC-007**: War Machines' production deployment after adoption completes with no downtime and no data change. Player counts, scores and leaderboards are identical before and after.

## Assumptions

- radio-kit will be a **public** GitHub repository under `m1dst`, matching War Machines' public, MIT-licensed model. The repository is created only with the owner's explicit authorisation (constitution, development workflow).
- Products consume source-form modules directly, with no package build step, matching War Machines' existing convention. The tooling detail is settled in this feature's plan.
- War Machines' existing tests are a sufficient regression suite for the extracted behaviour. Where coverage is thin (e.g. organiser tooling paths), characterisation tests are added in War Machines **before** extraction.
- The country file comes from the public AD1C country files. Its licence permits redistribution with attribution, which will be verified in the plan. Updating it is an organiser/maintainer action, never automatic at runtime.
- AD1C's `cty.dat` is the production country file (decision D9), and past contests are assumed to have used the same data (decision D11).
- SdarcFunctions' `PrefixProcessorService` is the port's starting point, not a parity target. Its known gaps (position overrides are ignored, and suffix designators are handled by trimming characters) are fixed in the kit.
- War Machines' database schema is unchanged by adoption. The kit's documented schema matches War Machines' existing tables.
- The kit's first release may contain only the P1 modules. P2/P3 modules follow in later releases without blocking Worked All feature 002.
- Scrabble (decision D6) is a future consumer. Nothing in this feature is built specifically for it.
