/** 009 T022: `npm run deploy` over the fake account (US2; research R5; SC-003). */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { deploy } from './deploy-steps.js';
import { FAKE_ACCOUNT_ID, fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from './fake-account.js';
import { setup } from './setup-steps.js';

const fakes: FakeAccount[] = [];
afterAll(() => fakes.forEach((f) => f.dispose()));

/** A fake account with a working installation (set up through setup itself). */
async function installed(): Promise<{ f: FakeAccount; c: TestContext }> {
  const f = fakeAccount();
  fakes.push(f);
  const c = fakeContext(f);
  const code = await setup(c, ['--yes', '--installation-id', 'test-club', '--club-name', 'Test ARC', '--first-contest', 'no', '--country-file', SYNTHETIC_CTY]);
  if (code !== 0) throw new Error(c.lines.join('\n'));
  c.lines.length = 0;
  f.calls.length = 0;
  return { f, c };
}

const kinds = (f: FakeAccount) =>
  f.calls.map((x) =>
    x.args[0] === 'd1' ? `d1 ${x.args[1]}${x.args[1] === 'migrations' ? ` ${x.args[2]}` : ''}` : x.args[0] === 'secret' ? `secret ${x.args[1]}` : x.args[0]!,
  );

describe('deploy', () => {
  it('runs in order: find, render, bookmark, migrate, build, deploy, smoke, manifest', async () => {
    const { f, c } = await installed();
    const built: string[] = [];
    const code = await deploy(
      {
        ...c,
        version: () => ({ version: '0.1.43', build: 'def5678-202612031000' }),
        build: async () => void built.push('build'),
        validate: async () => void built.push('validate'),
      },
      [],
    );
    expect(c.lines.join('\n')).not.toMatch(/✗/);
    expect(code).toBe(0);
    expect(kinds(f)).toEqual(['d1 list', 'd1 time-travel', 'd1 migrations apply', 'secret list', 'deploy']);
    expect(built).toEqual(['build', 'validate']);
    expect(c.lines.filter((l) => /^\[\d\/8\]/.test(l)).map((l) => /^\[(\d)/.exec(l)![1])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(c.lines.find((l) => l.startsWith('[4/8]'))).toMatch(/bookmark 0000001a-/);
    expect(f.site.version).toBe('0.1.43');
    const m = JSON.parse(readFileSync(join(c.root, '.wa', 'installation.json'), 'utf8')) as { lastDeploy: Record<string, string> };
    expect(m.lastDeploy).toMatchObject({ version: '0.1.43', build: 'def5678-202612031000', url: 'https://test-club.example.workers.dev' });
    expect(m.lastDeploy.bookmark).toMatch(/^0000001a-/);
  }, 300_000);

  it('uploads only missing secrets', async () => {
    const { f, c } = await installed();
    f.secrets.delete('IP_HASH_SALT');
    expect(await deploy(c, [])).toBe(0);
    expect(f.secrets.has('IP_HASH_SALT')).toBe(true);
    expect(c.lines.find((l) => l.startsWith('[7/8]'))).toMatch(/set IP_HASH_SALT \(was missing\)/);
    c.lines.length = 0;
    const before = f.secretValues.length;
    expect(await deploy(c, [])).toBe(0);
    expect(f.secretValues.length).toBe(before);
    for (const v of f.secretValues) expect(c.lines.join('\n')).not.toContain(v);
  }, 300_000);

  it('--ci needs its variables, naming each missing one; it ignores the manifest', async () => {
    const { f, c } = await installed();
    expect(await deploy({ ...c, env: { CLOUDFLARE_API_TOKEN: 'x' } }, ['--ci'])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/--ci needs CLOUDFLARE_ACCOUNT_ID, WA_INSTALLATION_ID/);
    expect(f.calls).toEqual([]);
    c.lines.length = 0;
    const summary = join(mkdtempSync(join(f.dir, 'summary-')), 'summary.md');
    writeFileSync(summary, '');
    const before = readFileSync(join(c.root, '.wa', 'installation.json'), 'utf8');
    const env = { CLOUDFLARE_API_TOKEN: 'token-value', CLOUDFLARE_ACCOUNT_ID: FAKE_ACCOUNT_ID, WA_INSTALLATION_ID: 'test-club', GITHUB_STEP_SUMMARY: summary };
    expect(await deploy({ ...c, env }, ['--ci'])).toBe(0);
    expect(readFileSync(join(c.root, '.wa', 'installation.json'), 'utf8')).toBe(before);
    expect(readFileSync(summary, 'utf8')).toMatch(/Version: 0\.1\.42[\s\S]*Rollback bookmark: 0000001a-/);
    expect(c.lines.join('\n')).not.toContain('token-value');
    expect(await deploy({ ...c, env }, ['--ci', '--skip-smoke'])).toBe(2);
  }, 300_000);

  it('with a custom domain and an API token, adds the zone’s /api/ rate-limiting rule (radio-kit ADR-0006)', async () => {
    const { f, c } = await installed();
    const summary = join(mkdtempSync(join(f.dir, 'summary-')), 'summary.md');
    writeFileSync(summary, '');
    const api: string[] = [];
    const fetchImpl = (async (u: string, init?: RequestInit) => {
      const url = String(u);
      if (!url.startsWith('https://api.cloudflare.com/')) return c.fetch(u, init);
      api.push(`${init?.method ?? 'GET'} ${url.replace('https://api.cloudflare.com/client/v4', '')}`);
      if (url.includes('/zones?name=example.org')) return Response.json({ success: true, result: [{ id: 'z1', name: 'example.org' }] });
      if (url.includes('/zones?name=')) return Response.json({ success: true, result: [] });
      if (url.endsWith('/entrypoint') && (init?.method ?? 'GET') === 'GET')
        return Response.json({ success: false, errors: [{ code: 10003 }] }, { status: 404 });
      return Response.json({ success: true, result: { id: 'rs1' } });
    }) as typeof fetch;
    const env = {
      CLOUDFLARE_API_TOKEN: 'token-value',
      CLOUDFLARE_ACCOUNT_ID: FAKE_ACCOUNT_ID,
      WA_INSTALLATION_ID: 'test-club',
      WA_CUSTOM_DOMAIN: 'awards.example.org',
      GITHUB_STEP_SUMMARY: summary,
    };
    expect(await deploy({ ...c, env, fetch: fetchImpl }, ['--ci'])).toBe(0);
    expect(api).toEqual([
      'GET /zones?name=awards.example.org',
      'GET /zones?name=example.org',
      'GET /zones/z1/rulesets/phases/http_ratelimit/entrypoint',
      'PUT /zones/z1/rulesets/phases/http_ratelimit/entrypoint',
    ]);
    expect(c.lines.join('\n')).toContain('✓ /api/ rate-limiting rule added to example.org');
    expect(readFileSync(summary, 'utf8')).toContain('- Rate limit: ✓ /api/ rate-limiting rule added to example.org');
    expect(c.lines.join('\n')).not.toContain('token-value');
  }, 300_000);

  it('stops before any write when there is no installation or no database', async () => {
    const f = fakeAccount();
    fakes.push(f);
    const c = fakeContext(f);
    expect(await deploy(c, [])).toBe(2);
    expect(c.lines.join('\n')).toMatch(/run `npm run setup` first/);
    c.lines.length = 0;
    expect(await deploy(c, ['--installation-id', 'test-club'])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/doesn't exist in this account\. Nothing was changed\. Run `npm run setup` first/);
    expect(kinds(f)).toEqual(['d1 list']);
  });

  it('without the kit, exits 1 naming the guide with no runner call', async () => {
    const { f, c } = await installed();
    expect(await deploy({ ...c, kitPresent: () => false }, [])).toBe(1);
    expect(c.lines.join('\n')).toMatch(/docs\/INSTALL\.md#radio-kit-access/);
    expect(f.calls).toEqual([]);
  }, 300_000);

  it('a migration failure publishes nothing and prints the bookmark and restore line', async () => {
    const { f, c } = await installed();
    f.failNext('migrations apply', 'X [ERROR] near "oops": syntax error');
    expect(await deploy(c, [])).toBe(1);
    const out = c.lines.join('\n');
    expect(out).toMatch(/Migrations failed; the site was not published/);
    expect(out).toMatch(
      /Rollback:\n {2}database: npx wrangler d1 time-travel restore test-club-db --bookmark=0000001a-\S+ -c wrangler\.jsonc\n {2}site: {5}npx wrangler rollback -c wrangler\.jsonc/,
    );
    expect(kinds(f)).not.toContain('deploy');
  }, 300_000);

  it('a smoke failure exits 1 with the rollback lines (SC-003)', async () => {
    const { f, c } = await installed();
    const code = await deploy(
      { ...c, fetch: (async (u: string) => (String(u).endsWith('/version') ? new Response('{"version":"0.0.1"}') : f.fetch(u))) as typeof fetch },
      [],
    );
    expect(code).toBe(1);
    const out = c.lines.join('\n');
    expect(out).toMatch(/\[8\/8\] Smoke checks: ✗ .*Version failed \(expected 0\.1\.42, the site reports 0\.0\.1\)/);
    expect(out).toMatch(/Rollback:/);
  }, 300_000);

  it('--dry-run builds and validates with no account and no runner call', async () => {
    const { f, c } = await installed();
    const done: string[] = [];
    expect(await deploy({ ...c, build: async () => void done.push('build'), validate: async (p) => void done.push(p) }, ['--dry-run'])).toBe(0);
    expect(f.calls).toEqual([]);
    expect(done).toEqual(['build', join(c.root, 'wrangler.dryrun.generated.jsonc')]);
    expect(readFileSync(done[1]!, 'utf8')).toContain('00000000-0000-0000-0000-000000000000');
    expect(existsSync(join(c.root, 'wrangler.dryrun.generated.jsonc'))).toBe(true);
  }, 300_000);
});

// 018 (FR-011, FR-012; SC-004): another product's installation is refused before any change.
describe('another product’s installation', () => {
  it('a database holding another product’s data stops deploy at step 3: no bookmark, no migrations, no publish', async () => {
    const { f, c } = await installed();
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      // Synthetic: the shared database's history now starts with War Machines' first migration.
      await db.prepare("UPDATE d1_migrations SET name = '0001_initial.sql' WHERE id = (SELECT MIN(id) FROM d1_migrations)").run();
    } finally {
      await dispose();
    }
    const before = f.site.version;
    expect(await deploy(c, [])).not.toBe(0);
    expect(c.lines.join('\n')).toMatch(
      /\[3\/8\] Database test-club-db holds another product's data \(its first migration is 0001_initial\.sql; this product's first migration is 0001_refdata\.sql\)\. Nothing was changed\./,
    );
    expect(kinds(f)).toEqual(['d1 list']);
    expect(f.site.version).toBe(before);
  }, 300_000);

  it('another product’s installation record is refused before any call', async () => {
    const { f, c } = await installed();
    const p = join(c.root, '.wa', 'installation.json');
    const m = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
    expect(m.product).toBe('worked-all');
    writeFileSync(p, JSON.stringify({ ...m, product: 'war-machines' }));
    await expect(deploy(c, [])).rejects.toThrow(/\.wa\/installation\.json\) belongs to war-machines, not worked-all/);
    expect(f.calls).toEqual([]);
  }, 300_000);

  it('the Worker and the database are named from one installation id (C1)', async () => {
    const { databaseNameFor, workerNameFor } = await import('./product.js');
    expect([workerNameFor('club-x'), databaseNameFor('club-x')]).toEqual(['club-x', 'club-x-db']);
  });
});
