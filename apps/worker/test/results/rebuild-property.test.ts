/**
 * 007 T020 (SC-002): after any sequence of adjustments, the stored results equal a full rebuild,
 * and the adjusted leaderboard equals the rebuilt scores with the adjustments applied and ranked.
 * One season, a seeded random sequence of 60 operations (disallow, points, disqualify, undo),
 * compared after every 5.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../results-helpers.js';
import { playerId, wae2027 } from '../scoring-helpers.js';
import { listAdjustments, makeAdjustment, runEntrantJobs, undoAdjustment } from '../../src/results/adjust.js';
import { adjust, type AdjustmentRow } from '../../src/results/apply.js';
import { rankScores } from '../../src/public/boards.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { compareResults, rebuildContest, storedContest } from '../../src/scoring/rebuild.js';
import type { Contest } from '@worked-all/rules-engine';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const CALLS = ['G4OED', 'M1DST', 'G4XYZ'];

describe('adjustments and the rebuild (SC-002)', () => {
  it('stay equal over a random sequence', { timeout: 300_000 }, async () => {
    await resetDb();
    await seasonInJudging();
    const store = createD1RefStore(env.DB);
    const rand = rng(20271206);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
    const base = { contestId: 'wae-2027', actor: 'judge', reason: 'property', now: JUDGING_NOW, publicReason: 'Judges’ decision' };

    for (let op = 1; op <= 60; op++) {
      const call = pick(CALLS);
      const pid = await playerId(call);
      const kind = pick(['disallow', 'disallow', 'points', 'disqualify', 'undo'] as const);
      try {
        if (kind === 'disallow') {
          const fp = await env.DB.prepare(
            `SELECT c.fingerprint FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
               AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.fingerprint = c.fingerprint) ORDER BY c.fingerprint LIMIT 1 OFFSET ?4`,
          )
            .bind(pid, Date.parse(wae2027.period.start) / 1000, Date.parse(wae2027.period.end) / 1000, Math.floor(rand() * 50))
            .first<{ fingerprint: string }>();
          if (fp) await makeAdjustment(env.DB, { ...base, callsign: call, kind, fingerprint: fp.fingerprint });
        } else if (kind === 'points') {
          await makeAdjustment(env.DB, { ...base, callsign: call, kind, board: pick(['overall', 'swindon', 'andover']), amount: pick([-7, -1, 2, 5, 20]) });
        } else if (kind === 'disqualify') {
          await makeAdjustment(env.DB, { ...base, callsign: call, kind, board: pick(['overall', null]) });
        } else {
          const live = (await listAdjustments(env.DB, 'wae-2027')).filter((a) => a.undoneAt === null);
          if (live.length) await undoAdjustment(env.DB, { contestId: 'wae-2027', id: pick(live).id, actor: 'judge', reason: 'property', now: JUDGING_NOW });
        }
      } catch (e) {
        // Refusals (a board the entrant isn't on, the 100-adjustment limit) are fine; anything else isn't.
        if (!(e && typeof e === 'object' && 'code' in e)) throw e;
      }
      for (const c of CALLS) await runEntrantJobs(env.DB, store, 'wae-2027', await playerId(c), JUDGING_NOW);

      if (op % 5 === 0) {
        const rebuilt = await rebuildContest(env.DB, store, 'wae-2027', JUDGING_NOW);
        expect(compareResults(await storedContest(env.DB, 'wae-2027'), rebuilt), `after ${op} operations`).toEqual([]);
        // The public board equals the rebuilt scores with the adjustments applied and ranked.
        const adjs = (
          await env.DB.prepare(
            "SELECT id, player_id, kind, board, amount, phase, published_in, undone_at FROM adjustments WHERE contest_id = 'wae-2027'",
          ).all<AdjustmentRow>()
        ).results;
        const callsign = new Map(await Promise.all(CALLS.map(async (c) => [await playerId(c), c] as const)));
        const firstUpload = new Map(
          (
            await env.DB.prepare("SELECT player_id, first_upload_at FROM entries WHERE contest_id = 'wae-2027'").all<{
              player_id: number;
              first_upload_at: number | null;
            }>()
          ).results.map((r) => [r.player_id, r.first_upload_at]),
        );
        const rows = rebuilt.entrants.flatMap((e) =>
          e.scores
            .filter((s) => s.board === 'overall')
            .map((s) => ({
              player_id: e.playerId,
              callsign: callsign.get(e.playerId)!,
              grp: null,
              first_upload_at: firstUpload.get(e.playerId) ?? null,
              total: s.total,
              entities: s.entities,
              credits: s.credits,
              reached_at: s.reachedAt,
              completed_at: s.completedAt,
              breakdown_json: '{}',
              bonuses_json: s.bonuses,
            })),
        );
        const expected = rankScores(wae2027 as Contest, 'overall', adjust('overall', rows, adjs)).map((r) => [r.callsign, r.rank, r.score.total]);
        const board = (await client({ now: JUDGING_NOW }).get('/contests/wae-2027/boards/overall')).json.rows as {
          callsign: string;
          rank: number;
          total: number;
        }[];
        expect(
          board.map((r) => [r.callsign, r.rank, r.total]),
          `board after ${op} operations`,
        ).toEqual(expected);
      }
    }
    expect((await listAdjustments(env.DB, 'wae-2027')).length).toBeGreaterThan(10);
  });
});
