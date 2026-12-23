/** 009 T024: `npm run doctor` over the fake account (US4; research R7). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { doctor, RUNNER_DAILY_INVOCATIONS, RUNNER_STUCK_SECONDS, type Check } from './doctor-checks.js';
import { FAKE_ACCOUNT_ID, fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount, type TestContext } from './fake-account.js';
import { REPO_ROOT } from './product.js';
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

// 039 (FR-015; contracts/ops.md): the Scoring runner line, from the live database's mirror and the
// live Worker's bindings.
describe('doctor: the Scoring runner line', () => {
  const NOW = Math.floor(Date.UTC(2026, 11, 3, 9, 0, 0) / 1000);
  const DAY = '2026-12-03';
  const TOKEN = 'cf-token-never-shown';
  let f: FakeAccount;
  let c: TestContext;
  let api: string[];
  let settings: 'runner' | 'none' | 'refused';
  beforeAll(async () => {
    ({ f, c } = await installed());
  }, 300_000);

  /** The context with an API token, and the Cloudflare API's Worker settings answered as `settings` says. */
  const withApi = (): TestContext => ({
    ...c,
    env: { ...c.env, CLOUDFLARE_API_TOKEN: TOKEN },
    fetch: (async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      if (!url.startsWith('https://api.cloudflare.com/')) return c.fetch(u, init);
      const auth = new Headers(init?.headers).get('Authorization');
      api.push(`${init?.method ?? 'GET'} ${url.replace('https://api.cloudflare.com/client/v4', '')} ${auth === `Bearer ${TOKEN}` ? 'token' : 'no token'}`);
      if (settings === 'refused') return Response.json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, { status: 403 });
      const bindings = [
        { type: 'd1', name: 'DB', id: 'x' },
        ...(settings === 'runner' ? [{ type: 'durable_object_namespace', name: 'SCORING_RUNNER', class_name: 'ScoringRunner' }] : []),
      ];
      return Response.json({ success: true, result: { bindings, compatibility_date: '2026-11-20' } });
    }) as typeof fetch,
  });

  /** Today's ledger row and the queue, as `scene` says; the switch on (missing) unless `off`. */
  async function scene(s: {
    written?: number;
    read?: number;
    rounds?: number;
    lastAgo?: number;
    requests?: number[];
    off?: { reason: string; actor: string; ago: number };
  }): Promise<void> {
    const { db, dispose } = await f.openDb(join(c.root, 'wrangler.jsonc'));
    try {
      await db.prepare('DELETE FROM usage_daily').run();
      await db.prepare('DELETE FROM rescore_requests').run();
      await db.prepare("DELETE FROM settings WHERE key = 'scoring.runner'").run();
      await db
        .prepare('INSERT INTO usage_daily (day, rows_written, uploads, scoring_rows_read, runner_rounds, runner_last_at) VALUES (?1, ?2, 0, ?3, ?4, ?5)')
        .bind(DAY, s.written ?? 0, s.read ?? 0, s.rounds ?? 0, s.lastAgo === undefined ? null : NOW - s.lastAgo)
        .run();
      for (const ago of s.requests ?? [])
        await db
          .prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('c1', 'list', '{}', ?1)")
          .bind(NOW - ago)
          .run();
      if (s.off) {
        await db
          .prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.runner', '\"off\"', ?1)")
          .bind(NOW - s.off.ago)
          .run();
        await db
          .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'scoring.runner.set', 'scoring.runner', ?3, ?4)")
          .bind(NOW - s.off.ago, s.off.actor, s.off.reason, JSON.stringify({ from: 'on', to: 'off' }))
          .run();
      }
    } finally {
      await dispose();
    }
  }

  const lineOf = (x: TestContext) => {
    const i = x.lines.findIndex((l) => l.includes(' Scoring runner: '));
    return { line: x.lines[i]?.trim() ?? '', next: x.lines[i + 1]?.trim() ?? '' };
  };

  beforeEach(() => {
    c.lines.length = 0;
    api = [];
    settings = 'runner';
  });

  it.each([
    ['idle', {}, 0, '✓ Scoring runner: idle: nothing queued; 0 rounds today', null],
    ['idle, with rounds today', { rounds: 12, lastAgo: 600 }, 0, '✓ Scoring runner: idle: nothing queued; 12 rounds today', null],
    [
      'working',
      { rounds: 840, lastAgo: 240, read: 600_000, requests: [60, 30, 10] },
      0,
      '✓ Scoring runner: working: last round 0:04 ago; 3 requests, 0 jobs queued; 840 of 20,000 rounds; 0.6 M of 2.5 M rows read',
      null,
    ],
    [
      'working, with no round recorded',
      { requests: [30] },
      0,
      '✓ Scoring runner: working: no round recorded; 1 request, 0 jobs queued; 0 of 20,000 rounds; 0.0 M of 2.5 M rows read',
      null,
    ],
    [
      'paused for reads',
      { rounds: 900, lastAgo: 60, read: 2_500_000, requests: [3000] },
      0,
      "! Scoring runner: paused until 00:00 UTC: today's 2.5 M scoring reads are used; it resumes by itself",
      null,
    ],
    [
      'paused for writes',
      { rounds: 900, lastAgo: 60, written: 90_000, requests: [3000] },
      0,
      "! Scoring runner: paused until 00:00 UTC: today's 90,000 rows written are used; it resumes by itself",
      null,
    ],
    [
      'out of rounds',
      { rounds: 20_000, lastAgo: 3000, requests: [3000] },
      0,
      '! Scoring runner: 20,000 rounds used today; the scheduled run is scoring until 00:00 UTC',
      null,
    ],
    [
      'switched off',
      { requests: [3000], off: { reason: 'testing the cron alone', actor: 'organiser:Ann', ago: 3600 } },
      0,
      '! Scoring runner: switched off ("testing the cron alone", by Ann, 2026-12-03 08:00 UTC); the scheduled run is scoring',
      'fix: npm run scoring -- runner on --reason "…"',
    ],
    [
      'stuck',
      { rounds: 30, lastAgo: 41 * 60, requests: [23 * 60, 60] },
      1,
      '✗ Scoring runner: work queued 0:23 ago with no round since 0:41 ago',
      'fix: npm run deploy; if that doesn\'t fix it, see docs/OPERATIONS.md "Scoring runner"',
    ],
    [
      'stuck, with no round recorded',
      { requests: [20 * 60] },
      1,
      '✗ Scoring runner: work queued 0:20 ago with no round recorded',
      'fix: npm run deploy; if that doesn\'t fix it, see docs/OPERATIONS.md "Scoring runner"',
    ],
  ] as const)('%s', async (_name, s, code, line, fix) => {
    await scene(s);
    const x = withApi();
    expect(await doctor(x, [])).toBe(code);
    const got = lineOf(x);
    expect(got.line).toBe(line);
    if (fix) expect(got.next).toBe(fix);
    else expect(got.next).not.toMatch(/^fix:/);
    expect(api).toEqual([`GET /accounts/${FAKE_ACCOUNT_ID}/workers/scripts/test-club/settings token`]);
    expect(x.lines.join('\n')).not.toContain(TOKEN);
  });

  it('not deployed: the live Worker has no SCORING_RUNNER binding, whatever the database says', async () => {
    await scene({ rounds: 12, lastAgo: 60, off: { reason: 'r', actor: 'organiser:Ann', ago: 60 } });
    settings = 'none';
    const x = withApi();
    expect(await doctor(x, [])).toBe(1);
    expect(lineOf(x)).toEqual({ line: '✗ Scoring runner: the live site has no scoring runner', next: 'fix: npm run deploy' });
  });

  it('the bindings API refused: the line falls back to the database alone and says so', async () => {
    await scene({ rounds: 12, lastAgo: 600 });
    settings = 'refused';
    const x = withApi();
    expect(await doctor(x, [])).toBe(0);
    expect(lineOf(x).line).toBe(
      "✓ Scoring runner: idle: nothing queued; 12 rounds today; the Worker's bindings couldn't be read (HTTP 403), so this is from the database alone",
    );
    c.lines.length = 0;
    // Stuck is still seen from the mirror.
    await scene({ rounds: 30, lastAgo: 41 * 60, requests: [23 * 60] });
    expect(await doctor(x, [])).toBe(1);
    expect(lineOf(x).line).toBe(
      "✗ Scoring runner: work queued 0:23 ago with no round since 0:41 ago; the Worker's bindings couldn't be read (HTTP 403), so this is from the database alone",
    );
    expect(x.lines.join('\n')).not.toContain(TOKEN);
  });

  it('with no API token and no Wrangler token, the line falls back to the database alone and says so', async () => {
    await scene({ rounds: 12, lastAgo: 600 });
    expect(await doctor(c, [])).toBe(0);
    expect(lineOf(c).line).toBe(
      "✓ Scoring runner: idle: nothing queued; 12 rounds today; the Worker's bindings couldn't be read (no API token), so this is from the database alone",
    );
    expect(f.calls.some((x) => x.args.join(' ') === 'auth token --json')).toBe(true);
  });

  it('--json carries state, lastRoundAt, queuedRequests, queuedJobs, rounds, rowsRead and limits', async () => {
    await scene({ rounds: 840, lastAgo: 240, read: 600_000, requests: [60, 30, 10] });
    const x = withApi();
    expect(await doctor(x, ['--json'])).toBe(0);
    const { checks } = JSON.parse(x.lines.join('\n')) as { checks: Check[] };
    expect(checks.find((k) => k.name === 'Scoring runner')).toEqual({
      section: 'Cloudflare',
      name: 'Scoring runner',
      status: 'ok',
      detail: 'working: last round 0:04 ago; 3 requests, 0 jobs queued; 840 of 20,000 rounds; 0.6 M of 2.5 M rows read',
      runner: {
        state: 'working',
        lastRoundAt: new Date((NOW - 240) * 1000).toISOString(),
        queuedRequests: 3,
        queuedJobs: 0,
        rounds: 840,
        rowsRead: 600_000,
        limits: { roundsPerDay: 20_000, rowsReadPerDay: 2_500_000, rowsWrittenPerDay: 90_000 },
        bindingsRead: true,
        scheduledRunAt: null,
      },
    });
  });

  it('the runner limits match apps/worker/src/scoring/runner.ts', () => {
    const src = readFileSync(join(REPO_ROOT, 'apps', 'worker', 'src', 'scoring', 'runner.ts'), 'utf8');
    const value = (name: string) => {
      const m = new RegExp(`export const ${name} = ([\\d_ *]+);`).exec(src);
      return m ? m[1]!.split('*').reduce((a, b) => a * Number(b.trim().replace(/_/g, '')), 1) : null;
    };
    expect(value('RUNNER_DAILY_INVOCATIONS')).toBe(RUNNER_DAILY_INVOCATIONS);
    expect(value('RUNNER_STUCK_SECONDS')).toBe(RUNNER_STUCK_SECONDS);
  });
});
