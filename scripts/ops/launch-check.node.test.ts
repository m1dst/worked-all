/**
 * 013 T005, T007, T008 (US1; FR-001–FR-003, SC-001): `npm run launch-check` over the fake account.
 * A prepared installation passes. Each condition, broken alone, gives its ✗, ! or ? with a fix. Nothing
 * is written: the database refuses writes, the runner refuses write commands, and the folder's files
 * are unchanged.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BackupSeen } from '../admin/status.js';
import { fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from './fake-account.js';
import { readManifest, writeManifest } from './installation.js';
import { launchCheck, readOnlyRunner, type GhRunner, type LaunchResult } from './launch-checks.js';
import { setup } from './setup-steps.js';

const NOW = '2026-12-27T10:00:00Z';
const AFTER_START = '2027-01-02T10:00:00Z';
const T = (iso: string) => Date.parse(iso) / 1000;
const DAY = 86_400;

describe('readOnlyRunner', () => {
  const seen: string[][] = [];
  const inner: WranglerRunner = async (args) => {
    seen.push(args);
    return { code: 0, stdout: '', stderr: '' };
  };
  const ro = readOnlyRunner(inner);
  it.each([['whoami'], ['d1', 'list', '--json'], ['d1', 'info', 'db'], ['d1', 'migrations', 'list', 'db'], ['secret', 'list', '-c', 'x']])(
    'runs %s',
    async (...args) => {
      await ro(args as string[]);
      expect(seen.at(-1)).toEqual(args);
    },
  );
  it.each([
    ['deploy'],
    ['d1', 'create', 'x'],
    ['d1', 'migrations', 'apply', 'db'],
    ['d1', 'execute', 'db'],
    ['secret', 'put', 'X'],
    ['d1', 'time-travel', 'restore'],
  ])('refuses %s before running it', (...args) => {
    const before = seen.length;
    expect(() => ro(args as string[])).toThrow(/refused write command/);
    expect(seen.length).toBe(before);
  });
});

let f: FakeAccount;
let c: TestContext;
let config: string;
let backups: BackupSeen[];
let gh: GhRunner & { secrets: string[]; variables: string[]; remote: boolean; works: boolean; watch: string | null };

async function sql(...statements: string[]) {
  const { db, dispose } = await f.openDb(config);
  try {
    for (const s of statements) await db.prepare(s).run();
  } finally {
    await dispose();
  }
}

const run = async (...argv: string[]) => {
  c.lines.length = 0;
  const code = await launchCheck(c, ['--at', NOW, ...argv], { backups: () => backups, gh });
  return { code, out: c.lines.join('\n') };
};
/** Removes the custom domain from the manifest. */
const dropDomain = () => {
  const m = { ...readManifest(c.root)! };
  delete m.customDomain;
  writeManifest(c.root, m, c.now());
};
const lineAfter = (out: string, re: RegExp) => {
  const lines = out.split('\n');
  const i = lines.findIndex((l) => re.test(l));
  return i < 0 ? null : (lines[i + 1] ?? '');
};

function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out[p] = createHash('sha256').update(readFileSync(p)).digest('hex');
    }
  };
  walk(dir);
  return out;
}

