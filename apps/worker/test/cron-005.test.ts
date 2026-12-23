/**
 * 005 T030: one cron every 5 minutes; 003's due jobs first, then one scoring step (ADR-0013). The
 * first block runs without ADR-0041's scoring runner, as an installation whose config has none: the
 * cron then scores alone. The second (039 T029) is the cron's side of the runner: it kicks, and scores
 * itself in every way the runner can fail.
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import testConfig from '../wrangler.test.jsonc?raw';
import type { WorkerEnv } from '../src/env.js';
import { HOUR, runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';
import { SCORING_READS_PER_DAY } from '../src/scoring/limits.js';
import { RUNNER_DAILY_INVOCATIONS, RUNNER_STUCK_SECONDS, type RunnerState, type ScoringRunner } from '../src/scoring/runner.js';
import { dayOf, nextMidnight, recordWritesStmt } from '../src/scoring/usage.js';
import { resetDb } from './helpers.js';

const T = Date.UTC(2027, 5, 1, 12) / 1000;
/** The installation's env without the runner's binding (an older config). */
const cronOnly = (): WorkerEnv => {
  const { SCORING_RUNNER: _runner, ...rest } = env;
  void _runner;
  return rest as WorkerEnv;
};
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

const runner = () => env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
const status = () => runInDurableObject(runner(), (o: ScoringRunner) => o.status());
/** Waits for any alarm the test set off to finish. */
const settle = () => vi.waitFor(async () => expect((await status()).alarm).toBeNull(), { timeout: 10_000 });
const setState = (s: Partial<RunnerState>, alarmAt?: number) =>
  runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.put('state', { lastStepAt: null, kickedAt: null, offset: 0, day: Math.floor(Date.now() / 86_400_000), invocations: 0, ...s });
    if (alarmAt !== undefined) await state.storage.setAlarm(alarmAt);
  });
const setRunner = (value: string) =>
  env.DB.prepare(
    "INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.runner', ?1, ?2) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json",
  )
    .bind(JSON.stringify(value), T)
    .run();

beforeEach(async () => {
  await runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await resetDb();
  calls.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // Everything 003 runs is already done for now, and for the next few days.
  await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job <> 'scoring'")
    .bind(T + 72 * HOUR)
    .run();
});
afterEach(() => vi.restoreAllMocks());

const pending = () =>
  env.DB.prepare(
    'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'gone\', \'entrant\', \'{"player":1,"cause":"withdrawal"}\', ?1)',
  )
    .bind(T)
    .run();
const doneAt = async () => (await env.DB.prepare('SELECT done_at FROM rescore_requests').first<{ done_at: number | null }>())?.done_at ?? null;

