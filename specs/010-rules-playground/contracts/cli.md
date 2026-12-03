# Contract: `npm run playground` (010)

```text
npm run playground -- [--port <n>] [--no-open] [--rebuild]
```

| Option | Meaning | Default |
|---|---|---|
| `--port <n>` | local port | 8790 (the next free one if taken) |
| `--no-open` | don't open the browser | opens it |
| `--rebuild` | rebuild the site first | rebuild only when `apps/web/dist` is missing or older than `apps/web/src` |

**Output:** the address (`http://127.0.0.1:<port>/playground`), the country data used (`cty.dat
VER… from .cache/cty.dat`, or "synthetic test data: results are not real"), and the drafts folder.
Ctrl+C stops it.

**Exit codes:** 0 when stopped, 1 when it can't start (port, build), 2 for a usage error.

It needs no Cloudflare account, no sign-in and no network. It works on Windows, macOS and Linux
(009 FR-019).
