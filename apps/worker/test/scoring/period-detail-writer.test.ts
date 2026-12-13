/**
 * 034 T007 (research R1): the score writer keeps each period board's detail beside its score,
 * worked out from the same winning credits; whole-contest boards keep none.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Contest } from '@worked-all/rules-engine';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { recount } from '../period-detail-helpers.js';
import { finalise } from '../../src/results/finalise.js';
import { correct } from '../../src/results/correct.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { CONTEST, RERUN_NOW, refStore, scrabble2026, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const contest = scrabble2026 as unknown as Contest;

describe('the score writer keeps period detail', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  });

  it('stores each month board’s detail, equal to a recount from its credits', async () => {
    const want = await recount(CONTEST, contest);
    expect(want.size).toBeGreaterThan(3);
    const stored = (
      await env.DB.prepare('SELECT player_id, board, credits, detail_json FROM scores WHERE contest_id = ?1')
        .bind(CONTEST)
        .all<{ player_id: number; board: string; credits: number; detail_json: string | null }>()
    ).results;
    for (const s of stored) {
      const k = `${s.player_id}|${s.board}`;
      if (s.board === 'year') expect(s.detail_json, k).toBeNull();
      else {
        expect(JSON.parse(s.detail_json!), k).toEqual(want.get(k));
        expect((JSON.parse(s.detail_json!) as { contacts: number }).contacts, k).toBeLessThanOrEqual(s.credits);
      }
    }
  });

  it('names a bonus only on a best contact that earned one', async () => {
    const all = (await env.DB.prepare("SELECT detail_json FROM scores WHERE contest_id = ?1 AND board <> 'year'").bind(CONTEST).all<{ detail_json: string }>())
      .results;
    for (const { detail_json } of all) {
      const best = (JSON.parse(detail_json) as { best?: { times: number; label?: string } }).best;
      if (best) expect('label' in best).toBe(best.times > 1);
    }
  });

  it('finalise freezes each row’s detail with its revision; a correction copies the then-current detail (T009)', async () => {
    const pairs = async (revision: number) =>
      (
        await env.DB.prepare(
          `SELECT r.board, r.player_id, r.detail_json AS frozen, s.detail_json AS live FROM result_rows r
             JOIN scores s ON s.contest_id = r.contest_id AND s.board = r.board AND s.player_id = r.player_id
            WHERE r.contest_id = ?1 AND r.revision = ?2`,
        )
          .bind(CONTEST, revision)
          .all<{ board: string; player_id: number; frozen: string | null; live: string | null }>()
      ).results;
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: RERUN_NOW + 60 });
    const first = await pairs(1);
    expect(first.some((p) => p.frozen !== null)).toBe(true);
    for (const p of first) expect(p.frozen, `${p.player_id}|${p.board}`).toBe(p.live);
    // The stored detail changes (as a re-score would); a correction freezes the new one, revision 1 keeps its own.
    const old = first.find((p) => p.frozen !== null)!;
    const changed = JSON.stringify({ ...(JSON.parse(old.live!) as object), contacts: 999 });
    await env.DB.prepare('UPDATE scores SET detail_json = ?4 WHERE contest_id = ?1 AND board = ?2 AND player_id = ?3')
      .bind(CONTEST, old.board, old.player_id, changed)
      .run();
    const call = (await env.DB.prepare('SELECT callsign FROM players WHERE id = ?1').bind(old.player_id).first<{ callsign: string }>())!.callsign;
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: RERUN_NOW + 90,
      publicReason: 'Late check',
      callsign: call,
      kind: 'points',
      board: 'year',
      amount: 1,
    });
    await correct(env.DB, refStore(), { contestId: CONTEST, actor: 'tester', reason: 'r', note: 'n', now: RERUN_NOW + 120 });
    const at = (rows: Awaited<ReturnType<typeof pairs>>) => rows.find((p) => p.board === old.board && p.player_id === old.player_id)!.frozen;
    expect(at(await pairs(2))).toBe(changed);
    expect(at(await pairs(1))).toBe(old.frozen);
  });
});
