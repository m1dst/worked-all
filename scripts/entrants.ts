/**
 * The organiser's entrant CLI (specs/004-entrants-and-entry/contracts/cli.md):
 *
 *   npm run entrants -- <entrants | recovery | aliases | entries | registration | allowlist | settings> <command> [options]
 *
 * Common options: --env local|remote (default local), --json, --yes (skip the confirmation before
 * writing to the club's database), --as <organiser> (recorded in the audit trail; default
 * $WA_ORGANISER or "organiser"), --config <wrangler config>, --persist-to <dir> (local state, as
 * wrangler's). It opens D1 with radio-kit's `openD1` and runs the Worker's own code: every value
 * is a bound parameter.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { parseArgs, runCommand, UsageError } from './entrants/commands.js';
import { runIfMain } from './lib/is-main.js';
import { cliNow } from './lib/clock.js';

const READS = new Set(['entrants list', 'entrants show', 'aliases pending', 'registration show']);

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
  parseArgs(argv.slice(2)); // usage errors before opening anything

  const remote = envName === 'remote';
  const command = argv.slice(0, 2).join(' ');
  if (remote && !READS.has(command) && !yes && !(await confirm(`This writes to the club's live database (${configPath}). Continue?`))) {
    console.log('Nothing was changed.');
    return 1;
  }

  const { db, dispose } = await openD1({ configPath, binding: 'DB', remote, ...(persistArg ? { persistTo: join(persistArg, 'v3') } : {}) });
  try {
    if (!(await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'players'").first())) {
      console.error(
        `The ${envName} database has no entrant tables yet. Apply the migrations first:\n  npx wrangler d1 migrations apply DB ${remote ? '--remote' : '--local'} --config ${configPath}`,
      );
      return 1;
    }
    const result = await runCommand(
      { db, now: cliNow(process.env, envName === 'remote'), actor, readFile: (p) => new Uint8Array(readFileSync(p)) },
      argv.filter((a) => a !== '--json' && a !== '--yes'),
    );
    console.log(json ? JSON.stringify(result.json, null, 2) : result.text);
    return result.code;
  } finally {
    await dispose();
  }
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
