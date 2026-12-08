/** 006 T011 (US1): weekly rank snapshots and movement. */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client, registerAs } from '../client.js';
import { resetDb } from '../helpers.js';
import { NOW, playerId, setupWae } from '../scoring-helpers.js';
import { isoWeek, snapshotContest } from '../../src/public/snapshot.js';
import { bumpScoresStmt } from '../../src/public/versions.js';
import { nextMondayUtc, runRefdataJobs } from '../../src/refdata/jobs.js';
import { JOBS } from '../../src/refdata/registry.js';
import { runCommand } from '../../../../scripts/scoring/commands.js';

const CALLS = ['G4AAA', 'G4BBB', 'G4CCC'];
const DAY = 86_400;

async function setTotal(call: string, total: number) {
  const pid = await playerId(call);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
       VALUES ('wae-2027', 'overall', ?1, ?2, ?2, ?2, 1, NULL, '{}', '[]', '{}', 'x', 'h', 0)
       ON CONFLICT (contest_id, board, player_id) DO UPDATE SET total = excluded.total`,
    ).bind(pid, total),
    bumpScoresStmt(env.DB, 'wae-2027', NOW),
  ]);
}

beforeEach(async () => {
  await resetDb();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  await setupWae(CALLS);
  for (const call of CALLS) {
    await registerAs(call, { now: NOW });
    await env.DB.prepare(
      "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0)",
    )
      .bind(await playerId(call))
      .run();
  }
  await setTotal('G4AAA', 30);
  await setTotal('G4BBB', 20);
});
afterEach(() => vi.restoreAllMocks());

describe('weekly snapshots', () => {
  it('ISO weeks and next Mondays', () => {
    expect(isoWeek(Date.UTC(2027, 0, 4) / 1000)).toBe('2027-W01');
    expect(isoWeek(Date.UTC(2027, 0, 3) / 1000)).toBe('2026-W53');
    expect(isoWeek(Date.UTC(2027, 11, 2) / 1000)).toBe('2027-W48');
    expect(nextMondayUtc(Date.UTC(2027, 11, 2, 12) / 1000)).toBe(Date.UTC(2027, 11, 6) / 1000);
    expect(nextMondayUtc(Date.UTC(2027, 11, 6) / 1000)).toBe(Date.UTC(2027, 11, 13) / 1000);
  });

  it('movement against the latest snapshot: up, down, same and new', async () => {
    const c = client({ now: NOW });
    expect((await c.get('/contests/wae-2027/boards/overall')).json.rows[0].movement).toBeUndefined();
    await snapshotContest(env.DB, 'wae-2027', NOW);
    await setTotal('G4BBB', 40);
    await setTotal('G4CCC', 5);
    const rows = (await c.get('/contests/wae-2027/boards/overall')).json.rows as { callsign: string; movement: unknown }[];
    expect(Object.fromEntries(rows.map((r) => [r.callsign, r.movement]))).toEqual({
      G4BBB: { kind: 'up', by: 1 },
      G4AAA: { kind: 'down', by: 1 },
      G4CCC: { kind: 'new' },
    });
  });

  it('the scheduled job runs weekly before scoring, skips final contests, and the prune keeps 8 weeks', async () => {
    await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job NOT IN ('snapshot')")
      .bind(NOW + 30 * DAY)
      .run();
    await env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'snapshot'").run();
    const r = await runRefdataJobs(env, NOW, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'snapshot', outcome: 'snapshot' });
    expect((await env.DB.prepare("SELECT next_run_at FROM job_state WHERE job = 'snapshot'").first<{ next_run_at: number }>())!.next_run_at).toBe(
      nextMondayUtc(NOW),
    );
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM rank_snapshots').first()).toEqual({ n: 2 });

    for (let w = 1; w <= 9; w++) await snapshotContest(env.DB, 'wae-2027', NOW + w * 7 * DAY);
    await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job <> 'prune'")
      .bind(NOW + 900 * DAY)
      .run();
    await env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'prune'").run();
    await runRefdataJobs(env, NOW + 70 * DAY, { jobs: JOBS });
    expect(await env.DB.prepare("SELECT COUNT(DISTINCT week) AS n FROM rank_snapshots WHERE contest_id = 'wae-2027'").first()).toEqual({ n: 8 });

    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2027'").run();
    await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job <> 'snapshot'")
      .bind(NOW + 900 * DAY)
      .run();
    await env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'snapshot'").run();
    expect((await runRefdataJobs(env, NOW + 80 * DAY, { jobs: JOBS })).outcome).toBe('done');
  });

  it('npm run scoring -- snapshot', async () => {
    const r = await runCommand({ db: env.DB, now: NOW, actor: 't' }, ['snapshot', '--contest', 'wae-2027']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Weekly snapshot taken for 1 contest/);
  });
});
