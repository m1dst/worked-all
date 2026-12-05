/**
 * A scripted fake Cloudflare account for setup, deploy and doctor tests (009 T016). Nothing here
 * talks to Cloudflare (FR-020):
 * - a `WranglerRunner` answering whoami, d1 list/create/info, migrations apply/list (on a local D1
 *   per database, through the real Wrangler with --local), secret list/put (names only), deploy,
 *   time-travel info and rollback;
 * - a `fetch` for the deployed site (health, version, home page, /api/v1/config);
 * - `openDb` for a rendered config, mapped by database id to that local D1;
 * - every call recorded, and failures that can be injected by a pattern.
 */
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { openD1, wranglerRunner, type OpenD1Result, type WranglerResult, type WranglerRunner } from '@sdarc/radio-kit/ops';
import type { AdminFiles } from '../admin/context.js';
import type { OpsContext } from './common.js';
import { REPO_ROOT } from './product.js';

export const FAKE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';

interface FakeDb {
  name: string;
  uuid: string;
  state: string;
  config: string;
}

export interface Call {
  args: string[];
  stdin?: string;
}

export interface FakeAccount {
  dir: string;
  run: WranglerRunner;
  fetch: typeof fetch;
  openDb(configPath: string): Promise<OpenD1Result>;
  calls: Call[];
  databases: Map<string, FakeDb>;
  secrets: Set<string>;
  /** Secret values received (to prove they never reach the output); never printed. */
  secretValues: string[];
  site: { deployed: boolean; version: string | null; down: boolean; hosts: Set<string> };
  signedIn: boolean;
  accounts: { id: string; name: string }[];
  /** Makes the next call whose arguments contain `pattern` fail with `stderr`. */
  failNext(pattern: string, stderr: string): void;
  /** A database that exists before setup; `sql` is applied to it. */
  addDatabase(name: string, sql?: string): Promise<FakeDb>;
  dispose(): void;
}

const ok = (stdout = ''): WranglerResult => ({ code: 0, stdout, stderr: '' });
const fail = (stderr: string): WranglerResult => ({ code: 1, stdout: '', stderr });

/** The database id in a rendered Wrangler config. */
function databaseIdOf(configPath: string): string {
  const text = readFileSync(configPath, 'utf8');
  const m = /"database_id":\s*"([^"]+)"/.exec(text);
  if (!m) throw new Error(`${configPath} has no database_id`);
  return m[1]!;
}

function configVar(configPath: string, name: string): string | null {
  const m = new RegExp(`"${name}":\\s*"([^"]*)"`).exec(readFileSync(configPath, 'utf8'));
  return m ? m[1]! : null;
}

