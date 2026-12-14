/** 009 T024: `npm run doctor` over the fake account (US4; research R7). */
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { doctor, type Check } from './doctor-checks.js';
import { fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from './fake-account.js';
import { setup } from './setup-steps.js';

const fakes: FakeAccount[] = [];
afterAll(() => fakes.forEach((f) => f.dispose()));

async function installed(): Promise<{ f: FakeAccount; c: TestContext }> {
  const f = fakeAccount();
  fakes.push(f);
  const c = fakeContext(f, { env: { TURNSTILE_SECRET_KEY: 'turnstile-secret-never-shown' } });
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
  c.lines.length = 0;
  f.calls.length = 0;
  return { f, c };
}

const failing = (c: TestContext) => c.lines.filter((l) => l.trim().startsWith('✗'));
const accountCalls = (f: FakeAccount) => f.calls.filter((x) => x.args[0] !== '--version');

describe('doctor', () => {
  it('a healthy installation: every check passes, exit 0; secrets by name only', async () => {
    const { f, c } = await installed();
    expect(await doctor(c, [])).toBe(0);
    expect(failing(c)).toEqual([]);
    const out = c.lines.join('\n');
    for (const section of ['Toolchain', 'Local', 'Cloudflare', 'Site', 'Free plan']) expect(out).toContain(section);
    expect(out).toMatch(/✓ Secrets: IP_HASH_SALT set; also TURNSTILE_SECRET_KEY/);
    expect(out).toMatch(/✓ Version: 0\.1\.42 \(the last deploy\)/);
    expect(out).toMatch(/No problems found\./);
    for (const v of f.secretValues) expect(out).not.toContain(v);
    expect(f.calls.filter((x) => x.args[0] === 'secret').map((x) => x.args[1])).toEqual(['list']);
    expect(f.calls.some((x) => x.args[0] === 'deploy' || x.args[1] === 'create' || (x.args[1] === 'migrations' && x.args[2] === 'apply'))).toBe(false);
  }, 300_000);

  it('reports the Free plan: rows written today against 100,000 and the database size; advice at 80%', async () => {
    const { f, c } = await installed();
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      await db
        .prepare('INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, 85000, 3) ON CONFLICT (day) DO UPDATE SET rows_written = 85000')
        .bind('2026-12-03')
        .run();
    } finally {
      await dispose();
    }
    expect(await doctor(c, [])).toBe(0);
    const out = c.lines.join('\n');
    expect(out).toMatch(/! Rows written today: 85,000 of 100,000 \(85%\)/);
    expect(out).toMatch(/✓ Database size: 0\.2 MB of 500 MB \(0%\)/);
  }, 300_000);

  it('032: setup sets QRZ_KEY_SECRET; without it, advice, and a failure once keys are kept on the site', async () => {
    const { f, c } = await installed();
    expect(f.secrets.has('QRZ_KEY_SECRET')).toBe(true);
    f.secrets.delete('QRZ_KEY_SECRET');
    expect(await doctor(c, [])).toBe(0);
    expect(c.lines.join('\n')).toMatch(/! QRZ keys: QRZ_KEY_SECRET isn’t set, so members can keep QRZ keys only on their devices/);
    c.lines.length = 0;
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      await db.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (900, 'G9QRZ', 'active', 0, 0)").run();
      await db
        .prepare(
          "INSERT INTO qrz_links (player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, created_at) VALUES (900, 'G9QRZ', 'site', ?1, 'ABCD', 'v1.x', '2027-01-01', 0)",
        )
        .bind('c'.repeat(64))
        .run();
    } finally {
      await dispose();
    }
    expect(await doctor(c, [])).toBe(1);
    expect(failing(c).join('\n')).toMatch(/QRZ keys: 1 kept on the site, but QRZ_KEY_SECRET is missing/);
  }, 300_000);

  it('028: says whether every entity of the country file in force has a flag; a gap is advice, never a failure', async () => {
    const { f, c } = await installed();
    expect(await doctor(c, [])).toBe(0);
    expect(c.lines.join('\n')).toMatch(/✓ Flags: every entity in the country file in force has a flag/);
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      // Another entity, as if AD1C added one the flag table doesn't know yet.
      await db
        .prepare(
          "UPDATE country_file_versions SET compiled_json = json_insert(compiled_json, '$.entities[#]', json_set(json_extract(compiled_json, '$.entities[0]'), '$.primaryPrefix', 'QQ9'))",
        )
        .run();
    } finally {
      await dispose();
    }
    c.lines.length = 0;
    expect(await doctor(c, [])).toBe(0);
    const out = c.lines.join('\n');
    expect(out).toMatch(/! Flags: 1 entities show the placeholder for want of a table row \(QQ9\)/);
    expect(out).toMatch(/update radio-kit's flag table/);
  }, 300_000);

  it.each([
    ['a missing IP_HASH_SALT', (f: FakeAccount) => void f.secrets.delete('IP_HASH_SALT'), /✗ Secrets: IP_HASH_SALT is missing/, 'npm run deploy'],
    [
      'a site not answering',
      (f: FakeAccount) => void (f.site.down = true),
      /✗ Health: .* isn't answering/,
      'wait a minute and run doctor again; then npm run deploy',
    ],
    [
      'a version different from the last deploy',
      (f: FakeAccount) => void (f.site.version = '0.1.40'),
      /✗ Version: the site reports 0\.1\.40, the last deploy from here was 0\.1\.42/,
      'npm run deploy',
    ],
  ])(
    '%s gives ✗ with its fix and exit 1',
    async (_name, breakIt, line, fix) => {
      const { f, c } = await installed();
      breakIt(f);
      expect(await doctor(c, [])).toBe(1);
      expect(c.lines.join('\n')).toMatch(line);
      const i = c.lines.findIndex((l) => line.test(l));
      expect(c.lines[i + 1]).toContain(`fix: ${fix}`);
    },
    300_000,
  );

  it('pending migrations give ✗ with the fix', async () => {
    const { f, c } = await installed();
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      await db.prepare("DELETE FROM d1_migrations WHERE name = '0006_amendments.sql'").run();
    } finally {
      await dispose();
    }
    expect(await doctor(c, [])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/✗ Migrations: 1 not applied: 0006_amendments\.sql\n\s+fix: npm run deploy/);
  }, 300_000);

  it('--local makes no account call', async () => {
    const { f, c } = await installed();
    await doctor(c, ['--local']);
    expect(accountCalls(f)).toEqual([]);
    expect(c.lines.join('\n')).toMatch(/--local: Cloudflare not checked/);
  }, 300_000);

  it('--json gives { checks: [{ section, name, status, detail, fix? }] }', async () => {
    const { f, c } = await installed();
    f.secrets.delete('IP_HASH_SALT');
    expect(await doctor(c, ['--json'])).toBe(1);
    const { checks } = JSON.parse(c.lines.join('\n')) as { checks: Check[] };
    expect(checks.length).toBeGreaterThan(8);
    for (const x of checks) {
      expect(['Toolchain', 'Local', 'Cloudflare', 'Site', 'Free plan']).toContain(x.section);
      expect(['ok', 'advice', 'fail']).toContain(x.status);
      expect(typeof x.name).toBe('string');
      expect(typeof x.detail).toBe('string');
    }
    expect(checks.find((x) => x.name === 'Secrets')).toEqual({
      section: 'Cloudflare',
      name: 'Secrets',
      status: 'fail',
      detail: 'IP_HASH_SALT is missing',
      fix: 'npm run deploy (sets it once)',
    });
  }, 300_000);

  it('without the kit, reports it and exits 1 with no account call', async () => {
    const { f, c } = await installed();
    expect(await doctor({ ...c, kitPresent: () => false }, [])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/✗ radio-kit: isn't installed\n\s+fix: see docs\/INSTALL\.md#radio-kit-access/);
    expect(f.calls).toEqual([]);
  }, 300_000);

  it('not signed in: one ✗ with the fix', async () => {
    const { f, c } = await installed();
    f.signedIn = false;
    expect(await doctor(c, [])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/✗ Sign-in: not signed in\n\s+fix: npx wrangler login/);
  }, 300_000);
});

// 018 (FR-011): doctor names another product's installation record or database as a failure.
describe('doctor and another product', () => {
  it('reports the database owner, and fails for another product’s data or record', async () => {
    const { f, c } = await installed();
    expect(await doctor(c, [])).toBe(0);
    expect(c.lines.join('\n')).toMatch(/✓ Database owner: Worked All data \(or none yet\)/);

    c.lines.length = 0;
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      await db.prepare("UPDATE d1_migrations SET name = '0001_initial.sql' WHERE id = (SELECT MIN(id) FROM d1_migrations)").run();
    } finally {
      await dispose();
    }
    expect(await doctor(c, [])).not.toBe(0);
    expect(failing(c).join('\n')).toMatch(/Database owner.*first migration is 0001_initial\.sql/);

    c.lines.length = 0;
    const { readFileSync, writeFileSync } = await import('node:fs');
    const p = join(c.root, '.wa', 'installation.json');
    writeFileSync(p, JSON.stringify({ ...(JSON.parse(readFileSync(p, 'utf8')) as object), product: 'war-machines' }));
    expect(await doctor(c, [])).not.toBe(0);
    expect(failing(c).join('\n')).toMatch(/Installation.*belongs to war-machines, not worked-all/);
  }, 300_000);
});
