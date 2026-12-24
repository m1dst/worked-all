/**
 * 040 US3 (FR-014; research R11): published results keep the callsign they were published with.
 * After a switch, every part of a finalised contest's results, adjustments included, shows the old
 * callsign, and nothing published changes.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { addAlias } from '../../src/entrants/aliases.js';
import { switchPrimary } from '../../src/entrants/primary.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { finalise } from '../../src/results/finalise.js';
import { client } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';

const LATER = JUDGING_NOW + 86_400;
const get = (path: string) => client({ now: LATER + 120 }).get(path);
const db = () => env.DB;

const published = async () => {
  const q = async (sql: string) => (await db().prepare(sql).all()).results;
  return {
    rows: await q('SELECT * FROM result_rows ORDER BY contest_id, revision, board, player_id'),
    awards: await q('SELECT * FROM award_results ORDER BY contest_id, revision, award_id, place, seq'),
    fun: await q('SELECT * FROM fun_award_results ORDER BY contest_id, revision, kind, player_id'),
    certificates: await q('SELECT * FROM certificates ORDER BY ref'),
  };
};

describe('results finalised before a switch', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('show the old callsign everywhere, adjustments included; nothing published changes', async () => {
    await makeAdjustment(db(), {
      contestId: 'wae-2027',
      callsign: 'M1DST',
      kind: 'points',
      board: 'overall',
      amount: -2,
      publicReason: 'Duplicate contacts',
      privateNote: 'n',
      actor: 'j',
      reason: 'r',
      now: JUDGING_NOW,
    });
    await finalise(db(), { contestId: 'wae-2027', actor: 'j', reason: 'r', now: JUDGING_NOW + 60 });
    const before = await published();
    const pid = await playerId('M1DST');
    await addAlias(db(), { playerId: pid, alias: 'M9DST', organiser: 'M0ORG', reason: 'upgrade', now: LATER });
    await switchPrimary(db(), { playerId: pid, to: 'M9DST', actor: `entrant:${pid}`, reason: null, now: LATER + 60, by: 'entrant' });
    clearPublicMemo();

    const r = await get('/contests/wae-2027/results');
    expect(r.status).toBe(200);
    expect(r.json.adjustments).toEqual([expect.objectContaining({ callsign: 'M1DST', effect: '−2 points' })]);
    expect(JSON.stringify(r.json)).not.toContain('M9DST');
    const t = await get('/contests/wae-2027/results/boards/overall');
    expect(t.json.rows.find((x: { callsign: string }) => x.callsign === 'M1DST')).toMatchObject({ adjustment: -2 });
    expect(JSON.stringify(t.json)).not.toContain('M9DST');
    expect(await published()).toEqual(before);
  });
});
