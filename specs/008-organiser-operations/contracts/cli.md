# Contract: Admin CLI (008)

```text
npm run admin -- <group> <command> [arguments] [options]
npm run admin                      # the groups
npm run admin -- help <group>      # a group's commands
```

**Common options** (as `npm run entrants`):
- `--env local|remote` (default local);
- `--as <name>` (audit `organiser:<name>`);
- `--config <wrangler config>`, `--persist-to <dir>`;
- `--json`;
- `--yes` (skip confirmations; never skips typed confirmations except where `--confirm <value>`
  supplies them).

**Rules:**
- Writes need `--reason "…"` (≤ 300 characters).
- A write against `--env remote` asks "This writes to the club's live database (<name>). Continue?"
  unless `--yes`.
- Exit codes: 0 success, 1 refused, 2 usage error.
- An unknown group or command prints usage and "Did you mean <closest>?".

## Groups delegated to existing commands (unchanged behaviour)

| `admin` group | Runs | Commands (see each feature's contract) |
|---|---|---|
| `entrants`, `recovery`, `aliases`, `entries`, `registration`, `allowlist`, `settings` | `npm run entrants` | 004 contracts/cli.md |
| `country`, `members`, `lists` | `npm run refdata` | 003 contracts |
| `contest register`, `contest pin` | `npm run refdata -- contest …` | 003/004 |
| `contest explain`, `contest score` | `npm run contest` | 002 |
| `scoring` | `npm run scoring` | 005/006 |
| `archive` | `npm run archive` | 006 |
| `results` | `npm run results` | 007 |

## New commands

| Command | Effect |
|---|---|
| `status` | The read-only overview (research R3; data-model "Status report"). Lines needing action start with "Action:". `--json` returns the report |
| `contest new --from <preset or contest id> --id <new-id> [--year <yyyy>] [--title "…"] [--out <file>]` | Writes a moved rules file (default `data/private/contests/<new-id>.json`, git-ignored) and validates it. Refuses an `--out` git doesn't ignore, and an existing id or file unless `--force`. Writes no database |
| `contest check <file>…` | Every error and warning, with path and message, or "valid". Exit 1 on errors |
| `contest rules <file or contest id>` | The generated rules page as text, using the chosen database's reference data |
| `contest draft <file> --reason` | Registers the file as a draft (refdata `contest register --status draft`) |
| `contest publish <id> --reason` | Draft → published, after confirmation naming the contest; refused with validation errors |
| `contest preview <file or id> [--logs <files or folder>] [--stored] [--board <id>] [--top <n>]` | Per board: rank, callsign, total (top 20 by default); award winners; not-counted reasons with counts. Read only. At least one of `--logs`/`--stored` |
| `contest amend <id> <file> --reason [--now]` | Shows the diff summary, the rules-text diff and the projected standings (current versus amended: rank and total changes, award winners), then asks to type the contest id; applies (research R6). `--now` runs the re-scoring jobs locally before returning |
| `backup [--out <dir>] [--encrypt]` | Exports the chosen database with a manifest (data-model "Manifest"). Refuses an output folder git doesn't ignore. `--encrypt` asks for a passphrase twice. Without it, a remote backup warns that the file holds personal data unencrypted |
| `restore --file <backup> [--force-overwrite] [--confirm <database>] [--dry-run]` | Research R7: verifies, refuses a backup with migrations unknown here, classifies the target, takes a pre-restore backup, restores, migrates and verifies. `--dry-run` stops after verifying the file and classifying the target. A failure after the first change prints the pre-restore backup's path and the command to put it back |

**npm scripts**: `admin` (`tsx scripts/admin.ts`), `backup` and `restore` (aliases of the admin
commands).

## Kit API (`@sdarc/radio-kit/ops`)

```ts
createBackup(opts: {
  product: { name: string; format: string; version: string; fileStem: string };
  configPath: string; binding: string; remote: boolean; persistTo?: string;
  outDir: string; passphrase?: string; now?: Date; wrangler?: WranglerRunner;
}): Promise<{ file: string; manifestFile: string; manifest: BackupManifest }>

restoreBackup(opts: {
  product: { name: string; format: string; version: string; keyTables: string[] };
  file: string; configPath: string; binding: string; remote: boolean; persistTo?: string;
  migrationsDir: string; passphrase?: string; forceOverwrite?: boolean; confirmName?: string;
  preBackupDir: string; dryRun?: boolean; wrangler?: WranglerRunner;
}): Promise<RestoreReport>
// RestoreReport.failed?: { step; message; preRestoreFile?: string; recoverCommand?: string }
// Refuses (before any change) a manifest whose migrations aren't all in migrationsDir.

encryptBackup(plain: Uint8Array, passphrase: string): Uint8Array
decryptBackup(sealed: Uint8Array, passphrase: string): Uint8Array   // throws DecryptError
dropOrder(db: D1Database): Promise<string[]>                        // children first
```
