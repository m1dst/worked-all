/** 006 T010 (US1, SC-002): public leaderboards. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, registerContest } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { NOW, playerId, setupWae, wae2027 } from '../scoring-helpers.js';
import { scriptedSeason, SEASON_END } from '../season-005.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { rebuildContest } from '../../src/scoring/rebuild.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { bumpScoresStmt } from '../../src/public/versions.js';

const CALLS = ['G4AAA', 'G4BBB', 'G4CCC', 'G4DDD', 'G4EEE', 'G4WWW', 'G4XXX'];
const TOTALS = [30, 30, 20, 12, 0, 99, 98];

async function score(call: string, total: number, status: 'active' | 'withdrawn' = 'active', breakdown: Record<string, number> = { VOICE: total }) {
  const pid = await playerId(call);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, grp) VALUES ('wae-2027', ?1, ?2, 0, 'entrant', 0, 'SWINDON')",
    ).bind(pid, status),
    env.DB.prepare(
      `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
       VALUES ('wae-2027', 'overall', ?1, ?2, ?2, ?2, ?3, NULL, ?4, '[]', '{}', 'x', 'h', 0)`,
    ).bind(pid, total, 1000 + total, JSON.stringify(breakdown)),
  ]);
}

describe('GET /contests/:id/boards/:board', () => {
  beforeEach(async () => {
    await resetDb();
    await setupWae(CALLS);
    for (const call of CALLS) await registerAs(call, { now: NOW });
    for (const [i, call] of CALLS.slice(0, 5).entries()) await score(call, TOTALS[i]!);
    await score('G4WWW', 99, 'withdrawn');
    await score('G4XXX', 98);
    await env.DB.prepare("UPDATE players SET status = 'deleted' WHERE callsign = 'G4XXX'").run();
  });

  it('ranks 1, 1, 3 with breakdowns and clubs, without withdrawn or deleted entrants', async () => {
    const r = await client({ now: NOW }).get('/contests/wae-2027/boards/overall');
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=30');
    expect(r.json.rows.map((x: { rank: number; callsign: string }) => [x.rank, x.callsign])).toEqual([
      [1, 'G4AAA'],
      [1, 'G4BBB'],
      [3, 'G4CCC'],
      [4, 'G4DDD'],
      [5, 'G4EEE'],
    ]);
    expect(r.json.rows[0]).toMatchObject({ group: 'SWINDON', total: 30, breakdown: { VOICE: 30 } });
    expect(r.json.board.breakdown).toEqual([{ key: 'VOICE', label: 'Voice' }]);
    expect(r.json.boards.map((b: { id: string }) => b.id)).toEqual(['overall', 'swindon', 'andover']);
    expect(JSON.stringify(r.json)).not.toMatch(/G4WWW|G4XXX/);
  });

  it('refuses hidden boards and drafts; shows a new score on the next request; reads little on a hit', async () => {
    const hidden = { ...wae2027, id: 'wae-hidden', leaderboards: wae2027.leaderboards.map((b) => (b.id === 'swindon' ? { ...b, hidden: true } : b)) };
    await registerContest(hidden, 'open');
    await registerContest({ ...wae2027, id: 'wae-draft' }, 'draft');
    const c = client({ now: NOW });
    expect((await c.get('/contests/wae-hidden/boards/swindon')).status).toBe(404);
    expect((await c.get('/contests/wae-draft/boards/overall')).status).toBe(404);
    expect((await c.get('/contests/wae-2027/boards/nope')).status).toBe(404);

    expect((await c.get('/contests/wae-2027/boards/overall')).json.rows[0].callsign).toMatch(/G4AAA|G4BBB/);
    await env.DB.batch([
      env.DB.prepare("UPDATE scores SET total = 50 WHERE player_id = (SELECT id FROM players WHERE callsign = 'G4EEE')"),
      bumpScoresStmt(env.DB, 'wae-2027', NOW),
    ]);
    expect((await c.get('/contests/wae-2027/boards/overall')).json.rows[0]).toMatchObject({ rank: 1, callsign: 'G4EEE', total: 50 });

    clearPublicMemo();
    const counted = countingDb(env.DB);
    const { cachedJson } = await import('../../src/public/cache.js');
    const { boardVersionStmt } = await import('../../src/public/versions.js');
    await cachedJson(counted.db, 'board:wae-2027:overall', boardVersionStmt(counted.db, 'wae-2027', NOW), async () => ({}), NOW);
    expect(counted.queries()).toBeLessThanOrEqual(2);
  });
});

describe('leaderboards equal the engine ranking of a full rebuild (SC-002)', () => {
  it('after the scripted 005 season', async () => {
    await resetDb();
    await scriptedSeason();
    const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', SEASON_END);
    const { rankScores } = await import('../../src/public/boards.js');
    const { getContest } = await import('../../src/contests/store.js');
    const { contest } = (await getContest(env.DB, 'wae-2027'))!;
    const entries = (
      await env.DB.prepare(
        "SELECT e.player_id AS p, e.first_upload_at AS f FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = 'wae-2027' AND e.status = 'active' AND p.status <> 'deleted'",
      ).all<{ p: number; f: number | null }>()
    ).results;
    const active = new Set(entries.map((x) => x.p));
    const firstUpload = new Map(entries.map((x) => [x.p, x.f]));
    for (const board of ['overall', 'swindon', 'andover']) {
      const rows = rebuilt.entrants
        .filter((e) => active.has(e.playerId))
        .flatMap((e) =>
          e.scores
            .filter((s) => s.board === board)
            .map((s) => ({
              player_id: e.playerId,
              callsign: e.callsign,
              grp: null,
              first_upload_at: firstUpload.get(e.playerId) ?? null,
              total: s.total,
              entities: s.entities,
              credits: s.credits,
              reached_at: s.reachedAt,
              completed_at: s.completedAt,
              breakdown_json: s.breakdown,
              bonuses_json: s.bonuses,
            })),
        );
      const want = rankScores(contest, board, rows).map((r) => [r.rank, r.callsign, r.score.total]);
      const got = (await client({ now: SEASON_END }).get(`/contests/wae-2027/boards/${board}`)).json.rows.map(
        (r: { rank: number; callsign: string; total: number }) => [r.rank, r.callsign, r.total],
      );
      expect(got, board).toEqual(want);
    }
  });
});
