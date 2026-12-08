/** 007 T019 (US2; FR-007–FR-013; research R4, R5): judges' adjustments during judging. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging, setStatus } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { runScoringUntilIdle } from '../season-005.js';
import { makeAdjustment, MAX_ADJUSTMENTS, runEntrantJobs, undoAdjustment } from '../../src/results/adjust.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { deleteAccount } from '../../src/entrants/deletion.js';

const base = { contestId: 'wae-2027', actor: 'judge', reason: 'judging', now: JUDGING_NOW, publicReason: 'Not in the other log' };
const board = async () =>
  (await client({ now: JUDGING_NOW }).get('/contests/wae-2027/boards/overall')).json.rows as {
    callsign: string;
    rank: number;
    total: number;
    adjustment: number;
  }[];
const rowOf = async (call: string) => (await board()).find((r) => r.callsign === call);
const version = async () => (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())!.v;
const rescore = async (call: string) => runEntrantJobs(env.DB, createD1RefStore(env.DB), 'wae-2027', await playerId(call), JUDGING_NOW);

describe('adjustments', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('disallow: an exclusion marked with the adjustment and a queued job; the next contact takes the credit', async () => {
    const pid = await playerId('G4OED');
    // A credit whose key another of G4OED's contacts also earns.
    const pick = (await env.DB.prepare(
      `SELECT k.key, k.fingerprint FROM credits k WHERE k.contest_id = 'wae-2027' AND k.board = 'overall' AND k.player_id = ?1 LIMIT 1`,
    )
      .bind(pid)
      .first<{ key: string; fingerprint: string }>())!;
    const before = (await rowOf('G4OED'))!.total;
    const v0 = await version();
    const a = await makeAdjustment(env.DB, { ...base, callsign: 'g4oed', kind: 'disallow', fingerprint: pick.fingerprint, privateNote: 'DL1XYZ says no QSO' });
    expect(a).toMatchObject({ kind: 'disallow', phase: 'judging', callsign: 'G4OED', publicReason: 'Not in the other log', privateNote: 'DL1XYZ says no QSO' });
    expect(await env.DB.prepare('SELECT adjustment_id FROM contact_exclusions WHERE fingerprint = ?1').bind(pick.fingerprint).first()).toEqual({
      adjustment_id: a.id,
    });
    expect(await env.DB.prepare("SELECT cause, status FROM scoring_jobs WHERE player_id = ?1 AND status = 'pending'").bind(pid).first()).toEqual({
      cause: 'organiser',
      status: 'pending',
    });
    expect(await version()).toBeGreaterThan(v0);
    // Promptly: the command runs the job to completion at once (FR-011).
    expect(await rescore('G4OED')).toBeGreaterThan(0);
    const holder = await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND board = 'overall' AND player_id = ?1 AND key = ?2")
      .bind(pid, pick.key)
      .first<{ fingerprint: string }>();
    expect(holder?.fingerprint).not.toBe(pick.fingerprint);
    expect((await rowOf('G4OED'))!.total).toBeLessThanOrEqual(before);
    expect(await env.DB.prepare("SELECT action, actor, target, reason FROM audit_log WHERE action = 'results.adjust'").first()).toEqual({
      action: 'results.adjust',
      actor: 'organiser:judge',
      target: 'wae-2027:G4OED',
      reason: 'judging',
    });
  });

  it('points change the board total by exactly N, shown separately; never below zero', async () => {
    const before = (await rowOf('M1DST'))!;
    await makeAdjustment(env.DB, { ...base, callsign: 'M1DST', kind: 'points', board: 'overall', amount: -10 });
    const after = (await rowOf('M1DST'))!;
    expect(after.total).toBe(Math.max(0, before.total - 10));
    expect(after.adjustment).toBe(-10);
    await makeAdjustment(env.DB, { ...base, callsign: 'M1DST', kind: 'points', board: 'overall', amount: -100000 });
    expect((await rowOf('M1DST'))!.total).toBe(0);
  });

  it('disqualify from a board or the contest; ranks close up; undo restores, and both stay recorded', async () => {
    const ranks = (await board()).map((r) => r.callsign);
    const first = ranks[0]!;
    const a = await makeAdjustment(env.DB, { ...base, callsign: first, kind: 'disqualify', board: 'overall' });
    const after = await board();
    expect(after.map((r) => r.callsign)).not.toContain(first);
    expect(after[0]!.rank).toBe(1);
    const all = await makeAdjustment(env.DB, { ...base, callsign: ranks[1]!, kind: 'disqualify' });
    expect((await board()).map((r) => r.callsign)).not.toContain(ranks[1]);
    await undoAdjustment(env.DB, { contestId: 'wae-2027', id: a.id, actor: 'judge', reason: 'appeal upheld', now: JUDGING_NOW });
    await undoAdjustment(env.DB, { contestId: 'wae-2027', id: all.id, actor: 'judge', reason: 'appeal upheld', now: JUDGING_NOW });
    expect((await board()).map((r) => r.callsign)).toEqual(ranks);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM adjustments WHERE undone_at IS NOT NULL').first<{ n: number }>())!.n).toBe(2);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'results.undo'").first<{ n: number }>())!.n).toBe(2);
    await expect(undoAdjustment(env.DB, { contestId: 'wae-2027', id: a.id, actor: 'judge', reason: 'x', now: JUDGING_NOW })).rejects.toMatchObject({
      code: 'ALREADY_UNDONE',
    });
  });

  it('undoing a disallowance restores the contact', async () => {
    const pid = await playerId('G4XYZ');
    const fp = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND board = 'overall' AND player_id = ?1 LIMIT 1")
      .bind(pid)
      .first<{ fingerprint: string }>())!.fingerprint;
    const before = (await rowOf('G4XYZ'))!.total;
    const a = await makeAdjustment(env.DB, { ...base, callsign: 'G4XYZ', kind: 'disallow', fingerprint: fp });
    await rescore('G4XYZ');
    await undoAdjustment(env.DB, { contestId: 'wae-2027', id: a.id, actor: 'judge', reason: 'mistake', now: JUDGING_NOW });
    await rescore('G4XYZ');
    expect((await rowOf('G4XYZ'))!.total).toBe(before);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contact_exclusions WHERE adjustment_id IS NOT NULL').first()).toEqual({ n: 0 });
  });

  it('refusals', async () => {
    const pts = { ...base, callsign: 'G4OED', kind: 'points' as const, board: 'overall', amount: 5 };
    await setStatus('wae-2027', 'closed');
    await expect(makeAdjustment(env.DB, pts)).rejects.toMatchObject({ code: 'NOT_JUDGING' });
    await setStatus('wae-2027', 'judging');
    await expect(makeAdjustment(env.DB, { ...pts, callsign: 'G0NONE' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(makeAdjustment(env.DB, { ...pts, board: 'nope' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(makeAdjustment(env.DB, { ...pts, amount: 0 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(makeAdjustment(env.DB, { ...pts, amount: 1.5 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(makeAdjustment(env.DB, { ...pts, publicReason: ' ' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(makeAdjustment(env.DB, { ...pts, publicReason: 'x'.repeat(201) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(makeAdjustment(env.DB, { ...base, callsign: 'G4OED', kind: 'disallow', fingerprint: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const pid = await playerId('G4OED');
    await env.DB.prepare(
      'UPDATE contacts SET qso_at = 1 WHERE player_id = ?1 AND fingerprint = (SELECT fingerprint FROM contacts WHERE player_id = ?1 LIMIT 1)',
    )
      .bind(pid)
      .run();
    const outside = (await env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 AND qso_at = 1').bind(pid).first<{ fingerprint: string }>())!
      .fingerprint;
    await expect(makeAdjustment(env.DB, { ...base, callsign: 'G4OED', kind: 'disallow', fingerprint: outside })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    for (let i = 0; i < MAX_ADJUSTMENTS; i++)
      await env.DB.prepare(
        "INSERT INTO adjustments (contest_id, player_id, kind, board, amount, public_reason, phase, made_by, made_at) VALUES ('wae-2027', ?1, 'points', 'overall', 1, 'r', 'judging', 'o', 0)",
      )
        .bind(pid)
        .run();
    await expect(makeAdjustment(env.DB, pts)).rejects.toMatchObject({ code: 'TOO_MANY' });
  });

  it("an entrant deleting their account takes their adjustments of a contest that isn't final with them", async () => {
    await makeAdjustment(env.DB, { ...base, callsign: 'G4XYZ', kind: 'points', board: 'overall', amount: 3 });
    await deleteAccount(env.DB, { playerId: await playerId('G4XYZ'), callsign: 'G4XYZ', actor: 'organiser:test', reason: 'asked', now: JUDGING_NOW });
    await runScoringUntilIdle(JUDGING_NOW);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM adjustments').first()).toEqual({ n: 0 });
  });
});
