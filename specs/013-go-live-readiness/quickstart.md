# Quickstart: validating Go-Live Readiness

Everything here is local. Nothing pushes, tags, creates a repository or touches a real Cloudflare
account (FR-010).

## Prerequisites

- `npm ci` in Worked All, with `../radio-kit` beside it;
- Playwright browsers installed (`npx playwright install chromium`);
- no `.wa/installation.json` is needed: the tests use the fake account.

## 1. Launch check (US1, SC-001)

```sh
npx vitest run --project admin-node scripts/ops/launch-check.node.test.ts
```

The tests pass when:
- a prepared installation on the fake account gives all ✓ and exit 0;
- each of at least 10 conditions, broken one at a time, gives ✗ (or ! where non-blocking) with a
  `fix:`, and exit 1 for blocking ones;
- the read-only D1 and the read allow-list record no write attempt;
- before 1 January a published contest passes, and after it, published fails.

Against the local development database:

```sh
npm run dev -- --setup-only
npm run launch-check -- --local
```

On a fresh local database this exits 1, naming the country file, the lists, the contest and the
backup, each with its fix.

## 2. Season rehearsal (US2, SC-002, SC-003)

```sh
npm run rehearse
```

It finishes in under 10 minutes. `test-results/rehearsal/report.md` lists twelve passed steps
with timings, and the rebuild and restore comparisons show "identical". To see the failure
report, break a step: for example, set the expected leader to the wrong callsign through
`REHEARSAL_BREAK=6`. The report then names step 6 with its expected and actual results, and steps
7–12 as "not run".

## 3. radio-kit 0.1.0 and the switch (US3, SC-005)

```sh
cd ../radio-kit && npm run release:check     # all ✓, then the owner's steps
cd ../WorkedAll && npx vitest run --project admin-node scripts/ops/switch-kit.node.test.ts
```

The full switch against a stand-in, in a throwaway worktree, so the main checkout is untouched:

```sh
git clone --bare ../radio-kit "$TMP/kit.git" && git -C "$TMP/kit.git" tag v0.1.0 main
git worktree add "$TMP/wa-switch" HEAD
cd "$TMP/wa-switch" && npm run kit:switch -- --tag v0.1.0 --repo "$TMP/kit.git" && npm test
npm run kit:switch -- --tag v9.9.9 --repo "$TMP/kit.git"   # ✗ tag v9.9.9 not found; nothing changed
```

The tag is created on the *temporary bare copy* only, never in `../radio-kit`. Afterwards:
`git worktree remove "$TMP/wa-switch"`.

## 4. Launch runbook (US4, SC-004)

```sh
npx vitest run --project admin-node scripts/ops/launch-runbook.node.test.ts
```

This passes when every step has its six fields with ordered dates, every named command exists,
outward steps say "owner approval", and every OPERATIONS.md follow-up is covered.

## 5. The gate

```sh
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
npm run check:workflows && npm run check:portability && npm run check:kit-link
npm run test:e2e && npm run rehearse
git status   # only intended files; nothing under .wa/, backups/, data/private/
```
