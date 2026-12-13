/**
 * 015 T007: the scheduled run records its own health (research R2, R9). A throttled heartbeat (at
 * most one row written in 15 minutes), and each job's run of consecutive failures, set in the same
 * statement as its outcome.
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { FAILED_OUTCOMES, runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { JAN_15 } from './helpers.js';

const ok = async () => ({ outcome: 'ok', counts: {} });
const handlers = (over: Partial<JobHandlers> = {}): JobHandlers => ({
  'country-stage': ok,
  'country-check': ok,
  'members-sync': ok,
  'organiser-digest': ok,
  'invited-sync': ok,
  prune: ok,
  scoring: ok,
  snapshot: ok,
  newsletter: ok,
  qrz: ok,
  ...over,
});
const cfg = { ...env, MEMBERS_CSV_URL: 'https://sheet.test/members.csv' };
const beat = async () => (await env.DB.prepare('SELECT at FROM scheduler_heartbeat WHERE id = 1').first<{ at: number }>())?.at ?? null;
const job = async (name: string) =>
  env.DB.prepare('SELECT failures, last_status, last_reason FROM job_state WHERE job = ?1').bind(name).first<{
    failures: number;
    last_status: string;
    last_reason: string | null;
  }>();
/** Makes only members-sync due: everything else is scheduled far ahead. */
async function onlyMembersDue() {
  const s = createD1RefStore(env.DB);
  await s.batch(
    (['country-check', 'prune', 'snapshot', 'invited-sync'] as const).map((j) =>
      s.jobStateStmt({ job: j, nextRunAt: JAN_15 + 1e7, lastRunAt: 0, lastStatus: 'ok' }),
    ),
  );
}
const membersDue = () => env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'members-sync'").run();

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the scheduler heartbeat', () => {
  it('is written by the first run, kept for 15 minutes, then moved on', async () => {
    expect(await beat()).toBeNull();
    await runRefdataJobs(cfg, JAN_15, { jobs: handlers() });
    expect(await beat()).toBe(JAN_15);
    await runRefdataJobs(cfg, JAN_15 + 300, { jobs: handlers() });
    expect(await beat()).toBe(JAN_15);
    await runRefdataJobs(cfg, JAN_15 + 900, { jobs: handlers() });
    expect(await beat()).toBe(JAN_15 + 900);
  });

  it('is written even when the job throws', async () => {
    await onlyMembersDue();
    await membersDue();
    await runRefdataJobs(cfg, JAN_15, {
      jobs: handlers({
        'members-sync': () => {
          throw new Error('boom');
        },
      }),
    });
    expect(await beat()).toBe(JAN_15);
  });

  it('writes at most 96 heartbeat rows across a day of 5-minute runs (Free plan)', async () => {
    let written = 0;
    const s = createD1RefStore(env.DB);
    for (let i = 0; i < 288; i++) written += (await s.heartbeatStmt(JAN_15 + i * 300).run()).meta.changes ?? 0;
    expect(written).toBeLessThanOrEqual(96);
    expect(written).toBeGreaterThanOrEqual(95);
  });
});

describe('consecutive failures', () => {
  beforeEach(onlyMembersDue);

  it('counts thrown errors run after run, keeping the reason scrubbed', async () => {
    const boom = () => {
      throw new Error('fetch https://sheet.test/members.csv failed for G4ABC');
    };
    for (let i = 1; i <= 3; i++) {
      await membersDue();
      await runRefdataJobs(cfg, JAN_15 + i * 3600, { jobs: handlers({ 'members-sync': boom }) });
      expect((await job('members-sync'))!.failures).toBe(i);
    }
    const j = (await job('members-sync'))!;
    expect(j.last_status).toBe('error');
    expect(j.last_reason).toBe('fetch <url> failed for <call>');
  });

  it('counts failed and refused outcomes, and resets on any other outcome', async () => {
    expect(FAILED_OUTCOMES).toEqual(['error', 'failed', 'refused']);
    const run = async (outcome: string, t: number) => {
      await membersDue();
      await runRefdataJobs(cfg, t, { jobs: handlers({ 'members-sync': async () => ({ outcome, counts: {} }) }) });
      return (await job('members-sync'))!.failures;
    };
    expect(await run('failed', JAN_15)).toBe(1);
    expect(await run('refused', JAN_15 + 3600)).toBe(2);
    for (const reset of ['ok', 'not-configured', 'held', 'paused', 'applied']) {
      await run('failed', JAN_15 + 7200);
      expect(await run(reset, JAN_15 + 10800), reset).toBe(0);
    }
  });
});
