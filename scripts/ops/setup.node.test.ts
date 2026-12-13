/**
 * 009 T017: `npm run setup` over a scripted fake account and local databases (US1; research R4;
 * SC-002, SC-005, SC-007). Nothing reaches Cloudflare.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from './fake-account.js';
import { setup } from './setup-steps.js';

const fakes: FakeAccount[] = [];
afterAll(() => fakes.forEach((f) => f.dispose()));
function account(): FakeAccount {
  const f = fakeAccount();
  fakes.push(f);
  return f;
}

const ALL = [
  '--yes',
  '--installation-id',
  'test-club',
  '--club-name',
  'Test ARC',
  '--registration',
  'open',
  '--first-contest',
  'yes',
  '--country-file',
  SYNTHETIC_CTY,
];
const TURNSTILE = 'turnstile-secret-value-1234';
const SHEET = 'sheet-address-secret-5678';

async function snapshot(f: FakeAccount, c: TestContext) {
  const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
  try {
    const tables = (
      await db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name")
        .all<{ name: string }>()
    ).results;
    const counts: Record<string, number> = {};
    for (const { name } of tables) counts[name] = (await db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).first<{ n: number }>())!.n;
    const settings = (await db.prepare('SELECT key, value_json FROM settings ORDER BY key').all()).results;
    return { counts, settings, secrets: [...f.secrets].sort() };
  } finally {
    await dispose();
  }
}

const writes = (f: FakeAccount, from = 0) =>
  f.calls.slice(from).filter((c) => (c.args[0] === 'd1' && c.args[1] === 'create') || (c.args[0] === 'secret' && c.args[1] === 'put'));

describe('a fresh install, then a second run', () => {
  const f = account();
  const c = fakeContext(f, { env: { TURNSTILE_SECRET_KEY: TURNSTILE, MEMBERS_CSV_URL: SHEET } });
  let first: Awaited<ReturnType<typeof snapshot>>;

  it('runs the twelve steps in order and installs everything', async () => {
    const code = await setup(c, [...ALL, '--turnstile-site-key', '0x4AAA-site', '--members-csv-url', '--members-column', 'Call']);
    expect(c.lines.join('\n')).not.toMatch(/✗/);
    expect(code).toBe(0);
    const steps = c.lines.filter((l) => /^\[\d+\/12\]/.test(l)).map((l) => Number(/^\[(\d+)/.exec(l)![1]));
    expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(c.lines.find((l) => l.startsWith('[5/12]'))).toMatch(/created test-club-db/);
    expect(c.lines.find((l) => l.startsWith('[11/12]'))).toMatch(/secrets set: IP_HASH_SALT, QRZ_KEY_SECRET, TURNSTILE_SECRET_KEY, MEMBERS_CSV_URL/);
    expect(c.lines).toContain('Your site: https://test-club.example.workers.dev');
    // 015: the closing steps name the season watch and its switch.
    expect(c.lines.join('\n')).toMatch(/the season watch .* is on once those GitHub secrets are set; set the WA_WATCH variable to off to switch it off/);

    // The account: one database, migrations applied, the salt once, a deploy, smoke reads.
    expect([...f.databases.keys()]).toEqual(['test-club-db']);
    expect(writes(f).map((x) => x.args.slice(0, 3).join(' '))).toEqual([
      'd1 create test-club-db',
      'secret put TURNSTILE_SECRET_KEY',
      'secret put MEMBERS_CSV_URL',
    ]);
    expect(f.calls.filter((x) => x.args[0] === 'deploy')).toHaveLength(1);
    const migrate = f.calls.findIndex((x) => x.args[1] === 'migrations');
    expect(migrate).toBeGreaterThanOrEqual(0);
    expect(migrate).toBeLessThan(f.calls.findIndex((x) => x.args[0] === 'deploy'));
    expect([...f.secrets].sort()).toEqual(['IP_HASH_SALT', 'MEMBERS_CSV_URL', 'QRZ_KEY_SECRET', 'TURNSTILE_SECRET_KEY']);

    // The database: settings, the country file, the first contest as a draft.
    first = await snapshot(f, c);
    expect(first.settings).toEqual([
      { key: 'club.name', value_json: '"Test ARC"' },
      { key: 'registration.mode', value_json: '"open"' },
      { key: 'turnstile.siteKey', value_json: '"0x4AAA-site"' },
    ]);
    expect(first.counts.country_file_versions).toBe(1);
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      expect(await db.prepare('SELECT id, status FROM contests').all()).toMatchObject({ results: [{ id: 'wae-2027', status: 'draft' }] });
    } finally {
      await dispose();
    }
    expect(existsSync(join(c.root, 'data', 'private', 'contests', 'wae-2027.json'))).toBe(true);
  }, 300_000);

  it('writes the manifest and the config, with no secret values', () => {
    const manifest = readFileSync(join(c.root, '.wa', 'installation.json'), 'utf8');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const m = JSON.parse(manifest) as Record<string, any>;
    expect(m).toMatchObject({
      schemaVersion: 1,
      installationId: 'test-club',
      workerName: 'test-club',
      databaseName: 'test-club-db',
      databaseId: f.databases.get('test-club-db')!.uuid,
      accountId: '0123456789abcdef0123456789abcdef',
      workerUrl: 'https://test-club.example.workers.dev',
      settings: { clubName: 'Test ARC', registrationMode: 'open', turnstile: true, membersSheet: true },
      lastDeploy: { version: '0.1.42', build: 'abc1234-202612030900' },
    });
    const config = readFileSync(join(c.root, 'wrangler.jsonc'), 'utf8');
    expect(config).toMatch(/^\/\/ GENERATED/);
    expect(config).toContain(f.databases.get('test-club-db')!.uuid);
    expect(config).toContain('"MEMBERS_CSV_COLUMN": "Call"');
    for (const v of f.secretValues) {
      expect(manifest).not.toContain(v);
      expect(config).not.toContain(v);
    }
  });

  it('never prints a secret value (SC-005)', () => {
    const out = c.lines.join('\n');
    expect(f.secretValues.length).toBe(4);
    for (const v of f.secretValues) expect(out).not.toContain(v);
    for (const call of f.calls) for (const v of f.secretValues) expect(call.args.join(' ')).not.toContain(v);
  });

  it('a second run keeps everything (SC-002): no create or put, same rows and secret names', async () => {
    const before = f.calls.length;
    c.lines.length = 0;
    const code = await setup({ ...c, env: {} }, ['--yes', '--country-file', SYNTHETIC_CTY]);
    expect(c.lines.join('\n')).not.toMatch(/✗/);
    expect(code).toBe(0);
    expect(writes(f, before)).toEqual([]);
    expect(c.lines.find((l) => l.startsWith('[5/12]'))).toMatch(/kept test-club-db/);
    expect(c.lines.find((l) => l.startsWith('[8/12]'))).toMatch(/kept club\.name, registration\.mode/);
    expect(c.lines.find((l) => l.startsWith('[9/12]'))).toMatch(/kept version/);
    expect(c.lines.find((l) => l.startsWith('[10/12]'))).toMatch(/kept: contest wae-2027/);
    expect(c.lines.find((l) => l.startsWith('[11/12]'))).toMatch(/secrets unchanged/);
    const after = await snapshot(f, c);
    // Usage counters and the audit trail record the run itself; everything else is unchanged.
    const stable = (counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).filter(([t]) => t !== 'usage_daily' && t !== 'audit_log'));
    expect(stable(after.counts)).toEqual(stable(first.counts));
    expect(after.settings).toEqual(first.settings);
    expect(after.secrets).toEqual(first.secrets);
  }, 300_000);

  it('--update-settings changes the club name; without it a new name is kept', async () => {
    c.lines.length = 0;
    expect(await setup(c, ['--yes', '--club-name', 'Renamed ARC', '--country-file', SYNTHETIC_CTY, '--skip-deploy'])).toBe(0);
    expect(c.lines.find((l) => l.startsWith('[8/12]'))).toMatch(/kept "Test ARC"; --update-settings changes it/);
    expect((await snapshot(f, c)).settings[0]).toEqual({ key: 'club.name', value_json: '"Test ARC"' });
    c.lines.length = 0;
    expect(await setup(c, ['--yes', '--club-name', 'Renamed ARC', '--update-settings', '--country-file', SYNTHETIC_CTY, '--skip-deploy'])).toBe(0);
    expect((await snapshot(f, c)).settings[0]).toEqual({ key: 'club.name', value_json: '"Renamed ARC"' });
  }, 300_000);

  it('--club-logo and --club-url brand the installation, audited (021)', async () => {
    const png = Uint8Array.from({ length: 90 }, (_, i) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][i] ?? i);
    writeFileSync(join(c.root, 'logo.png'), png);
    c.lines.length = 0;
    expect(
      await setup(c, [
        '--yes',
        '--club-name',
        'Renamed ARC',
        '--club-logo',
        'logo.png',
        '--club-url',
        'https://club.example.org',
        '--country-file',
        SYNTHETIC_CTY,
        '--skip-deploy',
      ]),
    ).toBe(0);
    expect(c.lines.find((l) => l.startsWith('[8/12]'))).toMatch(/club\.logo \(PNG, 90 bytes\), club\.url/);
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      const rows = (await db.prepare("SELECT key FROM settings WHERE key IN ('club.logo', 'club.url') ORDER BY key").all<{ key: string }>()).results.map(
        (r) => r.key,
      );
      expect(rows).toEqual(['club.logo', 'club.url']);
      const audits = (
        await db.prepare("SELECT action FROM audit_log WHERE action IN ('settings.logo', 'settings.club-url') ORDER BY id").all<{ action: string }>()
      ).results;
      expect(audits.map((r) => r.action)).toEqual(['settings.logo', 'settings.club-url']);
    } finally {
      await dispose();
    }
  }, 300_000);
});

describe('refusals and recovery', () => {
  it('--yes without a club name exits 2 naming it, before any Cloudflare write', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, ['--yes'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/--club-name/);
    expect(writes(f)).toEqual([]);
  });

  it('a bad --club-url or an SVG --club-logo exits 2 before any Cloudflare write (021)', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, [...ALL, '--club-url', 'javascript:alert(1)'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/--club-url must start with http/);
    writeFileSync(join(c.root, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(await setup(c, [...ALL, '--club-logo', 'logo.svg'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/--club-logo: logo\.svg is an SVG/);
    expect(writes(f)).toEqual([]);
  });

  it('a value on the command line for a secret option is refused with exit 2', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, ['--yes', '--club-name', 'X ARC', '--members-csv-url', 'https://sheet.test/x.csv'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/never given on the command line/);
    expect(f.calls).toEqual([]);
  });

  it('a secret option without its environment variable under --yes exits 2 naming the variable', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, [...ALL, '--invited-csv-urls'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/INVITED_CSV_URLS/);
  });

  it('without the kit, exits 1 naming the guide, with no runner call (FR-015)', async () => {
    const f = account();
    const c = fakeContext(f, { kitPresent: () => false });
    expect(await setup(c, ALL)).toBe(1);
    expect(c.lines.join('\n')).toMatch(/docs\/INSTALL\.md#radio-kit-access/);
    expect(f.calls).toEqual([]);
  });

  it('refuses a database with another product’s migrations before any write', async () => {
    const f = account();
    await f.addDatabase(
      'test-club-db',
      "CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT); INSERT INTO d1_migrations (name) VALUES ('0001_people.sql'); CREATE TABLE people (id INTEGER)",
    );
    const c = fakeContext(f);
    expect(await setup(c, ALL)).toBe(1);
    expect(c.lines.join('\n')).toMatch(/isn't a Worked All database/);
    expect(writes(f)).toEqual([]);
    expect(f.calls.some((x) => x.args[1] === 'migrations')).toBe(false);
  });

  it('refuses before creating when the account already has 10 databases', async () => {
    const f = account();
    for (let i = 0; i < 10; i++) await f.addDatabase(`other-${i}-db`);
    const c = fakeContext(f);
    expect(await setup(c, ALL)).toBe(1);
    expect(c.lines.join('\n')).toMatch(/10 D1 databases, the Free plan's limit/);
    expect(writes(f)).toEqual([]);
  });

  it('the Worker limit stops with a plain message; the database is kept and a re-run completes', async () => {
    const f = account();
    const c = fakeContext(f);
    f.failNext('deploy -c', 'X [ERROR] You have exceeded the limit of 100 Workers on your account. [code: 10037]');
    expect(await setup(c, ALL)).toBe(1);
    expect(c.lines.join('\n')).toMatch(/limit of Workers per account \(100 on the Free plan\)/);
    expect([...f.databases.keys()]).toEqual(['test-club-db']);
    c.lines.length = 0;
    expect(await setup(c, ALL)).toBe(0);
    expect(f.calls.filter((x) => x.args[1] === 'create')).toHaveLength(1);
  }, 300_000);

  it('a failure at the country step, then a re-run, completes without duplicates', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, ['--yes', '--installation-id', 'test-club', '--club-name', 'Test ARC', '--country-file', join(c.root, 'missing.dat')])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/\[9\/12\] Country file/);
    c.lines.length = 0;
    expect(await setup(c, ALL)).toBe(0);
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      expect((await db.prepare('SELECT COUNT(*) AS n FROM settings').first<{ n: number }>())!.n).toBe(2);
      expect((await db.prepare('SELECT COUNT(*) AS n FROM contests').first<{ n: number }>())!.n).toBe(1);
    } finally {
      await dispose();
    }
    expect(f.calls.filter((x) => x.args[1] === 'create')).toHaveLength(1);
  }, 300_000);

  it('refuses the synthetic country file for a real database', async () => {
    const f = account();
    const c = fakeContext(f, { allowSyntheticCountryFile: false });
    expect(await setup(c, ALL)).toBe(1);
    expect(c.lines.join('\n')).toMatch(/synthetic test file/);
  }, 300_000);

  it('a custom domain renders the route and is smoke-checked there', async () => {
    const f = account();
    const c = fakeContext(f);
    expect(await setup(c, [...ALL, '--custom-domain', 'awards.example.org'])).toBe(0);
    expect(readFileSync(join(c.root, 'wrangler.jsonc'), 'utf8')).toContain('"routes": [{ "pattern": "awards.example.org", "custom_domain": true }],');
    expect(c.lines).toContain('Your site: https://awards.example.org');
  }, 300_000);
  it('a custom domain not on the account: explains, uses the workers.dev address, nothing fails', async () => {
    const f = account();
    const c = fakeContext(f);
    f.failNext('deploy -c', 'X [ERROR] Could not find zone for `awards.example.org`. Make sure the domain is set up to be proxied by Cloudflare.');
    expect(await setup(c, [...ALL, '--custom-domain', 'awards.example.org'])).toBe(0);
    expect(c.lines.find((l) => l.startsWith('[11/12] Build and deploy: !'))).toMatch(/isn't a zone on this Cloudflare account/);
    expect(c.lines).toContain('Your site: https://test-club.example.workers.dev');
    expect(readFileSync(join(c.root, 'wrangler.jsonc'), 'utf8')).not.toContain('routes');
    expect(JSON.parse(readFileSync(join(c.root, '.wa', 'installation.json'), 'utf8')).customDomain).toBeUndefined();
  }, 300_000);
});