function argAfter(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

export function fakeAccount(): FakeAccount {
  const dir = mkdtempSync(join(tmpdir(), 'wa-fake-account-'));
  const databases = new Map<string, FakeDb>();
  const failures: { pattern: string; stderr: string }[] = [];
  const workers = new Set<string>();
  const calls: Call[] = [];
  const migrationsDir = join(REPO_ROOT, 'migrations');

  const createDb = (name: string): FakeDb => {
    const uuid = randomUUID();
    const state = join(dir, `state-${name}`);
    const config = join(dir, `wrangler-${name}.json`);
    writeFileSync(
      config,
      JSON.stringify({
        name: `fake-${name}`,
        compatibility_date: '2026-11-20',
        d1_databases: [{ binding: 'DB', database_name: name, database_id: uuid, migrations_dir: migrationsDir }],
      }),
    );
    const db = { name, uuid, state, config };
    databases.set(name, db);
    return db;
  };
  const byId = (uuid: string) => [...databases.values()].find((d) => d.uuid === uuid);
  const openFake = (db: FakeDb) => openD1({ configPath: db.config, binding: 'DB', remote: false, persistTo: join(db.state, 'v3') });

  const account: FakeAccount = {
    dir,
    calls,
    databases,
    secrets: new Set(),
    secretValues: [],
    site: { deployed: false, version: null, down: false, hosts: new Set() },
    signedIn: true,
    accounts: [{ id: FAKE_ACCOUNT_ID, name: 'Test Account' }],
    failNext: (pattern, stderr) => void failures.push({ pattern, stderr }),
    async addDatabase(name, sql) {
      const db = createDb(name);
      if (sql) {
        const { db: d1, dispose } = await openFake(db);
        try {
          for (const s of sql
            .split(';')
            .map((x) => x.trim())
            .filter(Boolean))
            await d1.prepare(s).run();
        } finally {
          await dispose();
        }
      }
      return db;
    },
    async openDb(configPath) {
      const db = byId(databaseIdOf(configPath));
      if (!db) throw new Error(`fake account: no database with the id in ${configPath}`);
      return openFake(db);
    },
    run: async (args, opts = {}) => {
      calls.push({ args, ...(opts.stdin !== undefined ? { stdin: opts.stdin } : {}) });
      const line = args.join(' ');
      const f = failures.findIndex((x) => line.includes(x.pattern));
      if (f >= 0) return fail(failures.splice(f, 1)[0]!.stderr);
      const [cmd, sub] = args;
      if (cmd === '--version') return ok(' ⛅️ wrangler 4.170.0');
      if (cmd === 'whoami')
        return account.signedIn
          ? ok(JSON.stringify({ loggedIn: true, email: 'organiser@example.invalid', accounts: account.accounts }))
          : fail('You are not authenticated. Please run `wrangler login`.');
      if (!account.signedIn) return fail('Not logged in.');
      if (cmd === 'd1' && sub === 'list') return ok(JSON.stringify([...databases.values()].map((d) => ({ uuid: d.uuid, name: d.name }))));
      if (cmd === 'd1' && sub === 'create') {
        createDb(args[2]!);
        return ok(`✅ Successfully created DB '${args[2]}'`);
      }
      if (cmd === 'd1' && sub === 'info') return databases.has(args[2]!) ? ok(JSON.stringify({ name: args[2], database_size: 245760 })) : fail('Not found');
      if (cmd === 'd1' && sub === 'time-travel')
        return databases.has(args[3]!) ? ok(JSON.stringify({ bookmark: `0000001a-00000002-00004c6d-${'a'.repeat(32)}` })) : fail('Not found');
      if (cmd === 'd1' && sub === 'migrations') {
        const db = databases.get(args[3]!);
        if (!db) return fail(`Couldn't find a D1 DB with the name or binding '${args[3]}'`);
        return wranglerRunner(['d1', 'migrations', args[2]!, 'DB', '--local', '--persist-to', db.state, '-c', db.config]);
      }
      if (cmd === 'secret' && sub === 'list') {
        const worker = configVar(argAfter(args, '-c')!, 'INSTALLATION_ID');
        if (!worker || !workers.has(worker)) return fail('This Worker does not exist on your account. [code: 10007]');
        return ok(JSON.stringify([...account.secrets].map((name) => ({ name, type: 'secret_text' }))));
      }
      if (cmd === 'secret' && sub === 'put') {
        if (!opts.stdin) return fail('no value on stdin');
        account.secrets.add(args[2]!);
        account.secretValues.push(opts.stdin);
        return ok(`✨ Success! Uploaded secret ${args[2]}`);
      }
      if (cmd === 'deploy') {
        const config = argAfter(args, '-c')!;
        const file = argAfter(args, '--secrets-file');
        if (file) {
          const s = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
          for (const [k, v] of Object.entries(s)) {
            account.secrets.add(k);
            account.secretValues.push(v);
          }
        }
        const worker = configVar(config, 'INSTALLATION_ID')!;
        workers.add(worker);
        account.site.deployed = true;
        account.site.version = configVar(config, 'APP_VERSION');
        const url = `https://${worker}.example.workers.dev`;
        account.site.hosts.add(new URL(url).host);
        const domain = /"pattern":\s*"([^"]+)"/.exec(readFileSync(config, 'utf8'));
        if (domain) account.site.hosts.add(domain[1]!);
        return ok(`Uploaded ${worker}\nDeployed ${worker} triggers\n  ${url}\nCurrent Version ID: ${randomUUID()}`);
      }
      if (cmd === 'rollback') return ok('Rolled back');
      return fail(`fake account: unexpected wrangler ${line}`);
    },
    fetch: (async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      if (!account.site.deployed || account.site.down || !account.site.hosts.has(url.host)) throw new TypeError('fetch failed');
      const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
      if (url.pathname === '/api/v1/health') return json({ ok: true });
      if (url.pathname === '/api/v1/version') return json({ version: account.site.version, build: 'fake' });
      if (url.pathname === '/api/v1/config') {
        const db = [...databases.values()].at(-1)!;
        const { db: d1, dispose } = await openFake(db);
        try {
          const row = await d1.prepare("SELECT value_json FROM settings WHERE key = 'club.name'").first<{ value_json: string }>();
          return json({ clubName: row ? (JSON.parse(row.value_json) as string) : 'Our club', registrationMode: 'lists' });
        } finally {
          await dispose();
        }
      }
      if (url.pathname === '/') return new Response('<!doctype html><div id="root"></div>', { headers: { 'Content-Type': 'text/html' } });
      return new Response('not found', { status: 404 });
    }) as typeof fetch,
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
  return account;
}

