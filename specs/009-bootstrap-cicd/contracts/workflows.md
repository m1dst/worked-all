# Contract: GitHub Actions (009)

Third-party actions are pinned to full 40-character commit hashes, with the version in a comment.
No workflow uses `pull_request_target`. Default `permissions: contents: read`.

## `.github/workflows/ci.yml`: CI

- **On:** `pull_request`; `push` to `main`.
- **Concurrency:** `ci-${{ github.ref }}`, cancelling superseded pull-request runs.
- **Job `validate`** (ubuntu, ≤ 30 min):
  1. checkout (`fetch-depth: 0`);
  2. setup-node (`node-version-file: .nvmrc`, npm cache);
  3. **kit:** checkout `m1dst/radio-kit` at `vars.RADIO_KIT_REF || 'main'` with
     `secrets.RADIO_KIT_TOKEN` (`persist-credentials: false`), moved to `../radio-kit`; fails
     first with a guide link if the secret is empty, saying that a fork's pull request gets no
     secrets and can be checked only once the kit is public (or from a branch in the main
     repository);
  4. `npm ci`;
  5. lint, typecheck, `npm test`, build (bundle budget);
  6. `check:migrations -- --base <PR base or before>`, `check:portability`, `check:kit-link`,
     `check:workflows`;
  7. `check:rollback-note` (pull requests; reads the PR body from the event);
  8. `npm audit --audit-level=high`.
- **Job `e2e`** (ubuntu, ≤ 30 min): checkout, node, kit, `npm ci`,
  `npx playwright install --with-deps chromium`, `npm run test:e2e`; uploads the Playwright report
  on failure. Since 2026-12-18 a matrix of four shards (`--shard=${{ matrix.shard }}/4`,
  `fail-fast: false`), each ≤ 30 min, after one unsharded run reached the limit.
- **Job `rehearse`** (ubuntu, ≤ 20 min, since 2026-12-18; until then the last step of `e2e`):
  checkout, node, `npm ci`, `npx playwright install --with-deps chromium`, `npm run rehearse`.
- **Secrets read:** `RADIO_KIT_TOKEN` only.

## `.github/workflows/deploy.yml`: Deploy

- **On:** `workflow_run` (workflows `[CI]`, types `[completed]`, branches `[main]`);
  `workflow_dispatch`.
- **Concurrency:** `deploy-main`, not cancelled.
- **Job `preflight`** runs only if either:
  - `workflow_dispatch` on `refs/heads/main`; or
  - `workflow_run` with conclusion `success`, event `push`, and
    `head_repository.full_name == github.repository`.

  Output `configured`: `secrets.CLOUDFLARE_API_TOKEN != ''` and `vars.WA_INSTALLATION_ID != ''`.
  Otherwise it emits `::notice::Deployment isn't configured; see docs/CI.md` and succeeds.
- **Job `deploy`** (needs preflight, if configured; ≤ 30 min):
  1. checkout at `github.event.workflow_run.head_sha || github.sha`, `persist-credentials: false`,
     full history (the version's patch number is the commit count);
  2. node, kit, `npm ci`;
  3. `npm run deploy -- --ci` with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
     `WA_INSTALLATION_ID` and `WA_CUSTOM_DOMAIN` from secrets and variables;
  4. the deploy's summary (version, address, bookmark) goes to `$GITHUB_STEP_SUMMARY`.
- **Secrets read:** `RADIO_KIT_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

## The Cloudflare API token

This is documented in docs/CI.md. It is an account token with:
- Workers Scripts: Edit;
- D1: Edit;
- Account Settings: Read;
- Workers Routes: Edit (custom domain only);
- Zone: Read (custom domain only).

It is limited to the club's account.