describe('the 5-minute dispatcher, with no runner', () => {
  it('uses */5 * * * *', () => {
    expect(testConfig).toContain('"crons": ["*/5 * * * *"]');
  });

  it("runs 003's due jobs first, then one scoring step per invocation", async () => {
    await pending();
    await env.DB.prepare("UPDATE job_state SET next_run_at = 0 WHERE job = 'country-check'").run();
    await runRefdataJobs(cronOnly(), T, { jobs: stubs() });
    await runRefdataJobs(cronOnly(), T + 300, { jobs: stubs() });
    expect(calls).toEqual(['country-check', 'scoring']);
    // The country check keeps its 6-hour cadence.
    expect((await env.DB.prepare("SELECT next_run_at FROM job_state WHERE job = 'country-check'").first<{ next_run_at: number }>())!.next_run_at).toBe(
      T + 6 * HOUR,
    );
  });

  it('is idle with nothing to score', async () => {
    const r = await runRefdataJobs(cronOnly(), T, { jobs: stubs() });
    expect(r.job).toBe('none');
    expect(r).not.toHaveProperty('runner');
  });

  it('completes requests with the real handler, and pauses past 90,000 rows', async () => {
    await pending();
    await env.DB.prepare('INSERT INTO usage_daily (day, rows_written) VALUES (?1, 90000)').bind(dayOf(T)).run();
    expect((await runRefdataJobs(cronOnly(), T, { jobs: JOBS })).outcome).toBe('paused');
    await env.DB.prepare('DELETE FROM usage_daily').run();
    const r = await runRefdataJobs(cronOnly(), T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned', runner: 'absent' });
    expect(await doneAt()).toBe(T);
    expect((await runRefdataJobs(cronOnly(), T + 300, { jobs: JOBS })).job).toBe('none');
  });

  it('039 T018: pauses at the read guard, and records the rows its steps read', async () => {
    await pending();
    await recordWritesStmt(env.DB, 0, T, 0, { rowsRead: SCORING_READS_PER_DAY }).run();
    expect((await runRefdataJobs(cronOnly(), T, { jobs: JOBS })).outcome).toBe('paused');
    expect(await doneAt()).toBeNull();
    const day2 = nextMidnight(T) + 60;
    expect((await runRefdataJobs(cronOnly(), day2, { jobs: JOBS })).outcome).toBe('scanned');
    const read = await env.DB.prepare('SELECT scoring_rows_read FROM usage_daily WHERE day = ?1').bind(dayOf(day2)).first<{ scoring_rows_read: number }>();
    expect(read!.scoring_rows_read).toBeGreaterThan(0);
  });
});

describe('the cron and the runner (039 T029)', () => {
  it('kicks the runner while scoring is due, runs nothing itself, and the runner completes the work', async () => {
    await pending();
    const r = await runRefdataJobs(env, T, { jobs: stubs() });
    expect(r).toMatchObject({ job: 'none', runner: 'kicked' });
    expect(calls).toEqual([]);
    await vi.waitFor(async () => expect(await doneAt()).not.toBeNull(), { timeout: 10_000 });
    await settle();
    expect((await runRefdataJobs(env, T + 300, { jobs: stubs() })).job).toBe('none');
  });

  it('scores itself when the kick throws', async () => {
    await pending();
    const broken = {
      ...env,
      SCORING_RUNNER: {
        idFromName: () => ({}),
        get: () => ({
          kick: async () => {
            throw new Error('runner down for G4TST');
          },
        }),
      },
    } as unknown as WorkerEnv;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const r = await runRefdataJobs(broken, T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned', runner: 'failed' });
    expect(await doneAt()).toBe(T);
    const failed = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('scoring_runner_kick_failed'));
    expect(failed).toEqual(['{"event":"scoring_runner_kick_failed"}']);
  });

  it('scores itself when the runner was woken over 15 minutes ago and has not stepped since', async () => {
    await pending();
    await setState({ kickedAt: T - RUNNER_STUCK_SECONDS - 60, offset: T - Math.floor(Date.now() / 1000) }, Date.now() + 3_600_000);
    const r = await runRefdataJobs(env, T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned', runner: 'stuck' });
    expect(await doneAt()).toBe(T);
    await runInDurableObject(runner(), (_o: ScoringRunner, state) => state.storage.deleteAlarm());
  });

  it("scores itself once the runner has used the day's rounds, and the runner takes over the next day", async () => {
    await pending();
    await setState({ invocations: RUNNER_DAILY_INVOCATIONS }, Date.now() + 3_600_000);
    const r = await runRefdataJobs(env, T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned', runner: 'daily-limit' });
    expect(await doneAt()).toBe(T);

    // A new UTC day (on the platform's clock, which the runner counts by): the runner has rounds again.
    await pending();
    await setState({ invocations: RUNNER_DAILY_INVOCATIONS, day: Math.floor(Date.now() / 86_400_000) - 1 });
    expect(await runRefdataJobs(env, T + 300, { jobs: stubs() })).toMatchObject({ job: 'none', runner: 'kicked' });
    await vi.waitFor(
      async () => expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL').first<{ n: number }>())!.n).toBe(0),
      {
        timeout: 10_000,
      },
    );
    await settle();
  });

  it('scores itself, without waking the runner, while the switch is off', async () => {
    await pending();
    await setRunner('off');
    const r = await runRefdataJobs(env, T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', outcome: 'scanned', runner: 'absent' });
    expect(await doneAt()).toBe(T);
    expect(await status()).toMatchObject({ alarm: null, invocations: 0, kickedAt: null });
  });

  it('scores itself with no binding', async () => {
    await pending();
    const r = await runRefdataJobs(cronOnly(), T, { jobs: JOBS });
    expect(r).toMatchObject({ job: 'scoring', runner: 'absent' });
    expect(await doneAt()).toBe(T);
  });

  it('leaves a runner paused by the read guard alone: not stuck the next morning, and the cron does not step meanwhile', async () => {
    await pending();
    await recordWritesStmt(env.DB, 0, T, 0, { rowsRead: SCORING_READS_PER_DAY }).run();
    expect(await runRefdataJobs(env, T, { jobs: JOBS })).toMatchObject({ job: 'none', runner: 'kicked' });
    await settle();
    expect(await status()).toMatchObject({ kickedAt: null });
    // Later the same day, past the stuck threshold: still left to the runner, and still paused.
    expect(await runRefdataJobs(env, T + RUNNER_STUCK_SECONDS + 300, { jobs: JOBS })).toMatchObject({ job: 'none', runner: 'kicked' });
    await settle();
    expect(await doneAt()).toBeNull();
    // The next morning the guard lifts and the runner scores.
    const morning = nextMidnight(T) + 300;
    expect(await runRefdataJobs(env, morning, { jobs: JOBS })).toMatchObject({ job: 'none', runner: 'kicked' });
    await vi.waitFor(async () => expect(await doneAt()).not.toBeNull(), { timeout: 10_000 });
    await settle();
    expect(await doneAt()).toBeGreaterThanOrEqual(morning);
  });
});
