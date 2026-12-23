/** 039 T004: migration 0025 adds the scoring job lease and the runner's daily counters (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';
import { NOW, playerId, setupWae } from './scoring-helpers.js';
import { createJob } from '../src/scoring/jobs.js';

const db = () => env.DB;
const columns = async (table: string) =>
  Object.fromEntries(
    (
      await db()
        .prepare(`SELECT name, type, "notnull" AS nn, dflt_value AS d FROM pragma_table_info('${table}')`)
        .all<{ name: string; type: string; nn: number; d: string | null }>()
    ).results.map((c) => [c.name, { type: c.type, notNull: !!c.nn, default: c.d }]),
  );

async function job(): Promise<number> {
  await setupWae(['M0TST']);
  await db().prepare("INSERT OR IGNORE INTO players (callsign, created_at, updated_at) VALUES ('M0TST', 0, 0)").run();
  return (await createJob(db(), { contestId: 'wae-2027', playerId: await playerId('M0TST'), cause: 'organiser', now: NOW })).id;
}

describe('migration 0025_scoring_runner', () => {
  beforeEach(() => resetDb(env.DB));

  it('scoring_jobs gains leased_by and leased_until, null on existing rows', async () => {
    const c = await columns('scoring_jobs');
    expect(c.leased_by).toEqual({ type: 'TEXT', notNull: false, default: null });
    expect(c.leased_until).toEqual({ type: 'INTEGER', notNull: false, default: null });
    const id = await job();
    expect(await db().prepare('SELECT leased_by, leased_until FROM scoring_jobs WHERE id = ?1').bind(id).first()).toEqual({
      leased_by: null,
      leased_until: null,
    });
  });

  it("leased_by admits only 'runner', 'cron' and 'page'", async () => {
    const id = await job();
    const set = (by: string) => db().prepare('UPDATE scoring_jobs SET leased_by = ?2, leased_until = 60 WHERE id = ?1').bind(id, by).run();
    for (const by of ['runner', 'cron', 'page']) await expect(set(by)).resolves.toBeTruthy();
    await expect(set('other')).rejects.toThrow(/CHECK/);
  });

  it('usage_daily gains scoring_rows_read, runner_rounds and runner_last_at; existing counters are unchanged', async () => {
    const c = await columns('usage_daily');
    expect(c.scoring_rows_read).toEqual({ type: 'INTEGER', notNull: true, default: '0' });
    expect(c.runner_rounds).toEqual({ type: 'INTEGER', notNull: true, default: '0' });
    expect(c.runner_last_at).toEqual({ type: 'INTEGER', notNull: false, default: null });
    await db().prepare("INSERT INTO usage_daily (day, rows_written, uploads, download_rows) VALUES ('2027-06-01', 5, 1, 7)").run();
    expect(await db().prepare('SELECT * FROM usage_daily').first()).toEqual({
      day: '2027-06-01',
      rows_written: 5,
      uploads: 1,
      download_rows: 7,
      scoring_rows_read: 0,
      runner_rounds: 0,
      runner_last_at: null,
    });
  });
});
