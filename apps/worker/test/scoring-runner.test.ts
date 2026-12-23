/**
 * ADR-0041, spec 039: the scoring runner, driven directly. Its alarm drains the queue on the caller's
 * clock, a kick reports a stuck runner, the day's alarms are capped, and one round keeps to the
 * contract (contracts/runner.md "One round"). The cron's kicks are tested in cron-005.test.ts.
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR } from '../src/refdata/jobs.js';
import {
  RUNNER_DAILY_INVOCATIONS,
  RUNNER_QUERY_BUDGET,
  RUNNER_STUCK_SECONDS,
  countingD1,
  type DrainResult,
  type RunnerState,
  type ScoringRunner,
} from '../src/scoring/runner.js';
import { SCORING_READS_PER_DAY } from '../src/scoring/limits.js';
import { dayOf, recordWritesStmt } from '../src/scoring/usage.js';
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

describe('the scoring runner (ADR-0041)', () => {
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

  it('039 T017: sums the rows read, matching D1 own meta, first() included', async () => {
    await env.DB.batch(
      Array.from({ length: 30 }, (_, i) => env.DB.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES (?1, '1', 0)").bind(`t017.${i}`)),
    );
    const sql = "SELECT key FROM settings WHERE key LIKE 't017.%' ORDER BY key";
    const own = [
      (await env.DB.prepare(sql).all()).meta.rows_read,
      (await env.DB.prepare(sql).run()).meta.rows_read,
      ...(await env.DB.batch([env.DB.prepare(sql), env.DB.prepare('SELECT COUNT(*) FROM settings')])).map((r) => r.meta.rows_read),
    ];
    expect(own[0]).toBeGreaterThanOrEqual(30);
    const c = countingD1(env.DB);
    await c.db.prepare(sql).all();
    await c.db.prepare(sql).run();
    await c.db.batch([c.db.prepare(sql), c.db.prepare('SELECT COUNT(*) FROM settings')]);
    expect(c.rowsRead()).toBe(own.reduce((a, b) => a + b, 0));
    // first(): the same rows as all(), and the row (or one column of it) it always gave.
    const before = c.rowsRead();
    expect(await c.db.prepare(sql).first()).toEqual({ key: 't017.0' });
    expect(await c.db.prepare(sql).first('key')).toBe('t017.0');
    expect(await c.db.prepare("SELECT key FROM settings WHERE key = 'none'").first()).toBeNull();
    expect(c.rowsRead() - before).toBeGreaterThanOrEqual(2 * own[0]!);
    expect(c.queries()).toBe(6);
  });
});

/** Runs one round now, with no alarm left behind, on T's clock. */
const round = async (): Promise<DrainResult> => {
  await setState({ offset: T - Math.floor(Date.now() / 1000), kickedAt: T });
  return runInDurableObject(runner(), async (o: ScoringRunner, state) => {
    const r = await o.drain(env.DB);
    await state.storage.deleteAlarm();
    return r;
  });
};
const status = () => runInDurableObject(runner(), (o: ScoringRunner) => o.status());
const ledger = () =>
  env.DB.prepare('SELECT runner_rounds, runner_last_at FROM usage_daily WHERE day = ?1')
    .bind(dayOf(T))
    .first<{ runner_rounds: number; runner_last_at: number }>();
const setRunner = (value: string) =>
  env.DB.prepare(
    "INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.runner', ?1, ?2) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json",
  )
    .bind(JSON.stringify(value), T)
    .run();

describe('one round (039 T023)', () => {
  it('steps nothing and arms no alarm while the switch is off', async () => {
    await pending();
    await setRunner('off');
    await setState({ offset: T - Math.floor(Date.now() / 1000), kickedAt: T });
    const r = await runInDurableObject(runner(), (o: ScoringRunner) => o.drain(env.DB));
    expect(r).toMatchObject({ outcome: 'off', steps: 0, again: false });
    expect(await status()).toMatchObject({ alarm: null, kickedAt: null });
    expect(await doneAt()).toBeNull();
  });

  it('pauses at the read guard: no step, no alarm, and kickedAt cleared', async () => {
    await pending();
    await recordWritesStmt(env.DB, 0, T, 0, { rowsRead: SCORING_READS_PER_DAY }).run();
    await setState({ offset: T - Math.floor(Date.now() / 1000), kickedAt: T });
    const r = await runInDurableObject(runner(), (o: ScoringRunner) => o.drain(env.DB));
    expect(r).toMatchObject({ outcome: 'paused', steps: 0, again: false });
    expect(await status()).toMatchObject({ alarm: null, kickedAt: null });
    expect(await doneAt()).toBeNull();
    expect((await ledger())!.runner_rounds).toBe(1);
  });

  it('mirrors each round in the ledger, with no extra query in a round that steps', async () => {
    await pending();
    const r = await round();
    expect(r.steps).toBeGreaterThan(0);
    expect(await ledger()).toEqual({ runner_rounds: 1, runner_last_at: T });
    // The guard and the queue check, then the steps' own queries: nothing else.
    expect(r.queries).toBe(2 + r.stepQueries.reduce((a, b) => a + b, 0));
    await round();
    expect((await ledger())!.runner_rounds).toBe(2);
  });

  it('never makes more than 40 queries, and comes back for the rest', async () => {
    for (let i = 0; i < 40; i++) await pending();
    const r = await round();
    expect(r.queries).toBeLessThanOrEqual(RUNNER_QUERY_BUDGET);
    expect(r.again).toBe(true);
    expect(r.steps).toBeGreaterThanOrEqual(1);
  });

  it('logs one line of counts with exactly the contract fields', async () => {
    await pending();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await round();
    const [line, ...more] = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"event":"scoring_runner"'));
    expect(more).toEqual([]);
    const fields = JSON.parse(line!) as Record<string, unknown>;
    expect(Object.keys(fields).sort()).toEqual(['again', 'cpuMs', 'event', 'invocations', 'mapped', 'outcome', 'queries', 'rowsRead', 'steps'].sort());
    for (const k of ['steps', 'mapped', 'queries', 'rowsRead', 'cpuMs', 'invocations']) expect(typeof fields[k]).toBe('number');
    expect(fields.rowsRead).toBeGreaterThan(0);
    expect(line).not.toMatch(/\b[A-Z0-9]{1,4}\d[A-Z0-9]{0,7}[A-Z]\b/);
  });

  it('makes at most 3 queries with an empty queue', async () => {
    const r = await round();
    expect(r).toMatchObject({ outcome: 'idle', steps: 0, again: false });
    expect(r.queries).toBeLessThanOrEqual(3);
    expect(await status()).toMatchObject({ kickedAt: null });
  });
});
