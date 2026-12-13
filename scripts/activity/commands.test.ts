/** 030 T010 (contracts/cli.md; research R13): `admin activity backfill` rebuilds the summaries from past uploads. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../../apps/worker/test/fixtures/logs/g4oed-1200.adi?raw';
import { DAY, registerAs, registerContest, type Client } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload, wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { dayOf } from '../../apps/worker/src/scoring/usage.js';
import type { AdminContext } from '../admin/context.js';
import { runAdminCommand } from '../admin/commands.js';
import { route, writes } from '../admin/dispatch.js';

const records = recordsOf(g4oed1200);
const ctx: AdminContext = { db: env.DB, now: NOW + 3600, actor: 'organiser:owner', environment: 'local', database: 'test', readFile: async () => '' };
const run = (argv: string[]) => runAdminCommand(ctx, 'activity', 'backfill', argv, { backups: () => [] });
const all = async () => ({
  weeks: (await env.DB.prepare('SELECT * FROM activity_weeks ORDER BY contest_id, week').all()).results,
  members: (await env.DB.prepare('SELECT * FROM member_activity ORDER BY player_id').all()).results,
});
let c: Client;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  await registerContest({ ...wae2027, id: 'wae-copy-a', title: 'Copy' }, 'open');
  ({ c } = await registerAs('G4OED', { now: NOW - 14 * DAY }));
  // Two weeks of uploads, a replace, and a hand entry: the live fold fills the tables.
  c.now = NOW - 14 * DAY;
  await finishAll(c, (await upload(c, records.slice(0, 40))).importId);
  c.now = NOW - 14 * DAY + 60;
  await finishAll(c, (await upload(c, records.slice(40, 80))).importId);
  c.now = NOW - 7 * DAY;
  await finishAll(c, (await upload(c, records.slice(0, 60), { mode: 'replace', replaceContests: ['wae-2027'] })).importId);
  c.now = NOW;
  expect((await c.post('/contacts', { record: records[200] })).status).toBe(201);
});

describe('admin activity backfill', () => {
  it('routes as an admin group; writes only with a reason', () => {
    expect(route(['activity', 'backfill'])).toMatchObject({ kind: 'admin', group: 'activity', command: 'backfill' });
    expect(writes('activity', 'backfill', [])).toBe(false);
    expect(writes('activity', 'backfill', ['--reason', 'x'])).toBe(true);
  });

  it('previews without writing', async () => {
    const live = await all();
    await env.DB.batch([env.DB.prepare('DELETE FROM activity_weeks'), env.DB.prepare('DELETE FROM member_activity')]);
    const r = await run([]);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Would write \d+ weekly rows for 2 schemes and 1 member \(from 4 uploads\)/);
    expect(r.text).toMatch(/re-sent contacts aren't counted/);
    expect(await all()).toEqual({ weeks: [], members: [] });
    expect(live.weeks.length).toBeGreaterThan(0);
  });

  it('rebuilds exactly what the live fold wrote, is idempotent, and audits', async () => {
    const live = await all();
    await env.DB.batch([env.DB.prepare('DELETE FROM activity_weeks'), env.DB.prepare('DELETE FROM member_activity')]);
    const r = await run(['--reason', 'Fill in the season so far']);
    expect(r.code, r.text).toBe(0);
    expect(await all()).toEqual(live);
    expect((await run(['--reason', 'Again'])).code).toBe(0);
    expect(await all()).toEqual(live);
    const audit = (
      await env.DB.prepare("SELECT reason, detail_json FROM audit_log WHERE action = 'activity.backfill' ORDER BY id").all<{
        reason: string;
        detail_json: string;
      }>()
    ).results;
    expect(audit.map((a) => a.reason)).toEqual(['Fill in the season so far', 'Again']);
    expect(JSON.parse(audit[0]!.detail_json)).toMatchObject({ weeks: live.weeks.length, members: 1, uploads: 4 });
  });

  it("stops before writing anything when the day's write budget can't take it", async () => {
    await env.DB.prepare('INSERT INTO usage_daily (day, rows_written) VALUES (?1, 69990) ON CONFLICT (day) DO UPDATE SET rows_written = 69990')
      .bind(dayOf(ctx.now))
      .run();
    await env.DB.prepare('DELETE FROM member_activity').run();
    const r = await run(['--reason', 'Fill in']);
    expect(r.code).toBe(4);
    expect(r.text).toMatch(/write budget/);
    expect((await all()).members).toEqual([]);
  });
});
