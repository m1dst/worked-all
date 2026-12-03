# CLI contracts: Go-Live Readiness

All of these commands follow 009's conventions:
- ✓ is fine, ! is advice or a warning, ✗ is a failure, ? means it couldn't check;
- `fix:` lines;
- exit 0 means ok, 1 means a failure, 2 means a usage error;
- secrets are names only.

## `npm run launch-check -- [--contest <id>] [--local] [--json] [--now <ISO>]`

Read only (FR-002). It reports the launch conditions of [data-model.md](../data-model.md).

| Option | Meaning |
|---|---|
| `--contest <id>` | the contest that must be ready (default `wae-2027`) |
| `--local` | check the local development database and the local site. No Cloudflare or GitHub calls. |
| `--json` | the launch check result as JSON |
| `--now <ISO>` | evaluate "before/after the start" and the ages at this time (default: now) |

Without `--local`, it uses `.wa/installation.json` and the signed-in Wrangler account. In
development this is only ever the fake account (tests). Against SDARC's real account it is an
owner-approved runbook step.

Output (example, before the start):

```text
Launch check for wae-2027 (installation sdarc-7f3a, 2026-12-27T10:00Z)

Site
  ✓ Health: https://workedall.sdarc.net answers
  ✓ Version: 0.13.0 (the last deploy)
Cloudflare
  ✓ Database: worked-all-sdarc reachable
  ✓ Migrations: all applied
  ✓ Worker secrets: IP_HASH_SALT, TURNSTILE_SECRET_KEY
Season
  ✓ Country file: 2026-12-18 (9 days old)
  ✓ Members list: 212 entries
  ! Invited list: 0 entries
      fix: npm run refdata -- list import invited --group <club> <file> --reason "…"
  ✓ Club: SDARC, registration "lists"
  ✓ WAE 2027: published (opens 2027-01-01 00:00 UTC)
  ✓ Dates: 2027-01-01 → 2027-11-30, uploads close 2027-12-05 (confirm against D1)
Safety
  ✗ Backup: newest is 12 days old (needs ≤ 7)
      fix: npm run backup
  ✓ Recovery bookmark: recorded at the last deploy (2026-12-15)
  ✓ Custom domain: workedall.sdarc.net answers
GitHub
  ? Secrets: can't check (no GitHub remote or gh not installed)
      fix: see docs/CI.md#secrets-and-variables

1 blocking problem. Not ready to launch.
```

Never:
- a write statement to D1;
- a Wrangler subcommand outside the read allow-list (research R1);
- a secret value read;
- a file written.

## `npm run rehearse [-- <playwright options>]`

It runs `playwright test -c playwright.rehearsal.config.ts`: a fresh local installation on port
8790 and twelve serial steps (research R2). It writes `test-results/rehearsal/report.md` and
`report.json`. Exit 0 only when every step passes. It uses synthetic data only and makes no
network calls beyond localhost.

## `npm run kit:switch -- --tag <vX.Y.Z> [--repo <url-or-path>]`

| Case | Result |
|---|---|
| Tag found, install succeeds | dependency → `github:m1dst/radio-kit#<tag>`, or `git+file://<path>#<tag>` for a local `--repo`; lockfile updated; prints "run npm test, then commit package.json and package-lock.json"; exit 0 |
| Tag not found | `✗ tag <tag> not found in <repo>`; nothing changed; exit 1 |
| Access denied | `✗ can't read <repo>: set RADIO_KIT_TOKEN (docs/INSTALL.md#radio-kit-access)`; nothing changed; exit 1 |
| Install fails | package.json and package-lock.json restored byte for byte; exit 1 |
| Bad arguments | usage; exit 2 |

The token is read from `RADIO_KIT_TOKEN` or `GITHUB_TOKEN`. It is passed to git only through
`GIT_CONFIG_*` environment variables, and never printed, written or put on argv.

## radio-kit: `npm run release:check [-- --skip-tests]`

In `../radio-kit`, local and read only. It checks:
- the version (strict semver);
- the changelog heading;
- a clean tree;
- that the tag doesn't yet exist;
- typecheck and tests.

Then it prints:

```text
✓ version 0.1.0
✓ CHANGELOG.md has "## 0.1.0 — 2026-12-04"
✓ working tree clean
✓ tag v0.1.0 not yet created
✓ typecheck and tests pass

Ready. The owner's steps (each needs owner approval):
  git push origin main
  git tag -a v0.1.0 -m "radio-kit 0.1.0"
  git push origin v0.1.0
  add RADIO_KIT_TOKEN to Worked All's repository (docs/CI.md)
```

## `docs/LAUNCH.md` step format

See data-model "Runbook step" and research R5. `scripts/ops/launch-runbook.node.test.ts` enforces
it.
