/**
 * The organiser's archive CLI (specs/006-public-site/contracts/cli.md):
 *
 *   npm run archive -- <validate | import | list | show | remove-row | delete> [options]
 *
 * Common options as `npm run entrants`: --env local|remote (default local), --json, --yes,
 * --as <organiser>, --config <wrangler config>, --persist-to <dir>. Archive files are read from disk
 * (conventionally data/private/archive/, which git ignores) and go only to the club's database.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { OFFLINE, parseArgs, runCommand, UsageError } from './archive/commands.js';
import { runIfMain } from './lib/is-main.js';
import { cliNow } from './lib/clock.js';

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

export async function main(input: readonly string[] = process.argv.slice(2)): Promise<number> {
  const argv = [...input];
  const envName = takeOption(argv, 'env') ?? 'local';
  if (envName !== 'local' && envName !== 'remote') throw new UsageError('--env must be local or remote');
  const actor = takeOption(argv, 'as') ?? process.env.WA_ORGANISER ?? 'organiser';
  const configPath =
    takeOption(argv, 'config') ??
    (existsSync('wrangler.jsonc')
      ? 'wrangler.jsonc'
      : existsSync('wrangler.dev.generated.jsonc')
        ? 'wrangler.dev.generated.jsonc'
        : 'apps/worker/wrangler.test.jsonc');
  const persistArg = takeOption(argv, 'persist-to');
  const json = argv.includes('--json');
  const yes = argv.includes('--yes');
  const { positional } = parseArgs(argv);
  const ctx = { now: cliNow(process.env, envName === 'remote'), actor, readFile: (p: string) => readFile(p, 'utf8') };
  const print = (r: { text: string; json: unknown; code: number }) => {
    console.log(json ? JSON.stringify(r.json, null, 2) : r.text);
    return r.code;
  };
  if (OFFLINE.has(positional[0] ?? '')) return print(await runCommand({ ...ctx, db: null }, argv));

  const remote = envName === 'remote';
  const writes = ['import', 'remove-row', 'delete'].includes(positional[0] ?? '');
  if (remote && writes && !yes && !(await confirm(`This writes to the club's live database (${configPath}). Continue?`))) {
    console.log('Nothing was changed.');
    return 1;
  }
  const { db, dispose } = await openD1({ configPath, binding: 'DB', remote, ...(persistArg ? { persistTo: join(persistArg, 'v3') } : {}) });
  try {
    return print(await runCommand({ ...ctx, db }, argv));
  } finally {
    await dispose();
  }
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
