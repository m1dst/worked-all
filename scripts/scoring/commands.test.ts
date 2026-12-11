/** 005 T031: the organiser's scoring commands, over the test D1. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { scriptedSeason, SEASON_END } from '../../apps/worker/test/season-005.js';
import { runCommand } from './commands.js';

const ctx = () => ({ db: env.DB, now: SEASON_END, actor: 'tester' });
const run = (...argv: string[]) => runCommand(ctx(), argv);

beforeEach(async () => {
  await resetDb();
  await scriptedSeason();
});

describe('npm run scoring', () => {
  it('rebuild says identical after the season, finds tampering, and --apply fixes it with an audit row', async () => {
    const same = await run('rebuild', 'wae-2027');
    expect(same.code).toBe(0);
    expect(same.text).toMatch(/wae-2027: identical \(3 entrants\)/);

    await env.DB.prepare(
      "UPDATE credits SET points = points + 1 WHERE (contest_id, player_id, board, key) = (SELECT contest_id, player_id, board, key FROM credits WHERE board = 'overall' ORDER BY contest_id, player_id, board, key LIMIT 1)",
    ).run();
    const diff = await run('rebuild', 'wae-2027');
    expect(diff.code).toBe(1);
    expect(diff.text).toMatch(/difference/);
    expect(diff.text).toMatch(/G4OED|M1DST/);

    expect((await run('rebuild', 'wae-2027', '--apply')).code).toBe(2);
    const fixed = await run('rebuild', 'wae-2027', '--apply', '--reason', 'tampering test');
    expect(fixed.code).toBe(0);
    expect((await run('rebuild', 'wae-2027')).code).toBe(0);
    expect(await env.DB.prepare("SELECT actor, action, target, reason FROM audit_log WHERE action = 'scoring.rebuild'").first()).toEqual({
      actor: 'organiser:tester',
      action: 'scoring.rebuild',
      target: 'wae-2027',
      reason: 'tampering test',
    });
  });

  it('requests, jobs and step', async () => {
    expect((await run('requests')).text).toBe('No pending re-score requests.');
    const jobs = await run('jobs', '--contest', 'wae-2027', '--status', 'done');
    expect(jobs.code).toBe(0);
    expect((jobs.json as unknown[]).length).toBeGreaterThan(0);
    await env.DB.prepare(
      'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'list\', \'{"list":"members","revision":9,"values":["G4OED"]}\', 1)',
    ).run();
    expect((await run('requests')).text).toMatch(/list\s+.*not started/);
    const s = await run('step', '--max', '50');
    expect(s.json).toMatchObject({ idle: true });
    expect((await run('requests')).text).toBe('No pending re-score requests.');
    expect((await run('nonsense')).code).toBe(2);
  });

  it('explain prints the engine explanation of one contact', async () => {
    const fp = (await env.DB.prepare("SELECT c.fingerprint FROM credits c WHERE c.board = 'overall' LIMIT 1").first<{ fingerprint: string }>())!.fingerprint;
    const call = fp.split('|')[0]!;
    const r = await run('explain', 'wae-2027', call, fp);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/overall: counted/);
  });
});
