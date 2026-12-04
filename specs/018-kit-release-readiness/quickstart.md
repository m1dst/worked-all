# Quickstart: validating radio-kit release readiness

Folders: `KIT` = `L:\Projects\Radio\SDARC\radio-kit`, `WM` = `…\WarMachines` (branch
`011-adopt-radio-kit`), `WA` = `…\WorkedAll`. Run Vitest from PowerShell with the `L:` path.

## 1. The kit checks itself (US1)

```text
cd KIT
npm run lint            # no problems
npm run format:check    # all files match; src/auth/__golden__ unchanged (git diff is empty there)
npm run release:check -- --skip-tests
```

Expected: every step `✓` except "clean tree" while work is uncommitted. On a clean tree, all pass
and the owner's steps are printed, none run. In a scratch copy, add `Math.random()` to a file in
`src/ham/`: lint fails, and so does the release check, naming "lint".

## 2. Kit pin (US2)

```text
cd KIT && npx vitest run src/ops/kit-pin.test.ts
cd WA  && npm run check:kit-pin              # ✓ folder link (not released yet)
cd WA  && npm run check:kit-pin -- --strict  # ✗ folder link refused (exit 1)
cd WM  && npm run check:kit-pin
```

The test covers [contracts/checks.md](contracts/checks.md)'s cases with synthetic lock files.

## 3. Forkability, duplicates, identities (US3–US5)

```text
cd KIT && npx vitest run test/forkability.test.ts src/auth/identity.test.ts src/ops/no-duplicates.test.ts src/ops/isolation.test.ts
cd WA  && npm run check:no-duplicates
cd WM  && npm run check:no-duplicates
```

Expected: all pass on the real code; each test also plants a synthetic case and sees it fail.
`isolation.test.ts` shows a refused deploy leaves both databases' row counts and migrations
unchanged.

## 4. Products still green (FR-017)

```text
cd WM && npm run ci:local -- --skip-docker
cd WA && npm run typecheck && npm run lint && npm test && npm run build && npm run check:kit-link && npm run check:kit-pin && npm run check:no-duplicates
cd WA && npm run acceptance -- --no-browser   # AC2 and AC8 stay the owner's gaps; nothing new
cd KIT && npm test && npm run typecheck
```

## 5. Records (US6, SC-005, SC-007)

- `KIT/docs/decisions/` has 0001–0005; `KIT/.github/pull_request_template.md` exists.
- In `WA/specs/001-radio-kit-foundations/tasks.md`, every `- [ ]` line ends with a reason
  (owner step, blocked or superseded).
- `git log origin/main..HEAD` in KIT and WM shows only local commits; `git tag --contains HEAD`
  is empty in both.
