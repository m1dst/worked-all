# ADR-0020: radio-kit's first release, and switching Worked All to it

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 013 FR-007, FR-008 · **Research:** 013 R3, R4

## Context
The constitution (VI) wants shared code released with a version. Worked All has used radio-kit
through a local folder link (`file:../radio-kit`), a recorded exception, because the kit had no
release. CI can't install a folder link. D5 settled the target: a git tag on the private
repository (`github:m1dst/radio-kit#vX.Y.Z`), read with a read-only token.

Two facts shaped the switch:
- pushing and tagging are outward steps that only the owner takes (009 FR-020);
- npm 12 refuses git dependencies by default (`allow-git=none`). The tagged kit can't install
  without allowing them, which 013's switch rehearsal found.

## Decision
- **radio-kit 0.1.0.** The version leaves `-dev`, and the changelog's work becomes
  `## 0.1.0 — <date>`.
- **`npm run release:check`** in the kit checks:
  - the version;
  - the changelog heading;
  - a clean tree;
  - that the tag doesn't exist yet;
  - typecheck and tests.

  It then prints the owner's steps: push, tag, push the tag, add the token. It runs none of them.
  `npm version` was rejected because it creates the tag itself.
- **`npm run kit:switch -- --tag vX.Y.Z`** in Worked All:
  1. resolves the tag with `git ls-remote` first, and changes nothing when it can't;
  2. rewrites the one dependency;
  3. adds `allow-git=root` to `.npmrc`, which allows only git dependencies named in Worked All's
     own `package.json`, never a dependency's dependencies;
  4. runs `npm install`, and restores all three files byte for byte if that fails.

  The token reaches git only through `GIT_CONFIG_*` environment variables, the same URL rewrite
  CI uses, and is scrubbed from any output.
- **After the switch**, `check:kit-link` (009 FR-016) refuses a change back to a folder link.

## Consequences
- **Testing before the tag exists.** The switch is tested against a local bare copy of the kit,
  tagged there only. A full switch with `npm test` ran in a throwaway worktree on 2026-12-03: the
  suite passes against the switched kit. The real switch is a runbook step after the owner tags
  (docs/LAUNCH.md).
- **`allow-git=root` on older npm.** An npm that doesn't know the setting ignores it, at most with
  a warning, and fetches git dependencies as before. This was checked on npm 12.2.3 only. CI's npm
  is the one that comes with its Node version, so check the first CI run after the switch.
- **The kit's `ops` tests** now allow 60 s each, because they start local Wrangler databases and
  timed out at 5 s on a busy machine.
- **Lint.** radio-kit still has no ESLint configuration, so its release check doesn't lint. The
  changelog lists this as a known gap.
  - *Update 2026-12-04 (018):* closed. The kit has lint rules, and the release check runs lint and
    the format check; the "known gap" entry is gone from the changelog.
