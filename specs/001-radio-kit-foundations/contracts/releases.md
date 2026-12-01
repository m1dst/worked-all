# Contract: Releases, pinning and adoption

## Versioning

- Tags `vMAJOR.MINOR.PATCH`, created only from a green `main`. A tag is never moved or deleted.
- While `0.x`, a breaking change bumps MINOR. From `1.0.0`, it bumps MAJOR.
- `CHANGELOG.md` has one section per release. Every entry names the module and its kind
  (`fix` / `feature` / `breaking`), and gives a **Consumer action** for anything breaking.

## Consumer dependency

```json
"dependencies": { "@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0" }
```

`package-lock.json` must contain the resolved `git+https://…#<40-char sha>`.

## `check-kit-pin` (FR-004), run in each product's CI

`tsx node_modules/@sdarc/radio-kit/src/ops/check-kit-pin.ts` exits non-zero, naming the problem, if:

- the spec is `file:`, `link:`, a path, `latest`, a branch name, or a `#semver:` range;
- the spec's ref is not of the form `vX.Y.Z`;
- the lock entry is missing or not pinned to a full commit SHA;
- a second copy of the kit appears anywhere in the lock (duplicate install).

## Adoption procedure (per product, per release)

1. Read the changelog and apply any consumer actions.
2. Bump the tag in `package.json` and run `npm install`.
3. Run the product's full CI. For War Machines also run the adoption checks in [../quickstart.md](../quickstart.md).
4. Merge with a PR that names the kit version and, for War Machines, carries a Rollback section
   (revert the bump commit; no data migration is involved).

## Forks (SC-006)

A club forking a product may fork radio-kit too and change only the dependency's
`github:<owner>/radio-kit#vX.Y.Z`. The kit contains no references to `m1dst` outside its
README, LICENSE and the default country-file URL.
