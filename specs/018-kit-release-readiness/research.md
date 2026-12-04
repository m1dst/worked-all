# Research: radio-kit release readiness

Survey of the three repositories on 2026-12-04: radio-kit at `0c4201a`, War Machines at `cad174b`
(branch `011-adopt-radio-kit`), Worked All at `6aef569`.

## R1. Lint rules for the kit

- **Decision:** a flat config copied from War Machines' `eslint.config.js` (recommended JavaScript and
  TypeScript rules; unused variables allowed with a leading `_`; `no-explicit-any` and
  `no-namespace` off; constant loop conditions allowed). For `src/**` except tests, add Worked All's
  engine bans: `no-eval`, `no-new-func`, `Function` as a global, and `Math.random`. Ignore
  `node_modules`, `.cache`, `.wrangler`, `coverage` and the fixture folders.
- **Rationale:** a trial run of War Machines' rules on the kit finds one problem, in the untracked
  `.cache/probe.ts`. The kit's code has no `eval`, `new Function` or `Math.random` outside tests.
  So lint lands with no code changes, and FR-001's "no behaviour change" holds.
- **Alternatives:** Worked All's config (it adds React hooks rules for its site only, and the clock
  bans, which would wrongly hit the kit's ops code that must read the clock); lint only `src`
  (scripts and tests deserve the same checks).

## R2. Formatting

- **Decision:** add the golden folder `src/auth/__golden__/` and `fixtures/` to `.prettierignore`,
  then run the formatter over the 19 remaining files in one commit with no other change. Before
  committing, the kit's tests and typecheck run, and a whitespace-insensitive diff shows only
  layout.
- **Rationale:** `src/auth/__golden__/war-machines.json` is compared byte for byte (the 001
  credential characterisation). Reformatting it would be editing a snapshot by hand.
- **Alternatives:** reformatting the golden and recapturing it: a recapture needs a reason, and
  formatting isn't one.

## R3. The release check gains lint and format

- **Decision:** `scripts/release-check.ts` runs `npm run lint` and `npm run format:check` between
  the tag check and typecheck, through the same injected runner its test already uses.
  `--skip-tests` still skips only the tests. The changelog's "Known gaps" entry is removed, and
  Worked All's ADR-0020 gets a dated note that the gap is closed (ADRs aren't rewritten).
- **Alternatives:** a separate `verify` script: two commands for the owner to remember.

## R4. The kit-pin check

- **Decision:** `src/ops/kit-pin.ts` exports `kitPinProblems({ packageJson, packageLock, name,
  mode })` and a runnable `check-kit-pin.ts` (`--strict`). It follows 001 `contracts/releases.md`:
  - **spec:** must be `<git source>#vX.Y.Z`, where the git source is `github:<owner>/<repo>`,
    `git+https://…` or `git+ssh://…`. It fails for `link:`, a path, `latest`, a range, a branch,
    a bare commit or `#semver:`. A `file:` spec is **pending** in local mode (pass, with a note)
    and fails in strict mode;
  - **lock:** the root package's dependency spec equals `package.json`'s; the kit's entry
    (`node_modules/<name>`) exists, has `resolved` ending in `#<40-hex sha>`, and has `version`
    equal to the tag's `X.Y.Z`;
  - **one copy:** no other `node_modules/**/<name>` entry in the lock.

  The owner name isn't hard-coded (forks, constitution II). No network is used: whether the tag
  exists is checked by Worked All's switch command (013), and the lock's sha pins it.
- **Rationale:** with the lock version equal to the tag's version and a full sha, a moved tag or a
  stray branch can't slip through offline.
- **Alternatives:** resolving the tag with `git ls-remote` (network, a token in CI, and it already
  happens at the switch).

## R5. Where the products run it

- **Decision:**
  - **Worked All:** `check:kit-pin` in `package.json`, and a step in the hosted CI file next to
    `check:kit-link`, **in local mode**. Local mode passes on the folder link, so the hosted run
    stays green before the tag. Strict mode is the owner's switch, written in LAUNCH.md. (The
    acceptance audit isn't the place: it checks WORKED_ALL_SPEC §13.)
  - **War Machines:** `check:kit-pin` in `package.json`, a step in `scripts/ci-local.ts` and in
    `.github/workflows/ci.yml`, both in local mode, keeping `ci-checks.test.ts`'s "ci:local stays
    in sync with ci.yml" test true.
- **Rationale:** FR-007 says hosted CI MAY name the step but not switch it to strict mode.
- **Gap found in analysis (I1):** Worked All's hosted CI checks the kit out beside the repository
  (token-gated `radio-kit token`, `radio-kit checkout`, `radio-kit install` steps), so a folder link
  installs there. War Machines' `ci.yml` has no such steps: since 017 stage 1 its hosted `npm ci`
  would fail on `file:../radio-kit`. 018 gives War Machines' `ci.yml` the same three token-gated
  steps (pinned actions, `persist-credentials: false`, the ref from `vars.RADIO_KIT_REF`, default
  `main`), and updates `ci-checks.test.ts`. `ci:local` runs beside the local kit already, so it
  needs no change for this. `deploy.yml` needs the same steps; they are added there too, so a
  deploy after the owner's push can build. All of it is replaced by the plain tag install at the
  owner's switch.

## R6. Forkability

