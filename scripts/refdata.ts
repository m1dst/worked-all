/**
 * The organiser's reference-data CLI (specs/003-reference-data/contracts/cli.md):
 *
 *   npm run refdata -- <status | country | members | list | contest> <command> [options]
 *
 * Common options: --env local|remote (default local), --json, --yes (skip the confirmation before
 * writing to the club's database), --as <organiser> (recorded in the audit trail; default
 * $WA_ORGANISER or "organiser"), --config <wrangler config> (default ./wrangler.jsonc when present,
 * else the Worker's test config for local use), --persist-to <dir> (local state directory).
 *
 * It opens the D1 binding with radio-kit's `openD1` (wrangler's getPlatformProxy; remote bindings
 * for --env remote) and runs the same store code as the Worker: every value is a bound parameter.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { createD1RefStore } from '../apps/worker/src/refdata/d1-store.js';
import { parseArgs, runCommand, UsageError } from './refdata/commands.js';

const WRITES = new Set([
  'country check',
  'country import',
  'members sync',
  'members confirm',
  'list add',
  'list remove',
  'list withdraw',
  'list import',
  'contest pin',
]);

function takeOption(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const envName = takeOption(argv, 'env') ?? 'local';
  if (envName !== 'local' && envName !== 'remote') throw new UsageError('--env must be local or remote');
  const actor = takeOption(argv, 'as') ?? process.env.WA_ORGANISER ?? 'organiser';
  const configPath = takeOption(argv, 'config') ?? (existsSync('wrangler.jsonc') ? 'wrangler.jsonc' : 'apps/worker/wrangler.test.jsonc');
  // Local only: a different state directory, e.g. the e2e server's `.wrangler/e2e-state-<port>`.
  // Same meaning as wrangler's --persist-to: the state lives in its `v3` folder.
  const persistArg = takeOption(argv, 'persist-to');
  const persistTo = persistArg ? join(persistArg, 'v3') : undefined;
  const json = argv.includes('--json');
  const yes = argv.includes('--yes');
  parseArgs(argv.slice(2)); // usage errors before opening anything

  const remote = envName === 'remote';
  if (remote && WRITES.has(argv.slice(0, 2).join(' ')) && !yes && !(await confirm(`This writes to the club's live database (${configPath}). Continue?`))) {
    console.log('Nothing was changed.');
    return 1;
  }

  const { db, dispose } = await openD1({ configPath, binding: 'DB', remote, ...(persistTo ? { persistTo } : {}) });
  try {
    const store = createD1RefStore(db);
    const migrated = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'lists'").first();
    if (!migrated) {
      console.error(
        `The ${envName} database has no reference-data tables yet. Apply the migrations first:\n  npx wrangler d1 migrations apply DB ${remote ? '--remote' : '--local'} --config ${configPath}`,
      );
      return 1;
    }
    const result = await runCommand(
      {
        store,
        now: Math.floor(Date.now() / 1000),
        actor,
        fetch,
        readFile: (p) => readFile(p, 'utf8'),
        ...(process.env.MEMBERS_CSV_URL ? { membersCsvUrl: process.env.MEMBERS_CSV_URL } : {}),
        ...(process.env.MEMBERS_CSV_COLUMN ? { membersCsvColumn: process.env.MEMBERS_CSV_COLUMN } : {}),
        ...(process.env.COUNTRY_FILE_URL ? { countryFileUrl: process.env.COUNTRY_FILE_URL } : {}),
      },
      argv.filter((a) => a !== '--json' && a !== '--yes'),
    );
    console.log(json ? JSON.stringify(result.json, null, 2) : result.text);
    return result.code;
  } finally {
    await dispose();
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof UsageError ? e.message : e instanceof Error ? e.message : String(e));
    process.exit(e instanceof UsageError ? 2 : 1);
  },
);
