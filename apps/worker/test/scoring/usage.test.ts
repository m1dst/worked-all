/** 039 T015: the read guard and the runner's ledger mirror (FR-006, FR-015; research R4, R5). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { SCORING_READS_PER_DAY, SCORING_ROWS_PER_DAY } from '../../src/scoring/limits.js';
import { countingD1 } from '../../src/scoring/runner.js';
import { dayOf, nextMidnight, pruneUsageStmt, recordWritesStmt, scoringMayRun } from '../../src/scoring/usage.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const T = Date.UTC(2027, 0, 10, 12) / 1000;
const row = () =>
  db()
    .prepare('SELECT rows_written, scoring_rows_read, runner_rounds, runner_last_at FROM usage_daily WHERE day = ?1')
    .bind(dayOf(T))
    .first<Record<string, number | null>>();
const setRunner = (value: string) =>
  db()
    .prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.runner', ?1, ?2) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json",
    )
    .bind(JSON.stringify(value), T)
    .run();

beforeEach(() => resetDb());

describe('the scoring ledger (039)', () => {
  it('adds rows read, and with round: true counts a round and keeps the latest time, in one statement', async () => {
    await recordWritesStmt(db(), 3, T, 0, { rowsRead: 500 }).run();
    expect(await row()).toEqual({ rows_written: 4, scoring_rows_read: 500, runner_rounds: 0, runner_last_at: null });
    await recordWritesStmt(db(), 0, T, 0, { rowsRead: 20, round: true }).run();
    expect(await row()).toEqual({ rows_written: 5, scoring_rows_read: 520, runner_rounds: 1, runner_last_at: T });
    await recordWritesStmt(db(), 0, T - 10, 0, { round: true }).run();
    expect(await row()).toMatchObject({ runner_rounds: 2, runner_last_at: T });
    await recordWritesStmt(db(), 0, T + 10, 0, { round: true }).run();
    expect(await row()).toMatchObject({ runner_rounds: 3, runner_last_at: T + 10 });
    // A first row of the day written by a round.
    await recordWritesStmt(db(), 0, T + 86_400, 0, { round: true }).run();
    expect(
      await db()
        .prepare('SELECT runner_rounds, runner_last_at FROM usage_daily WHERE day = ?1')
        .bind(dayOf(T + 86_400))
        .first(),
    ).toEqual({ runner_rounds: 1, runner_last_at: T + 86_400 });
  });

  it('the guard is one query: reads, then writes, and the runner switch', async () => {
    const c = countingD1(db());
    expect(await scoringMayRun(c.db, T)).toEqual({ ok: true, runner: 'on' });
    expect(c.queries()).toBe(1);

    await recordWritesStmt(db(), 0, T, 0, { rowsRead: SCORING_READS_PER_DAY - 2 }).run();
    expect((await scoringMayRun(db(), T)).ok).toBe(true);
    await recordWritesStmt(db(), 0, T, 0, { rowsRead: 2 }).run();
    expect(await scoringMayRun(db(), T)).toEqual({ ok: false, reason: 'reads', resumesAt: nextMidnight(T), runner: 'on' });

    await recordWritesStmt(db(), SCORING_ROWS_PER_DAY, T).run();
    expect(await scoringMayRun(db(), T)).toMatchObject({ ok: false, reason: 'writes' });

    await setRunner('off');
    expect(await scoringMayRun(db(), T + 86_400)).toEqual({ ok: true, runner: 'off' });
    await setRunner('on');
    expect((await scoringMayRun(db(), T + 86_400)).runner).toBe('on');
  });

  it('the weekly prune is unchanged', async () => {
    await recordWritesStmt(db(), 1, T - 31 * 86_400, 0, { rowsRead: 5 }).run();
    await recordWritesStmt(db(), 1, T, 0, { rowsRead: 5 }).run();
    await pruneUsageStmt(db(), T).run();
    expect((await db().prepare('SELECT COUNT(*) AS n FROM usage_daily').first<{ n: number }>())!.n).toBe(1);
  });
});
