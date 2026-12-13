/**
 * The organiser's front door (specs/008-organiser-operations/contracts/cli.md):
 *
 *   npm run admin -- <group> <command> [arguments] [options]
 *   npm run admin                  # the groups
 *   npm run admin -- help <group>  # a group's commands
 *
 * Existing commands run in-process, exactly as `npm run entrants` and the others do (research R1).
 * 008's own commands (status, contest new|check|rules|draft|publish|preview|amend, backup,
 * restore) run here, in local Node; heavy work never runs in a Worker request (constitution I).
 */
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openD1 } from '@sdarc/radio-kit/ops';
import { parseArgs, UsageError, type CommandResult } from './admin/args.js';
import type { AdminContext, AdminFiles } from './admin/context.js';
import { route, writes } from './admin/dispatch.js';
import { isPrivatePath, listBackups } from './admin/files.js';
import { runIfMain } from './lib/is-main.js';
import { cliNow } from './lib/clock.js';

export const BACKUP_DIR = 'data/private/backups';

/** The existing commands `admin` runs in-process (research R1). */
const RUNNERS: Record<
  'entrants' | 'refdata' | 'contest' | 'scoring' | 'archive' | 'results',
  () => Promise<{ main(argv: readonly string[]): Promise<number> }>
> = {
  entrants: () => import('./entrants.js'),
  refdata: () => import('./refdata.js'),
  contest: () => import('./contest.js'),
  scoring: () => import('./scoring.js'),
  archive: () => import('./archive.js'),
  results: () => import('./results.js'),
};

function takeOption(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (v === undefined) throw new UsageError(`--${name} needs a value`);
  argv.splice(i, 2);
  return v;
}

export async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`${question} `)).trim();
  } finally {
    rl.close();
  }
}

/** Reads a line without echoing it (passphrases). */
export async function askSecret(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput?: (s: string) => void; output: NodeJS.WritableStream };
  let prompted = false;
  out._writeToOutput = (s: string) => {
    if (!prompted) {
      process.stdout.write(s);
      prompted = true;
    }
  };
  try {
    return await rl.question(`${question} `);
  } finally {
    rl.close();
    process.stdout.write('\n');
  }
}

export function defaultConfig(): string {
  return existsSync('wrangler.jsonc')
    ? 'wrangler.jsonc'
    : existsSync('wrangler.dev.generated.jsonc')
      ? 'wrangler.dev.generated.jsonc'
      : 'apps/worker/wrangler.test.jsonc';
}

/** The D1 database's name in a wrangler config (for confirmations and backup names). */
export async function databaseName(configPath: string, binding = 'DB'): Promise<string> {
  const { experimental_readRawConfig } = await import('wrangler');
  const raw = experimental_readRawConfig({ config: configPath }).rawConfig as { d1_databases?: { binding: string; database_name?: string }[] };
  return raw.d1_databases?.find((d) => d.binding === binding)?.database_name ?? binding;
}

export const nodeFiles: AdminFiles = {
  exists: (p) => existsSync(p),
  isPrivate: isPrivatePath,
  write: async (p, text) => {
    await mkdir(dirname(resolve(p)), { recursive: true });
    await writeFile(p, text);
  },
  readPreset: async (id) => {
    const p = join('contests', 'presets', `${id}.json`);
    return /^[a-z0-9-]+$/.test(id) && existsSync(p) ? readFile(p, 'utf8') : null;
  },
  list: async (p) => {
    if (!(await stat(p)).isDirectory()) return [p];
    return (await readdir(p, { recursive: true, withFileTypes: true }))
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .sort();
  },
  readBytes: async (p) => new Uint8Array(await readFile(p)),
};

export interface Common {
  environment: 'local' | 'remote';
  actor: string;
  configPath: string;
  persistTo: string | undefined;
  json: boolean;
  yes: boolean;
  rest: string[];
}

