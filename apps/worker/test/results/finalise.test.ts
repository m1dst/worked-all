/** 007 T027 (US3; FR-005, FR-015, SC-007; research R7): finalising writes one unchanging record. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging, setStatus } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { buildRevision, finalise, writeRevision } from '../../src/results/finalise.js';
import { rankScores, scoreRowsByBoard } from '../../src/public/boards.js';
import { REF } from '../../src/results/certificates.js';
import { createJob } from '../../src/scoring/jobs.js';
import type { Contest } from '@worked-all/rules-engine';

const input = { contestId: 'wae-2027', actor: 'judge', reason: 'results night', now: JUDGING_NOW + 3600 };
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

describe('finalise', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('refuses outside judging, and while re-scoring work is pending', async () => {
    await setStatus('wae-2027', 'closed');
    await expect(finalise(env.DB, input)).rejects.toMatchObject({ code: 'CANNOT_FINALISE' });
    await setStatus('wae-2027', 'judging');
    await createJob(env.DB, { contestId: 'wae-2027', playerId: await playerId('G4OED'), cause: 'organiser', now: JUDGING_NOW });
    await expect(finalise(env.DB, input)).rejects.toThrow(/1 re-scoring job/);
  });

  it('writes the tables, awards, certificates and revision; publishes in one step; audited', async () => {
    await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: 'M1DST',
      kind: 'points',
      board: 'overall',
      amount: 3,
      publicReason: 'Late log accepted',
      actor: 'judge',
      reason: 'r',
      now: JUDGING_NOW,
    });
    const rules = JSON.parse((await env.DB.prepare("SELECT rules_json AS r FROM contests WHERE id = 'wae-2027'").first<{ r: string }>())!.r) as Contest;
    const byBoard = await scoreRowsByBoard(env.DB, 'wae-2027');
    const counted = countingDb(env.DB);
    const plan = await finalise(counted.db, input);

    // Every visible board's table, ranked as 006 ranks the adjusted rows.
    for (const b of rules.leaderboards.filter((x) => !x.hidden)) {
      const expected = rankScores(rules, b.id, byBoard.get(b.id) ?? []).map((r) => [r.callsign, r.rank, r.score.total]);
      const stored = (
        await env.DB.prepare('SELECT callsign, rank, total FROM result_rows WHERE contest_id = ?1 AND revision = 1 AND board = ?2 ORDER BY rank, callsign')
          .bind('wae-2027', b.id)
          .all<{ callsign: string; rank: number; total: number }>()
      ).results.map((r) => [r.callsign, r.rank, r.total]);
      expect(stored, b.id).toEqual(expected.sort((x, y) => (x[1] as number) - (y[1] as number) || String(x[0]).localeCompare(String(y[0]))));
    }
    expect(await env.DB.prepare("SELECT adjustment FROM result_rows WHERE callsign = 'M1DST' AND board = 'overall'").first()).toEqual({ adjustment: 3 });
    // Awards and certificates.
    expect(await count("SELECT COUNT(*) AS n FROM award_results WHERE contest_id = 'wae-2027' AND revision = 1")).toBe(plan.awards.length);
    const certs = (
      await env.DB.prepare("SELECT ref, kind, callsign, award_id, place FROM certificates WHERE contest_id = 'wae-2027'").all<{
        ref: string;
        kind: string;
        callsign: string;
      }>()
    ).results;
    expect(
      certs
        .filter((c) => c.kind === 'participation')
        .map((c) => c.callsign)
        .sort(),
    ).toEqual(['G4OED', 'G4XYZ', 'M1DST']);
    expect(certs.filter((c) => c.kind === 'award').length).toBe(plan.awards.filter((a) => a.playerId !== null).length);
    for (const c of certs) expect(c.ref).toMatch(REF);
    expect(new Set(certs.map((c) => c.ref)).size).toBe(certs.length);
    // The revision, status, changelog, audit and published adjustments.
    expect(
      await env.DB.prepare("SELECT revision, kind, published_by, engine_version FROM result_revisions WHERE contest_id = 'wae-2027'").first(),
    ).toMatchObject({
      revision: 1,
      kind: 'final',
      published_by: 'organiser:judge',
      engine_version: expect.any(String),
    });
    expect(await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first()).toEqual({ status: 'final' });
    expect(await env.DB.prepare("SELECT text FROM changelog_entries WHERE kind = 'results'").first()).toEqual({ text: 'Results published.' });
    expect(await env.DB.prepare("SELECT reason FROM audit_log WHERE action = 'results.finalise'").first()).toEqual({ reason: 'results night' });
    expect(await count('SELECT COUNT(*) AS n FROM adjustments WHERE published_in = 1')).toBe(1);
    // Rows written, for the budget (SC-007): measured, well under the daily allowance.
    expect(counted.rowsWritten()).toBeGreaterThan(0);
    expect(counted.rowsWritten()).toBeLessThan(10_000);
  });

  it('nothing is visible until it is published; a rerun after an interruption cleans up and completes', async () => {
    const plan = await buildRevision(env.DB, 'wae-2027', 1);
    await writeRevision(env.DB, plan); // …and the command stopped here.
    expect(await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first()).toEqual({ status: 'judging' });
    expect(await count('SELECT COUNT(*) AS n FROM result_revisions')).toBe(0);
    const pub = await client({ now: JUDGING_NOW }).get('/contests/wae-2027/boards/overall');
    expect(pub.json.contest.status).toBe('judging');
    const again = await finalise(env.DB, input);
    expect(await count("SELECT COUNT(*) AS n FROM result_rows WHERE contest_id = 'wae-2027' AND revision = 1")).toBe(again.rows.length);
    expect(await count('SELECT COUNT(*) AS n FROM certificates')).toBe(again.certificates.length);
    expect(await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first()).toEqual({ status: 'final' });
  });
});
