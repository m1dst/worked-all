/** 005 T037: standings ranked at read time; withdrawn entrants are left out. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs } from './client.js';
import { resetDb } from './helpers.js';
import { NOW, playerId, setupWae } from './scoring-helpers.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { standings } from '../src/scoring/standings.js';

const CALLS = ['G4AAA', 'G4BBB', 'G4CCC', 'G4DDD'];

beforeEach(async () => {
  await resetDb();
  await setupWae(CALLS);
  for (const [i, call] of CALLS.entries()) {
    await registerAs(call, { now: NOW });
    const pid = await playerId(call);
    await env.DB.prepare(
      "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, first_upload_at) VALUES ('wae-2027', ?1, ?2, 0, 'entrant', 0, ?3)",
    )
      .bind(pid, call === 'G4DDD' ? 'withdrawn' : 'active', 100 + i)
      .run();
    await env.DB.prepare(
      `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
       VALUES ('wae-2027', 'overall', ?1, ?2, ?2, ?2, ?3, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
    )
      .bind(pid, [30, 30, 20, 99][i], 1000)
      .run();
  }
});

describe('standings', () => {
  it('shares ranks 1, 1, 3 and leaves withdrawn entrants out', async () => {
    const s = await standings(env.DB, createD1RefStore(env.DB), 'wae-2027', 'overall', NOW);
    expect(s.map((r) => [r.rank, r.callsign, r.score.total])).toEqual([
      [1, 'G4AAA', 30],
      [1, 'G4BBB', 30],
      [3, 'G4CCC', 20],
    ]);
  });
});

describe('ranking without reference data (006 T009)', () => {
  it('rankScores gives the same order as standings(), using only the rules', async () => {
    const { rankScores, scoreRows } = await import('../src/public/boards.js');
    const { getContest } = await import('../src/contests/store.js');
    const { contest } = (await getContest(env.DB, 'wae-2027'))!;
    const viaEngine = await standings(env.DB, createD1RefStore(env.DB), 'wae-2027', 'overall', NOW);
    const ours = rankScores(contest, 'overall', await scoreRows(env.DB, 'wae-2027', 'overall'));
    expect(ours.map((s) => [s.rank, s.callsign, s.score.total])).toEqual(viaEngine.map((s) => [s.rank, s.callsign, s.score.total]));
  });
});
