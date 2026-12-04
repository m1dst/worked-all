# Quickstart: War Machines on radio-kit

Run from `L:\Projects\Radio\SDARC`. On Windows, run Vitest from PowerShell with the upper-case
`L:` path. Nothing here pushes, tags or deploys.

## 0. Before anything moves

```sh
cd WarMachines
git switch -c 011-adopt-radio-kit
npm run ci:local -- --skip-docker            # the baseline: record the result
npx tsx scripts/characterise-shared.ts       # writes scripts/test/__characterisation__/
cd ../radio-kit && npm test                   # the baseline
```

Expect:
- War Machines' checks green;
- five snapshot files ([contracts/characterisation.md](contracts/characterisation.md));
- the kit's tests green.

## 1. Log reading

```sh
cd radio-kit && npx vitest run src/ham/war-machines-characterisation.test.ts
cd ../WarMachines && npm install && npm run ci:local -- --skip-docker
```

Expect:
- the kit matches every snapshot, except the named D1 and D2 inputs
  ([contracts/differences.md](contracts/differences.md));
- `packages/adif-parser/` and the moved `packages/shared/src/*` files are gone;
- `git diff 048f1ea -- '*.test.ts' 'tests/**'` shows only import changes and the D1 and D2 test
  updates.

## 2. Sign-in, web service and uploads

```sh
cd WarMachines && npm run ci:local -- --skip-docker
npx vitest run --project worker apps/worker/test/auth.test.ts apps/worker/test/imports.test.ts
```

Expect:
- sign-in tests unchanged and green;
- the import tests updated to the kit's wire format ([contracts/import-api.md](contracts/import-api.md)) and green;
- in the e2e upload test, the results panel shows each game's score after an upload.

## 3. The organiser's tools

```sh
cd WarMachines && npx vitest run --project scripts scripts/test/characterise-ops.test.ts
npm run deploy:dry-run
npm run ci:local -- --skip-docker
```

Expect:
- the dry run, the generated configuration and the installation record match the stage 0
  snapshots;
- a backup round trip restores;
- a Worked All backup and an old `WMBAK1` file are refused.

## 4. Rollback

In a throwaway worktree, so the branch itself is never touched:

```sh
cd WarMachines
git worktree add ../wm-revert-check 011-adopt-radio-kit --detach
cd ../wm-revert-check && npm install
git revert --no-edit <stage-3 commits> && npm run ci:local -- --skip-docker
git revert --no-edit <stage-2 commits> && npm run ci:local -- --skip-docker
git revert --no-edit <stage-1 commits> && npm run ci:local -- --skip-docker
cd ../WarMachines && git worktree remove --force ../wm-revert-check
```

Expect green after each revert, latest stage first.

## 5. Worked All, and the kit, at the end

```sh
cd radio-kit && npm test && git status --short && git log origin/main..HEAD --oneline
cd ../WorkedAll && npm run typecheck && npm run lint && npm test && npm run acceptance -- --no-browser
cd ../WarMachines && git status --short && git log --oneline origin/main..HEAD
```

Expect:
- everything green;
- the acceptance audit as before (AC2 and AC8 are the owner's gaps);
- local commits only, in both War Machines and the kit.
