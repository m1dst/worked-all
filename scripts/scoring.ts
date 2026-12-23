/**
 * The organiser's scoring CLI (specs/005-log-upload/contracts/cli.md):
 *
 *   npm run scoring -- <rebuild | requests | jobs | step | explain | snapshot | runner> [options]
 *
 * Common options as `npm run entrants`: --env local|remote (default local), --json, --yes,
 * --as <organiser>, --config <wrangler config>, --persist-to <dir>. Rebuilds run in Node over D1
 * with the Worker's own scoring code.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { parseArgs, runCommand, runnerBoundIn, UsageError, writesData } from './scoring/commands.js';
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
  const args = parseArgs(argv); // usage errors before opening anything
  const writes = writesData(args);

  const remote = envName === 'remote';
  if (remote && writes && !yes && !(await confirm(`This writes to the club's live database (${configPath}). Continue?`))) {
    console.log('Nothing was changed.');
    return 1;
  }
  const { db, dispose } = await openD1({ configPath, binding: 'DB', remote, ...(persistArg ? { persistTo: join(persistArg, 'v3') } : {}) });
  try {
    if (!(await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'credits'").first())) {
      console.error(
        `The ${envName} database has no scoring tables yet. Apply the migrations first:\n  npx wrangler d1 migrations apply DB ${remote ? '--remote' : '--local'} --config ${configPath}`,
      );
      return 1;
    }
    const result = await runCommand(
      // 039: the installation has the scoring runner when its config declares the binding.
      { db, now: cliNow(process.env, envName === 'remote'), actor, runnerBound: existsSync(configPath) && runnerBoundIn(readFileSync(configPath, 'utf8')) },
      argv.filter((a) => a !== '--json' && a !== '--yes'),
    );
    console.log(json ? JSON.stringify(result.json, null, 2) : result.text);
    return result.code;
  } finally {
    await dispose();
  }
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