export function commonOptions(input: readonly string[]): Common {
  const argv = [...input];
  const environment = takeOption(argv, 'env') ?? 'local';
  if (environment !== 'local' && environment !== 'remote') throw new UsageError('--env must be local or remote');
  const name = takeOption(argv, 'as') ?? process.env.WA_ORGANISER ?? 'organiser';
  const configPath = takeOption(argv, 'config') ?? defaultConfig();
  const persistArg = takeOption(argv, 'persist-to');
  const json = argv.includes('--json');
  const yes = argv.includes('--yes');
  return {
    environment,
    actor: name.startsWith('organiser:') ? name : `organiser:${name}`,
    configPath,
    persistTo: persistArg ? join(persistArg, 'v3') : undefined,
    json,
    yes,
    rest: argv.filter((a) => a !== '--json'),
  };
}

async function runAdmin(group: string, command: string | null, input: readonly string[]): Promise<number> {
  const o = commonOptions(input);
  parseArgs(o.rest); // usage errors before opening anything
  const database = await databaseName(o.configPath);
  const print = (r: CommandResult) => {
    if (r.code === 0 || o.json) console.log(o.json ? JSON.stringify(r.json, null, 2) : r.text);
    else console.error(r.text);
    return r.code;
  };
  if (
    o.environment === 'remote' &&
    writes(group, command, o.rest) &&
    !o.yes &&
    !/^y(es)?$/i.test(await ask(`This writes to the club's live database (${database}). Continue? [y/N]`))
  ) {
    console.log('Nothing was changed.');
    return 1;
  }
  const interactive = !o.yes && process.stdin.isTTY;
  const base = {
    now: cliNow(process.env, o.environment === 'remote'),
    actor: o.actor,
    environment: o.environment,
    database,
    readFile: (p: string) => readFile(p, 'utf8'),
    readBytes: async (p: string) => new Uint8Array(await readFile(p)),
    files: nodeFiles,
    progress: (line: string) => console.error(line),
    fetch,
    ...(interactive ? { confirm: async (q: string) => /^y(es)?$/i.test(await ask(`${q} [y/N]`)), ask } : {}),
    // 032: `qrz rotate-secret` needs the Worker's secrets: from this shell, or asked for (hidden).
    secret: async (name: string) => process.env[name] ?? (interactive ? await askSecret(`${name} (hidden): `) : null),
  };

  if (group === 'backup' || group === 'restore') {
    const { runBackupCommand } = await import('./admin/backup.js');
    return print(
      await runBackupCommand(
        group,
        { ...base, configPath: o.configPath, persistTo: o.persistTo, askSecret: interactive ? askSecret : undefined, yes: o.yes },
        o.rest,
      ),
    );
  }

  const { db, dispose } = await openD1({
    configPath: o.configPath,
    binding: 'DB',
    remote: o.environment === 'remote',
    ...(o.persistTo ? { persistTo: o.persistTo } : {}),
  });
  try {
    if (!(await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'contest_amendments'").first())) {
      console.error(
        `The ${o.environment} database isn't fully migrated. Apply the migrations first:\n  npx wrangler d1 migrations apply DB ${o.environment === 'remote' ? '--remote' : '--local'} --config ${o.configPath}`,
      );
      return 1;
    }
    const ctx: AdminContext = { ...base, db };
    const { runAdminCommand } = await import('./admin/commands.js');
    return print(
      await runAdminCommand(ctx, group, command, o.rest, {
        backups: () => listBackups(BACKUP_DIR),
        // 029: Year on the Air's link-preview picture, drawn with Playwright's Chromium.
        wrappedPicture: async (input) => (await import('./wrapped/picture.js')).makePreviewPicture(input),
      }),
    );
  } finally {
    await dispose();
  }
}

export async function main(input: readonly string[] = process.argv.slice(2)): Promise<number> {
  const r = route(input);
  switch (r.kind) {
    case 'help':
      console.log(r.text);
      return 0;
    case 'usage':
      console.error(r.text);
      return 2;
    case 'delegate': {
      return (await RUNNERS[r.runner]()).main(r.argv);
    }
    case 'admin':
      return runAdmin(r.group, r.command, r.argv);
  }
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