- **Decision:** `test/forkability.test.ts` scans every tracked file under `src/` and `scripts/`,
  tests in `src/` included (only `test/fixtures/` and `src/**/__golden__/` are skipped), so test
  data must use a placeholder owner such as `github:example/radio-kit#v0.1.0`. It scans with the kit's portability rules (`KIT_RULES`: tokens, account and
  database ids, installation addresses), plus a rule for the owner's account names (`m1dst`) and
  the club's name (`SDARC`, any case) outside the package's own scope name (`@sdarc/radio-kit`).
  Allowed by name: the default country-file address, and `src/auth/identities.ts` (the two frozen
  identities). Comments citing Worked All and War Machines features are provenance and allowed:
  the products are public names, not installation details.
- **Rationale:** today the kit's code has no `m1dst` and no `sdarc` outside the scope name, so the
  scan passes as it lands. 001 `contracts/releases.md` allows `m1dst` in the README and LICENSE,
  which aren't scanned.

## R7. No duplicates

- **Decision:** `src/ops/no-duplicates.ts` with `duplicateProblems({ kitRoot, productRoot, allowed })`,
  using the TypeScript compiler API (already a dev dependency of both products and the kit):
  - **files:** a product `.ts`/`.tsx` file whose name and comment-and-whitespace-normalised text
    equal a kit `src` file;
  - **functions:** a top-level function (declaration, or a `const` arrow or function expression)
    in a product whose name and normalised body equal a function the kit exports.

  Tests, `node_modules`, `dist` and fixtures are skipped. `allowed` lists `path` (and optionally a
  function name) with a reason. Each product runs it through `check:no-duplicates`; it reads the
  kit from `node_modules/@sdarc/radio-kit`.
- **Rationale:** names alone give false hits (War Machines' `scripts/lib/d1.ts`, a wrapper that
  calls the kit's `restoreBackup` from its own `main`), so the body must match too.
- **Alternatives:** a name-only grep (001 T085's wording): noisy; similar-code detection: out of
  scope (spec Assumptions).

## R8. Identity clashes

- **Decision:** `identityClashes(a, b)` in `src/auth/identity.ts` returns the shared values among
  `productId`, `keyPrefix`, `cryptoDomain`, `sessionCookie`, `manifestDir`, `backup.extension`,
  `backup.cryptoDomain` and `backup.magic`. A test pins the two real identities as clash-free, and
  War Machines' kit-layout magic `WMBAK2` against Worked All's.
- **Rationale:** these are exactly the values that decide which product a key, cookie, verifier,
  record or backup belongs to (001 `contracts/product-identity.md` rule 1).

## R9. One product's tools never act on the other's installation

- **Decision:** two guards, both refusing before any change:
  1. **The record.** Installation records gain an optional `product` field, written by setup from
     018. `installationProblem(record, identity)` refuses a record whose `product` differs. A record
     without one is read by its folder (`.wm` or `.wa`), which already names the product.
  2. **The database.** Both products name the database `<installationId>-db`, so two installations
     with the same id would share one. Before deploy or setup applies migrations to an existing
     database, `databaseOwner(db, firstMigration)` reads the first row of `d1_migrations`: empty
     or this product's first migration (War Machines `0001_initial.sql`, Worked All
     `0001_refdata.sql`) passes; another name refuses, naming it. The Worker lives under the same
     id, so guarding the database guards the Worker deploy too.

  `isolation.test.ts` in the kit runs both guards against two local databases migrated with
  synthetic migration sets, and checks that the refused run made no change (row counts and
  migration list unchanged).
- **Rationale:** no new table, row or Worker variable, so no data change and no change to the
  generated Wrangler config (War Machines' ops snapshots stay as they are). The first migration
  name is fixed forever because migrations are forward-only.
- **Alternatives:** a product row in `settings` (a data change on every installation); a
  `PRODUCT_ID` Worker variable (changes both templates and War Machines' snapshots, and needs a
  remote read of the Worker's settings).

## R10. Kit decision records

- **Decision:** five ADRs in `radio-kit/docs/decisions/`, each restating a decision already made,
  with its source:
  - 0001 one package with subpath exports (001 R1);
  - 0002 TypeScript source, no build (001 R2);
  - 0003 tag pinning and the kit-pin check (001 R3, Worked All ADR-0020, 018 R4);
  - 0004 product identity (001 R4, 018 R8–R9);
  - 0005 the country file is never committed (001 R6).
- **Alternatives:** moving Worked All's ADRs: they record Worked All's own decisions too.

## R11. Pull-request template

- **Decision:** `radio-kit/.github/pull_request_template.md`: Summary, Modules touched, Consumer
  impact (none / additive / breaking, and the action needed), Tests, a changelog checkbox, and
  `## Rollback`. No workflow file: hosted CI for the kit needs the repository pushed (owner).

## R12. Reconciling 001

- **Decision:** go through every open 001 task. For each one:
  - done by a later feature: tick it, naming the feature and its evidence (commit, file or test);
  - done by 018: tick it;
  - still open: say why (owner step, blocked or superseded).

  The task list says repeatedly that work was done "locally by Worked All NNN", so the evidence is
  in those features' tasks and commits. Worked All's TRACEABILITY gains an 018 section.

## R13. Differences

Lint and formatting need no code change (R1, R2). The guards in R9 refuse only cases that would
damage the other product's data today. Any difference that implementation finds anyway is put to
the owner, as in 017.