/** AdminFiles rooted at `root` (relative paths resolve there; everything counts as private). */
export function rootFiles(root: string): AdminFiles {
  const at = (p: string) => (isAbsolute(p) ? p : join(root, p));
  return {
    exists: (p) => existsSync(at(p)),
    isPrivate: async () => true,
    write: async (p, text) => {
      mkdirSync(dirname(at(p)), { recursive: true });
      await writeFile(at(p), text);
    },
    readPreset: async (id) => {
      const p = join(REPO_ROOT, 'contests', 'presets', `${id}.json`);
      return /^[a-z0-9-]+$/.test(id) && existsSync(p) ? readFile(p, 'utf8') : null;
    },
    list: async (p) => ((await stat(at(p))).isDirectory() ? (await readdir(at(p))).map((f) => join(p, f)) : [p]),
    readBytes: async (p) => new Uint8Array(await readFile(at(p))),
  };
}

export interface TestContext extends OpsContext {
  lines: string[];
}

/** An OpsContext over the fake account, in a fresh folder (the "repository root"). */
export function fakeContext(fake: FakeAccount, over: Partial<OpsContext> = {}): TestContext {
  const root = mkdtempSync(join(fake.dir, 'root-'));
  cpSync(join(REPO_ROOT, 'migrations'), join(root, 'migrations'), { recursive: true });
  const lines: string[] = [];
  let n = 0;
  return {
    lines,
    root,
    run: fake.run,
    env: {},
    openDb: (p) => fake.openDb(p),
    fetch: fake.fetch,
    now: () => new Date(Date.UTC(2026, 11, 3, 9, 0, 0)),
    out: (l) => void lines.push(l),
    files: rootFiles(root),
    readFile: (p) => readFile(isAbsolute(p) ? p : join(root, p), 'utf8'),
    readBytes: async (p) => new Uint8Array(await readFile(isAbsolute(p) ? p : join(root, p))),
    kitPresent: () => true,
    nodeVersion: 'v22.12.0',
    gitPresent: () => true,
    build: async () => undefined,
    validate: async () => undefined,
    randomHex: (bytes) => `${(++n).toString(16).padStart(2, '0')}${'ab'.repeat(bytes - 1)}`,
    version: () => ({ version: '0.1.42', build: 'abc1234-202612030900' }),
    wait: { timeoutMs: 1000, intervalMs: 1, sleep: async () => undefined },
    allowSyntheticCountryFile: true,
    ...over,
  };
}

export const SYNTHETIC_CTY = resolve(REPO_ROOT, 'contests', 'presets', '__fixtures__', '_shared', 'cty-test.dat');
