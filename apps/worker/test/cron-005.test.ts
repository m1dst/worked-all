/** 005 T030: one cron every 5 minutes; 003's due jobs first, then one scoring step (ADR-0013). */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import testConfig from '../wrangler.test.jsonc?raw';
import { HOUR, runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';
import { dayOf } from '../src/scoring/usage.js';
import { resetDb } from './helpers.js';

const T = Date.UTC(2027, 5, 1, 12) / 1000;
const calls: string[] = [];
const stubs = (): JobHandlers =>
  Object.fromEntries(
    (['country-stage', 'country-check', 'members-sync', 'invited-sync', 'prune', 'scoring', 'snapshot'] as const).map((j) => [
      j,
      async () => {
        calls.push(j);
        return { outcome: 'ok', counts: {} };
      },
    ]),
  ) as unknown as JobHandlers;

beforeEach(async () => {
  await resetDb();
  calls.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // Everything 003 runs is already done for now.
  await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job <> 'scoring'")
    .bind(T + 6 * HOUR)
    .run();
});
afterEach(() => vi.restoreAllMocks());

const pending = () =>
  env.DB.prepare(
    'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'gone\', \'entrant\', \'{"player":1,"cause":"withdrawal"}\', ?1)',
  )
    .bind(T)
    .run();

describe('the 5-minute dispatcher', () => {
  it('uses */5 * * * *', () => {
    expect(testConfig).toContain('"crons": ["*/5 * * * *"]');
  });

  it("runs 003's due jobs first, then one scoring step per invocation", async () => {
    await pending();
    await env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'country-check'").run();
    await runRefdataJobs(env, T, { jobs: stubs() });
    await runRefdataJobs(env, T + 300, { jobs: stubs() });
    expect(calls).toEqual(['country-check', 'scoring']);
    // The country check keeps its 6-hour cadence.
    expect((await env.DB.prepare("SELECT next_run_at FROM job_state WHERE job = 'country-check'").first<{ next_run_at: number }>())!.next_run_at).toBe(
      T + 6 * HOUR,
    );
  });

  it('is idle with nothing to score', async () => {
    const r = await runRefdataJobs(env, T, { jobs: stubs() });
    expect(r.job).toBe('none');
  });

  it('completes requests with the real handler, and pauses past 90,000 rows', async () => {
    await pending();
    await env.DB.prepare('INSERT INTO usage_daily (day, rows_written) VALUES (?1, 90000)').bind(dayOf(T)).run();
    expect((await runRefdataJobs(env, T, { jobs: JOBS })).outcome).toBe('paused');
    await env.DB.prepare('DELETE FROM usage_daily').run();
    const r = await runRefdataJobs(env, T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned' });
    expect((await env.DB.prepare('SELECT done_at FROM rescore_requests').first<{ done_at: number }>())!.done_at).toBe(T);
    expect((await runRefdataJobs(env, T + 300, { jobs: JOBS })).job).toBe('none');
  });
});
