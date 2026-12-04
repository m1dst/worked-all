# Contract: `npm run watch`

## `npm run watch -- …`

```text
npm run watch -- [--summary] [--print] [--local [--config <file>] [--persist-to <dir>] | --ci] [--json]
```

The command is `scripts/watch.ts` (Node wiring); its logic is `scripts/watch/run.ts` (`runWatch`),
and the remote database is opened by `scripts/watch/remote.ts`.

| Option | Meaning |
|---|---|
| (none) | The daily check against the installation in `.wa/installation.json` (remote), updating the notice |
| `--summary` | The weekly summary instead of the check |
| `--print` | Build and print the plan and the Markdown. Touch no issue, and need no GitHub token |
| `--local` | Read the local development database (`wrangler.dev.generated.jsonc`). Implies `--print` unless a tracker is injected in tests |
| `--ci` | Take the installation from `WA_INSTALLATION_ID` and `CLOUDFLARE_ACCOUNT_ID`, as `deploy --ci` does. The GitHub repository comes from `GITHUB_REPOSITORY`, and the token from `GITHUB_TOKEN` |
| `--config`, `--persist-to` | With `--local` only: another local database (the season rehearsal's) |
| `--json` | Print `{ plan, actions | summary }` as JSON |

## Behaviour

1. **Read.**
   - Open the database through `openDb` and wrap it in `readOnlyDb`.
   - Run `statusReport` (or `summaryReport`), with no backup folder in `--ci` (backups come from
     the audit log, research R5).
   - The time is `cliNow`, so `WA_TEST_NOW` is refused with `--ci`.
2. **If reading fails** (no token, no database, a migration missing):
   - the action becomes the single code `site-unreadable`, with the scrubbed error;
   - the notice is opened or updated as for any action;
   - the exit code is 1.
3. **Plan.** `planNotice(openNotice, actions)` gives one of `none`, `open`, `comment`, `edit` or
   `close` (research R4). The summary always gives `comment`, on that year's summary issue, which
   is created if missing.
4. **Scan.** Every Markdown text is checked by `assertNoPersonalData`: no callsign pattern (003's
   `scrub` pattern) and no email address. On a hit:
   - the text is replaced by the fixed `watch-withheld` notice (or a withheld summary comment),
     which is planned and sent as usual (research R13);
   - the exit code is 3.

   The refused text is never sent or logged.
5. **Send** (unless `--print`), through `IssueTracker`.
6. **Keepalive** (with `--ci`): enable `watch.yml`. A failure is a warning, not an error.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Done: nothing needed, or the notice or summary was updated |
| 1 | The site couldn't be read. The notice says so |
| 2 | Usage error |
| 3 | The personal-data scan refused the text, and a `watch-withheld` notice was sent instead |
| 4 | GitHub refused, for example a missing permission. The error goes to the run's log |

## `IssueTracker`

```ts
interface IssueTracker {
  findOpen(marker: string): Promise<{ number: number; body: string } | null>;
  create(title: string, body: string): Promise<number>;
  edit(number: number, title: string, body: string): Promise<void>;
  comment(number: number, body: string): Promise<void>;
  close(number: number): Promise<void>;
  keepalive(workflowFile: string): Promise<void>;
}
```

- `githubTracker({ repository, token, fetch })`: the REST API (`/repos/{r}/issues`, `…/comments`,
  `…/actions/workflows/{file}/enable`). `findOpen` lists open issues created by
  `github-actions[bot]`, and matches the marker on the body's first line.
- `fakeTracker()`: in memory, recording every call for tests.

## Output (text)

```text
Season watch: 2 things need you (notice #12: commented)
- uploads-paused: uploads are paused until midnight UTC: …
- job-failing:members-sync: members-sync has failed 3 runs in a row: fetch failed (<url>)
```

or `Season watch: nothing needs you (notice #12 closed)` / `(no notice open)`.
