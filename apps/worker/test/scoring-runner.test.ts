/**
 * ADR-0041, spec 039 release A: the scoring runner is deployed but nothing calls it yet, so the cron
 * scores exactly as before. These tests drive the runner directly: its alarm drains the queue on the
 * caller's clock, a kick reports a stuck runner, and the day's alarms are capped. Release B makes the
 * cron and requests kick it (039 tasks T019-T025).
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR, runRefdataJobs } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';
import { RUNNER_DAILY_INVOCATIONS, RUNNER_STUCK_SECONDS, countingD1, type RunnerState, type ScoringRunner } from '../src/scoring/runner.js';
import { resetDb } from './helpers.js';

const T = Date.UTC(2027, 5, 1, 12) / 1000;

const runner = () => env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
const pending = () =>
  env.DB.prepare(
    'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'gone\', \'entrant\', \'{"player":1,"cause":"withdrawal"}\', ?1)',
  )
    .bind(T)
    .run();
const doneAt = async () => (await env.DB.prepare('SELECT done_at FROM rescore_requests').first<{ done_at: number | null }>())?.done_at ?? null;
/**
 * Waits until no alarm is set (an alarm that has started clears it only when it ends). The runner can
 * interleave calls while it waits on D1, so a test that sets off a real alarm waits for it before ending.
 */
const settle = () =>
  vi.waitFor(async () => expect((await runInDurableObject(runner(), (o: ScoringRunner) => o.status())).alarm).toBeNull(), { timeout: 10_000 });
/** Sets the runner's own state (and no alarm), as if it had run before. */
const setState = (s: Partial<RunnerState>) =>
  runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.put('state', { lastStepAt: null, kickedAt: null, offset: 0, day: Math.floor(Date.now() / 86_400_000), invocations: 0, ...s });
  });

beforeEach(async () => {
  // Alarms really fire in the test pool, and one set by an earlier test may still be due.
  await runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await resetDb();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  await env.DB.prepare("UPDATE job_state SET next_run_at = ?1 WHERE job <> 'scoring'")
    .bind(T + 6 * HOUR)
    .run();
});
afterEach(() => vi.restoreAllMocks());

describe('the scoring runner (ADR-0041), release A', () => {
  it('is not kicked by the cron: the cron scores by itself and the runner stays idle', async () => {
    await pending();
    const r = await runRefdataJobs(env, T, { jobs: JOBS });
    expect(r.job).toBe('scoring');
    expect(r).not.toHaveProperty('runner');
    expect(await doneAt()).toBe(T);
    const s = await runInDurableObject(runner(), (o: ScoringRunner) => o.status());
    expect(s).toMatchObject({ alarm: null, invocations: 0, kickedAt: null });
  });

  it("drains the queue at its alarm, on the caller's clock", async () => {
    await pending();
    const k = await runner().kick(T);
    expect(k).toMatchObject({ running: true, stuck: false });
    // The platform runs the alarm the kick set.
    await vi.waitFor(async () => expect(await doneAt()).not.toBeNull(), { timeout: 10_000 });
    // The request was completed at the caller's time (2027), not the platform's.
    expect(await doneAt()).toBeGreaterThanOrEqual(T);
    expect(await doneAt()).toBeLessThan(T + 60);
    const s = await runInDurableObject(runner(), (o: ScoringRunner) => o.status());
    expect(s).toMatchObject({ kickedAt: null, invocations: 1, alarm: null });
    expect(s.lastStepAt).toBeGreaterThanOrEqual(T);
    await settle();
  });

  it('reports itself stuck when woken over 15 minutes ago with no step since', async () => {
    await setState({ kickedAt: T - RUNNER_STUCK_SECONDS - 60, offset: T - Math.floor(Date.now() / 1000) });
    await runInDurableObject(runner(), (_o: ScoringRunner, state) => state.storage.setAlarm(Date.now() + 3_600_000));
    expect(await runner().kick(T)).toMatchObject({ running: false, stuck: true });
    await runInDurableObject(runner(), (_o: ScoringRunner, state) => state.storage.deleteAlarm());
  });

  it("does no work once it has used the day's alarms", async () => {
    await pending();
    await setState({ invocations: RUNNER_DAILY_INVOCATIONS });
    expect(await runner().kick(T)).toMatchObject({ running: false, stuck: false });
    await runInDurableObject(runner(), async (o: ScoringRunner, state) => {
      await state.storage.deleteAlarm();
      expect((await o.drain(env.DB)).outcome).toBe('daily-limit');
    });
    expect(await doneAt()).toBeNull();
    await settle();
  });

  it('counts D1 queries, a batch as one', async () => {
    const c = countingD1(env.DB);
    await c.db.prepare('SELECT 1').first();
    await c.db.prepare('SELECT ?1').bind(2).all();
    await c.db.batch([c.db.prepare('SELECT 1'), c.db.prepare('SELECT 2')]);
    expect(c.queries()).toBe(3);
  });
});
