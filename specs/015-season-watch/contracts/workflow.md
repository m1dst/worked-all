# Contract: `.github/workflows/watch.yml`

```yaml
# Season watch: see specs/015-season-watch and docs/OPERATIONS.md#the-season-watch.
name: Season watch

on:
  schedule:
    - cron: '0 6 * * *'   # daily check
    - cron: '0 7 * * 1'   # weekly summary (Mondays)
  workflow_dispatch:
    inputs:
      mode:
        type: choice
        options: [check, summary, print]
        default: print

permissions:
  contents: read

concurrency:
  group: season-watch
  cancel-in-progress: false

jobs:
  preflight:
    if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)
    # outputs.configured: token + installation set and vars.WA_WATCH != 'off'; otherwise a ::notice::
  watch:
    needs: preflight
    if: needs.preflight.outputs.configured == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
      issues: write
      actions: write
    steps:
      # checkout (pinned, persist-credentials: false), setup-node, the radio-kit token guard,
      # radio-kit checkout and install (as deploy.yml), npm ci, then:
      - name: Watch
        run: npm run watch -- --ci $WATCH_ARGS
        env:
          WATCH_ARGS: ${{ (github.event.schedule == '0 7 * * 1' || inputs.mode == 'summary') && '--summary' || (inputs.mode == 'print' && '--print' || '') }}
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ vars.CLOUDFLARE_ACCOUNT_ID || secrets.CLOUDFLARE_ACCOUNT_ID }}
          WA_INSTALLATION_ID: ${{ vars.WA_INSTALLATION_ID }}
          GITHUB_TOKEN: ${{ github.token }}
```

## Rules added to `check:workflows` (`workflow-rules.ts`)

- `Workflows` gains `watch`. A missing `watch.yml` is a problem.
- The common rules apply:
  - pinned actions with version comments;
  - top-level `permissions: contents: read`;
  - no `pull_request_target`;
  - no secret directly in `run:`;
  - the kit steps before `npm ci`.
- **The write rule:** `watch.yml` may contain `issues: write` and `actions: write`, only inside the
  `watch` job's `permissions:`. Any other `: write`, or these two at the top level, is a problem.
  `ci.yml` and `deploy.yml` keep "no write at all".
- The triggers are exactly `schedule` and `workflow_dispatch`, with no `pull_request` and no
  `push`.
- The `watch` job runs `npm run watch -- --ci`, and depends on a preflight that reads
  `vars.WA_WATCH`.
- `ci.yml` keeps running `npm run check:workflows`, which now reads three files.
