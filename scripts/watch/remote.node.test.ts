/**
 * 015 T019: `watch --ci` against the 009 fake Cloudflare account. The installation comes from the
 * environment as for `deploy --ci`; only read-only Wrangler calls are made; wrangler.jsonc is untouched.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { FAKE_ACCOUNT_ID, fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from '../ops/fake-account.js';
import { setup } from '../ops/setup-steps.js';
import { fakeTracker } from './fake-tracker.js';
import { openInstallationDb, WATCH_CONFIG, watchTarget } from './remote.js';
import { runWatch } from './run.js';

let f: FakeAccount;
let c: TestContext;

beforeAll(async () => {
  f = fakeAccount();
  c = fakeContext(f);
  const code = await setup(c, ['--yes', '--installation-id', 'test-club', '--club-name', 'Test ARC', '--first-contest', 'no', '--country-file', SYNTHETIC_CTY]);
  if (code !== 0) throw new Error(c.lines.join('\n'));
}, 300_000);

describe('watch --ci', () => {
  it('needs the token, account and installation in the environment', () => {
    expect(() => watchTarget(c, true)).toThrow(/--ci needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, WA_INSTALLATION_ID/);
  });

  it('opens the installation read-only and keeps the notice, with read-only Wrangler calls only', async () => {
    const ci: TestContext = { ...c, env: { CLOUDFLARE_API_TOKEN: 'x', CLOUDFLARE_ACCOUNT_ID: FAKE_ACCOUNT_ID, WA_INSTALLATION_ID: 'test-club' } };
    const before = readFileSync(join(c.root, 'wrangler.jsonc'), 'utf8');
    const from = f.calls.length;
    const gh = fakeTracker();
    const now = Math.floor(c.now().getTime() / 1000);
    const r = await runWatch(
      { summary: false, print: false, local: false, ci: true, json: false },
      {
        open: () => openInstallationDb(ci, watchTarget(ci, true)),
        tracker: gh,
        now,
        environment: 'remote',
        backups: async () => [],
        out: () => undefined,
        keepalive: true,
      },
    );
    expect(r.code).toBe(0);
    // A fresh installation: never run its schedule, and no backup yet.
    expect(r.result.mode === 'check' && r.result.actions.map((a) => a.code)).toEqual(['jobs-stopped', 'backup-none']);
    expect(gh.calls).toEqual(['findOpen', 'create', 'keepalive']);
    expect(f.calls.slice(from).map((x) => x.args.slice(0, 2).join(' '))).toEqual(['d1 list']);
    expect(existsSync(join(c.root, WATCH_CONFIG))).toBe(true);
    expect(readFileSync(join(c.root, 'wrangler.jsonc'), 'utf8')).toBe(before);
  });

  it("an installation that doesn't exist is unreadable: exit 1 with a notice", async () => {
    const ci: TestContext = { ...c, env: { CLOUDFLARE_API_TOKEN: 'x', CLOUDFLARE_ACCOUNT_ID: FAKE_ACCOUNT_ID, WA_INSTALLATION_ID: 'other-club' } };
    const gh = fakeTracker();
    const r = await runWatch(
      { summary: false, print: false, local: false, ci: true, json: false },
      { open: () => openInstallationDb(ci, watchTarget(ci, true)), tracker: gh, now: 0, environment: 'remote', backups: async () => [], out: () => undefined },
    );
    expect(r.code).toBe(1);
    expect(gh.issues[0]!.body).toContain('other-club-db not found');
  });
});
