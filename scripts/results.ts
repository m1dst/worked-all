/**
 * The organiser's results CLI (specs/007-contest-results/contracts/cli.md):
 *
 *   npm run results -- <status | advance | adjust | adjustments | undo | awards | finalise | correct> <contest> [options]
 *
 * Common options as `npm run entrants`: --env local|remote (default local), --json, --yes,
 * --as <organiser>, --config <wrangler config>, --persist-to <dir>. Finalising and corrections
 * run here, in local Node, and write to the club's database (constitution I).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { parseArgs, runCommand, UsageError, WRITES } from './results/commands.js';
import { runIfMain } from './lib/is-main.js';
import { cliNow } from './lib/clock.js';

function takeOption(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`${question} `)).trim();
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
  const a = parseArgs(argv);
  const remote = envName === 'remote';
  if (
    remote &&
    WRITES.has(a.positional[0] ?? '') &&
    !a.yes &&
    !/^y(es)?$/i.test(await ask(`This writes to the club's live database (${configPath}). Continue? [y/N]`))
  ) {
    console.log('Nothing was changed.');
    return 1;
  }
  const { db, dispose } = await openD1({ configPath, binding: 'DB', remote, ...(persistArg ? { persistTo: join(persistArg, 'v3') } : {}) });
  try {
    const r = await runCommand(
      {
        db,
        now: cliNow(process.env, envName === 'remote'),
        actor,
        ...(a.yes ? {} : { confirm: async (q: string) => /^y(es)?$/i.test(await ask(`${q} [y/N]`)), ask }),
      },
      argv,
    );
    console.log(a.json ? JSON.stringify(r.json, null, 2) : r.text);
    return r.code;
  } finally {
    await dispose();
  }
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
