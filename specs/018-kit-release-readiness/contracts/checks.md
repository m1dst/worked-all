# Contract: the kit's release-readiness checks

All functions are exported from `@sdarc/radio-kit/ops` unless noted. All are offline. Exit codes:
0 pass, 1 problems found or bad input.

## `check-kit-pin`

```text
tsx node_modules/@sdarc/radio-kit/src/ops/check-kit-pin.ts [--strict] [--name @sdarc/radio-kit]
```

- Reads `package.json` and `package-lock.json` in the current folder.
- `kitPinProblems({ packageJson, packageLock, name, strict }) → { state: 'released' | 'pending' | 'refused', version?, problems: string[] }`.
- Output:
  - `✓ radio-kit v0.1.0 (lock pinned to <sha12>)`
  - `✓ radio-kit is a folder link (not released yet; strict mode refuses this)`
  - `✗ <problem>` per line, then exit 1.
- Refusals (one line each): `link:` or path spec; `latest`, a range or a version; a branch or bare
  commit; `#semver:`; a ref not `vX.Y.Z`; the lock's root spec differs; no lock entry; `resolved`
  without a 40-hex sha; lock `version` differs from the tag; more than one copy in the lock; in
  strict mode, a `file:` spec; no lock file.

## `check:no-duplicates` (each product)

```text
npm run check:no-duplicates
```

- `duplicateProblems({ kitRoot, productRoot, allowed }) → DuplicateFinding[]`.
- Scans the product's tracked `.ts`/`.tsx` files outside tests, fixtures, `node_modules` and
  `dist`. A file matches when name and normalised text equal a kit `src` file. A function matches
  when name and normalised body equal a function the kit exports.
- Output: `✗ <productPath>#<name> duplicates <kitPath>#<name>` per finding;
  `✓ no copies of radio-kit code (N files, M functions checked; K allowed adapters)`.

## Identity clashes (`@sdarc/radio-kit/auth`)

- `identityClashes(a, b) → { field: string; value: string }[]`, empty when clear.
- `assertNoIdentityClash(a, b)` throws `Error('Product identities clash: field=value, …')`.

## Installation guards (`@sdarc/radio-kit/ops`)

- `installationProblem(record: { product?: string } | null, identity) → string | null`:
  `This installation record belongs to <other> (<manifestDir>/installation.json), not <this>.`
- `databaseOwnerProblem(db: D1Database, firstMigration: string) → Promise<string | null>`:
  `Database <name> holds another product's data (first migration <found>, expected <firstMigration>). Nothing was changed.`
- Products call both before any change in setup and deploy, and report them in doctor.

## Forkability (kit test)

`test/forkability.test.ts` fails with `path:line rule: <redacted>` for each finding in `src/**` and
`scripts/**`: the kit's portability rules, `m1dst`, and `sdarc` in any case outside
`@sdarc/radio-kit`. Allowed: `src/auth/identities.ts` and the default country-file address.

## Release check

`npm run release:check [-- --skip-tests]`, steps in order: version, changelog, clean tree, tag,
**lint**, **format**, typecheck, tests. Each step prints `✓`/`✗` with its name.
