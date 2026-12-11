/**
 * 025 T019 (research R6): a run stops before a chunk would pass the day's write budget, and the
 * same command the next day carries on; the end result is the same as one uninterrupted run.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { dayOf, nextMidnight, rowsWrittenToday } from '../../src/scoring/usage.js';
import { resetDb } from '../helpers.js';
import { CONTEST, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from './helpers.js';

const DAY = 86_400;
const results = async () =>
  JSON.stringify(
    await Promise.all(
      [
        'SELECT p.callsign, c.fingerprint, c.created_at, c.qso_at FROM contacts c JOIN players p ON p.id = c.player_id ORDER BY 1, 2',
        'SELECT p.callsign, k.board, k.key, k.fingerprint, k.points FROM credits k JOIN players p ON p.id = k.player_id ORDER BY 1, 2, 3',
        'SELECT p.callsign, s.board, s.total, s.breakdown_json FROM scores s JOIN players p ON p.id = s.player_id ORDER BY 1, 2',
        'SELECT p.callsign, e.status, e.grp, e.first_upload_at FROM entries e JOIN players p ON p.id = e.player_id ORDER BY 1',
      ].map(async (q) => (await env.DB.prepare(q).all()).results),
    ),
  );
const run = async (now: number, budget?: number) =>
  runImport(env.DB, refStore(), {
    contestId: CONTEST,
    source: await readSource(sourceFiles()),
    now,
    organiser: 'test',
    reason: 'r',
    chunkSize: 2,
    ...(budget ? { budget } : {}),
  });

describe('the daily write budget', () => {
  it('stops before the chunk that would pass it, and finishes the next day with the same results', async () => {
    await scrabbleIn('judging');
    await run(RERUN_NOW);
    const uninterrupted = await results();

    await resetDb();
    await scrabbleIn('judging');
    const first = await run(RERUN_NOW, 60);
    expect(first).toMatchObject({ ok: true, done: false, stoppedForBudget: true, resumesAt: nextMidnight(RERUN_NOW) });
    expect(first.ok && first.rowsWritten).toBeGreaterThan(0);
    expect(await rowsWrittenToday(env.DB, RERUN_NOW)).toBeLessThanOrEqual(60);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE action = 'rerun.import'").first<{ n: number }>())?.n).toBe(1);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM contest_reruns').first<{ n: number }>())?.n).toBe(0);

    let day = RERUN_NOW;
    let r = first;
    for (let i = 0; i < 20 && r.ok && !r.done; i++) {
      day += DAY;
      r = await run(day, 60);
      expect(await rowsWrittenToday(env.DB, day), dayOf(day)).toBeLessThanOrEqual(60);
    }
    expect(r).toMatchObject({ ok: true, done: true });
    expect(await results()).toBe(uninterrupted);
  });
});