beforeAll(async () => {
  f = fakeAccount();
  c = fakeContext(f, { env: { TURNSTILE_SECRET_KEY: 'SENTINEL-SECRET' } });
  const code = await setup(c, [
    '--yes',
    '--installation-id',
    'test-club',
    '--club-name',
    'Test ARC',
    '--first-contest',
    'no',
    '--country-file',
    SYNTHETIC_CTY,
    '--turnstile-site-key',
    '0x4AAA',
  ]);
  if (code !== 0) throw new Error(c.lines.join('\n'));
  config = join(c.root, 'wrangler.jsonc');
  const m = readManifest(c.root)!;
  writeManifest(c.root, { ...m, lastDeploy: { ...m.lastDeploy!, bookmark: `0000001a-00000002-00004c6d-${'a'.repeat(32)}` } }, c.now());
  await sql(
    `UPDATE country_file_versions SET retrieved_at = ${T(NOW) - 3 * DAY}`,
    `INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at)
       VALUES ('wae-2027', 'Worked All Europe 2027', 'published', '{}', 'h', ${T('2027-01-01T00:00:00Z')}, ${T('2027-12-01T00:00:00Z')}, ${T('2027-12-05T00:00:00Z')}, 0, 0)`,
    ...['G0AAA', 'G0BBB', 'G0CCC'].map(
      (v) => `INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', '${v}', '', 0, 1, 't')`,
    ),
    `INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('invited', 'M0SWA', 'SWINDON', 0, 1, 't')`,
    `INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('invited', 'M0AND', 'ANDOVER', 0, 1, 't')`,
  );
  backups = [{ file: 'backups/test-club-2026-12-25.wabak', createdAt: '2026-12-25T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }];
  gh = {
    secrets: ['RADIO_KIT_TOKEN', 'CLOUDFLARE_API_TOKEN'],
    variables: ['CLOUDFLARE_ACCOUNT_ID', 'WA_INSTALLATION_ID'],
    remote: true,
    works: true,
    hasRemote: () => gh.remote,
    secretNames: async () => (gh.works ? gh.secrets : null),
    variableNames: async () => (gh.works ? gh.variables : null),
    // 015: WA_WATCH's value (variables aren't secret); undefined when it can't be read.
    watch: null,
    variableValue: async (name: string) => (gh.works ? (name === 'WA_WATCH' ? gh.watch : null) : undefined),
  };
  f.calls.length = 0;
}, 300_000);
afterAll(() => f?.dispose());

describe('launch check', () => {
  it('a prepared installation: every line ✓, exit 0, "Ready to launch."', async () => {
    const { code, out } = await run();
    expect(out.split('\n').filter((l) => /^\s+[✗!?] /.test(l))).toEqual([]);
    expect(code).toBe(0);
    for (const s of ['Site', 'Cloudflare', 'Season', 'Safety', 'GitHub']) expect(out).toMatch(new RegExp(`^${s}$`, 'm'));
    expect(out).toMatch(/✓ Members list: 3 entries/);
    expect(out).toMatch(/✓ Season watch: on \(daily check, weekly summary; WA_WATCH=off switches it off\)/);
    expect(out).toMatch(/✓ Invited list: 2 entries \(ANDOVER, SWINDON\)/);
    expect(out).toMatch(/✓ wae-2027: published \(starts 2027-01-01 00:00 UTC\)/);
    expect(out).toMatch(/✓ Dates: 2027-01-01 → 2027-11-30, uploads close 2027-12-05/);
    expect(out).toMatch(/✓ Backup: 2026-12-25 \(2 days old\)/);
    expect(out).toMatch(/✓ Custom domain: none: the workers\.dev address is in use/);
    expect(out).toMatch(/Ready to launch\.$/);
  }, 120_000);

  const cases: [string, () => Promise<void> | void, () => Promise<void> | void, RegExp, string, number][] = [
    [
      'the site down',
      () => void (f.site.down = true),
      () => void (f.site.down = false),
      /✗ Health: .* isn't answering/,
      'wait a minute and run doctor again; then npm run deploy',
      1,
    ],
    [
      'a version mismatch',
      () => void (f.site.version = '0.1.40'),
      () => void (f.site.version = '0.1.42'),
      /✗ Version: the site reports 0\.1\.40/,
      'npm run deploy',
      1,
    ],
    [
      'a pending migration',
      () => sql("DELETE FROM d1_migrations WHERE name = '0007_bingo.sql'"),
      () => sql("INSERT INTO d1_migrations (name) VALUES ('0007_bingo.sql')"),
      /✗ Migrations: 1 not applied: 0007_bingo\.sql/,
      'npm run deploy',
      1,
    ],
    [
      'IP_HASH_SALT missing',
      () => void f.secrets.delete('IP_HASH_SALT'),
      () => void f.secrets.add('IP_HASH_SALT'),
      /✗ Secrets: IP_HASH_SALT is missing/,
      'npm run deploy',
      1,
    ],
    [
      'no country file',
      () =>
        sql(
          'UPDATE country_file_versions SET id = id',
          'PRAGMA foreign_keys = OFF',
          'CREATE TABLE cfv_hold AS SELECT * FROM country_file_versions',
          'DELETE FROM country_file_versions',
        ),
      () => sql('INSERT INTO country_file_versions SELECT * FROM cfv_hold', 'DROP TABLE cfv_hold'),
      /✗ Country file: none imported/,
      'npm run refdata -- country check',
      1,
    ],
    [
      'a country file 45 days old',
      () => sql(`UPDATE country_file_versions SET retrieved_at = ${T(NOW) - 45 * DAY}`),
      () => sql(`UPDATE country_file_versions SET retrieved_at = ${T(NOW) - 3 * DAY}`),
      /! Country file: .*45 days old; recent means 30/,
      'npm run refdata -- country check',
      0,
    ],
    [
      'an empty members list ("lists" registration)',
      () => sql("UPDATE list_periods SET list = 'invited', grp = 'HOLD' WHERE list = 'members'"),
      () => sql("UPDATE list_periods SET list = 'members', grp = '' WHERE grp = 'HOLD'"),
      /✗ Members list: empty \(registration is "lists"\)/,
      'npm run refdata -- members sync --file',
      1,
    ],
    [
      'an empty invited list',
      () => sql("UPDATE list_periods SET valid_from = 9999999999 WHERE list = 'invited'"),
      () => sql("UPDATE list_periods SET valid_from = 0 WHERE list = 'invited'"),
      /! Invited list: 0 entries/,
      'npm run refdata -- list import invited --group',
      0,
    ],
    [
      'no club name',
      () => sql("UPDATE settings SET key = 'club.name.hold' WHERE key = 'club.name'"),
      () => sql("UPDATE settings SET key = 'club.name' WHERE key = 'club.name.hold'"),
      /✗ Club name: not set/,
      'npm run entrants -- settings club-name',
      1,
    ],
    [
      'the contest not registered',
      () => sql("UPDATE contests SET id = 'hold' WHERE id = 'wae-2027'"),
      () => sql("UPDATE contests SET id = 'wae-2027' WHERE id = 'hold'"),
      /✗ wae-2027: not registered/,
      'npm run admin -- contest draft contests/presets/wae-2027.json',
      1,
    ],
    [
      'the contest a draft',
      () => sql("UPDATE contests SET status = 'draft' WHERE id = 'wae-2027'"),
      () => sql("UPDATE contests SET status = 'published' WHERE id = 'wae-2027'"),
      /✗ wae-2027: draft, not published/,
      'npm run admin -- contest publish wae-2027',
      1,
    ],
    [
      'no backup',
      () => void (backups = []),
      () => void (backups = [{ file: 'b.wabak', createdAt: '2026-12-25T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }]),
      /✗ Backup: none found/,
      'npm run admin -- backup --env remote',
      1,
    ],
    [
      'a backup 8 days old',
      () => void (backups = [{ file: 'b.wabak', createdAt: '2026-12-19T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }]),
      () => void (backups = [{ file: 'b.wabak', createdAt: '2026-12-25T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }]),
      /✗ Backup: newest is 8 days old \(needs ≤ 7\)/,
      'npm run admin -- backup --env remote',
      1,
    ],
    [
      'no recovery bookmark',
      () => {
        const m = readManifest(c.root)!;
        writeManifest(c.root, { ...m, lastDeploy: { at: m.lastDeploy!.at, version: m.lastDeploy!.version, build: m.lastDeploy!.build } }, c.now());
      },
      () => {
        const m = readManifest(c.root)!;
        writeManifest(c.root, { ...m, lastDeploy: { ...m.lastDeploy!, bookmark: 'bm' } }, c.now());
      },
      /! Recovery bookmark: none recorded/,
      'npm run deploy (it records one)',
      0,
    ],
    [
      'a custom domain that does not answer, before the start',
      () => writeManifest(c.root, { ...readManifest(c.root)!, customDomain: 'awards.example.org' }, c.now()),
      () => dropDomain(),
      /! Custom domain: awards\.example\.org doesn't answer yet/,
      'check its DNS',
      0,
    ],
    [
      'no GitHub remote',
      () => void (gh.remote = false),
      () => void (gh.remote = true),
      /\? Secrets: can't check \(no GitHub remote yet\)/,
      'see docs/CI.md#secrets-and-variables',
      0,
    ],
    ['gh unable to read', () => void (gh.works = false), () => void (gh.works = true), /\? Secrets: can't check \(gh couldn't read them/, 'see docs/CI.md', 0],
    [
      '015: the season watch switched off',
      () => void (gh.watch = 'off'),
      () => void (gh.watch = null),
      /! Season watch: off \(WA_WATCH is off\)/,
      'delete the WA_WATCH variable to switch it back on (docs/OPERATIONS.md, "The season watch")',
      0,
    ],
    [
      'RADIO_KIT_TOKEN missing',
      () => void (gh.secrets = ['CLOUDFLARE_API_TOKEN']),
      () => void (gh.secrets = ['RADIO_KIT_TOKEN', 'CLOUDFLARE_API_TOKEN']),
      /✗ Secrets: missing: RADIO_KIT_TOKEN/,
      'add them in the repository settings (docs/CI.md#secrets-and-variables; owner approval)',
      1,
    ],
  ];

  it.each(cases)(
    '%s: its line, its fix, exit as blocking',
    async (_name, breakIt, undo, line, fix, exit) => {
      await breakIt();
      try {
        const { code, out } = await run();
        expect(out).toMatch(line);
        expect(lineAfter(out, line)).toContain(`fix: ${fix}`);
        expect(code).toBe(exit);
      } finally {
        await undo();
      }
    },
    120_000,
  );

  it('the contest still published after its start: ✗ with the advance command', async () => {
    const { code, out } = await run('--at', AFTER_START);
    expect(code).toBe(1);
    expect(out).toMatch(/✗ wae-2027: published, but it should be open since 2027-01-01 00:00 UTC/);
    expect(lineAfter(out, /✗ wae-2027/)).toContain('fix: npm run results -- advance wae-2027 --reason "…" --env remote');
  }, 120_000);

  it('after the start: open passes, and a custom domain that does not answer blocks', async () => {
    await sql("UPDATE contests SET status = 'open' WHERE id = 'wae-2027'");
    writeManifest(c.root, { ...readManifest(c.root)!, customDomain: 'awards.example.org' }, c.now());
    backups = [{ file: 'b.wabak', createdAt: '2027-01-01T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }];
    try {
      const { code, out } = await run('--at', AFTER_START);
      expect(out).toMatch(/✓ wae-2027: open/);
      expect(out).toMatch(/✗ Custom domain: awards\.example\.org doesn't answer yet/);
      expect(code).toBe(1);
      f.site.hosts.add('awards.example.org');
      expect((await run('--at', AFTER_START)).code).toBe(0);
    } finally {
      f.site.hosts.delete('awards.example.org');
      dropDomain();
      backups = [{ file: 'b.wabak', createdAt: '2026-12-25T09:00:00Z', environment: 'remote', database: 'worked-all-test-club' }];
      await sql("UPDATE contests SET status = 'published' WHERE id = 'wae-2027'");
    }
  }, 120_000);

  it('--contest names the contest to check (FR-003)', async () => {
    const { code, out } = await run('--contest', 'wae-2028');
    expect(code).toBe(1);
    expect(out).toMatch(/^Launch check for wae-2028 /);
    expect(out).toMatch(/✗ wae-2028: not registered/);
  }, 120_000);

  it('writes nothing: no write command, no database write, the folder unchanged, no secret value shown', async () => {
    const before = snapshot(c.root);
    f.calls.length = 0;
    const { out } = await run();
    expect(snapshot(c.root)).toEqual(before);
    const writes = f.calls.filter(
      (x) =>
        x.args[0] === 'deploy' ||
        x.args[0] === 'rollback' ||
        (x.args[0] === 'secret' && x.args[1] !== 'list') ||
        (x.args[0] === 'd1' && !['list', 'info', 'migrations'].includes(x.args[1]!)) ||
        (x.args[1] === 'migrations' && x.args[2] !== 'list'),
    );
    expect(writes).toEqual([]);
    expect(f.calls.length).toBeGreaterThan(0);
    for (const v of f.secretValues) expect(out).not.toContain(v);
    expect(out).not.toContain('SENTINEL-SECRET');
  }, 120_000);

  it('--json gives the launch check result', async () => {
    const { code, out } = await run('--json');
    expect(code).toBe(0);
    const r = JSON.parse(out) as LaunchResult;
    expect(r).toMatchObject({ target: 'test-club', contest: 'wae-2027', now: NOW, blocking: 0 });
    expect(r.conditions.length).toBeGreaterThanOrEqual(15);
    for (const x of r.conditions) {
      expect(['Site', 'Cloudflare', 'Season', 'Safety', 'GitHub']).toContain(x.section);
      expect(['ok', 'warn', 'fail', 'unknown']).toContain(x.status);
      expect(typeof x.blocking).toBe('boolean');
      if (x.status !== 'ok') expect(x.fix).toBeTruthy();
    }
  }, 120_000);

  it.each([[['--bogus']], [['extra']], [['--contest', 'Bad Id']], [['--at', 'tomorrow']]])('usage errors exit 2: %j', async (argv) => {
    c.lines.length = 0;
    expect(await launchCheck(c, argv, { backups: () => backups, gh })).toBe(2);
    expect(c.lines[0]).toMatch(/^✗ /);
  });

  it('--local: the local database only, no Cloudflare or GitHub call (T008)', async () => {
    const dev = await f.addDatabase('local-dev');
    await f.run(['d1', 'migrations', 'apply', 'local-dev']);
    writeFileSync(join(c.root, 'wrangler.dev.generated.jsonc'), readFileSync(dev.config, 'utf8'));
    f.calls.length = 0;
    c.lines.length = 0;
    const code = await launchCheck({ ...c, openLocalDb: (p) => f.openDb(p) }, ['--local', '--at', NOW], { backups: () => [], gh });
    const out = c.lines.join('\n');
    expect(f.calls).toEqual([]);
    expect(code).toBe(1);
    expect(out).toMatch(/^Launch check for wae-2027 \(local database/);
    for (const l of [
      /✗ Country file: none imported/,
      /! Members list: empty/,
      /✗ wae-2027: not registered/,
      /✗ Backup: none found/,
      /\? Secrets: --local: not checked/,
    ])
      expect(out).toMatch(l);
    expect(lineAfter(out, /✗ Backup/)).toBe('      fix: npm run admin -- backup');
    expect(out).toMatch(/✓ Migrations: all applied \(local\)/);

    // A local database behind on migrations: one ✗ with the fix, and no season lines (it can't read them safely).
    const { db, dispose } = await f.openDb(dev.config);
    try {
      await db.prepare("DELETE FROM d1_migrations WHERE name = '0007_bingo.sql'").run();
    } finally {
      await dispose();
    }
    c.lines.length = 0;
    expect(await launchCheck({ ...c, openLocalDb: (p) => f.openDb(p) }, ['--local', '--at', NOW], { backups: () => [], gh })).toBe(1);
    const behind = c.lines.join('\n');
    expect(behind).toMatch(/✗ Migrations: 1 not applied \(local\): 0007_bingo\.sql\n\s+fix: npm run dev -- --setup-only/);
    expect(behind).not.toMatch(/Country file/);
  }, 120_000);
});
