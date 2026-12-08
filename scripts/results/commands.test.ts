/** 007 T018, T025, T034, T043 (US1–US3, US6): the results commands over the test D1. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerContest } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { playerId, setupWae, wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../../apps/worker/test/results-helpers.js';
import { runCommand, type CommandContext } from './commands.js';

const t = (iso: string) => Date.parse(iso) / 1000;
let now = t('2027-06-01T00:00:00Z');
const ctx = (over: Partial<CommandContext> = {}): CommandContext => ({ db: env.DB, now, actor: 'tester', ...over });
const run = (...argv: string[]) => runCommand(ctx(), argv);
const status = async () => (await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first<{ status: string }>())!.status;

describe('results status and advance (US1)', () => {
  beforeEach(async () => {
    await resetDb();
    await setupWae(['G4OED']);
    await registerContest(wae2027, 'published');
    now = t('2027-06-01T00:00:00Z');
  });

  it('status shows the next step, overdue, and why it can’t be finalised', async () => {
    const r = await run('status', 'wae-2027', '--json');
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({
      status: 'published',
      next: { to: 'open', dueAt: '2027-01-01T00:00:00.000Z', overdue: true },
      adjustments: { active: 0, undone: 0, pendingCorrection: 0 },
      pendingJobs: 0,
      canFinalise: false,
      revision: null,
    });
    expect(r.text).toMatch(/overdue: npm run results -- advance/);
    expect((await run('status', 'nope')).code).toBe(1);
    expect((await run('status')).code).toBe(2);
  });

  it('advance needs a reason, makes the overdue steps, audits them as the organiser, and refuses when nothing is due', async () => {
    expect((await run('advance', 'wae-2027')).code).toBe(2);
    const r = await run('advance', 'wae-2027', '--reason', 'site was down at New Year');
    expect(r.code).toBe(0);
    expect(r.text).toBe('wae-2027: published → open.');
    expect(await status()).toBe('open');
    expect(await env.DB.prepare("SELECT actor, reason FROM audit_log WHERE action = 'contest.transition'").first()).toEqual({
      actor: 'organiser:tester',
      reason: 'site was down at New Year',
    });
    const again = await run('advance', 'wae-2027', '--reason', 'x');
    expect(again.code).toBe(1);
    expect(again.text).toBe('Nothing is due: wae-2027 becomes closed on 1 December 2027 at 00:00 UTC.');
    now = t('2027-12-06T00:00:00Z');
    expect((await run('advance', 'wae-2027', '--reason', 'catch up')).text).toBe('wae-2027: open → closed, closed → judging.');
    expect(await status()).toBe('judging');
    expect((await run('advance', 'wae-2027', '--reason', 'x')).text).toBe('Nothing is due: wae-2027 is judging.');
    expect(await status()).toBe('judging');
  });
});

describe('results adjust, adjustments and undo (US2)', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
    now = JUDGING_NOW;
  });

  it('a disallowance re-scores the entrant before returning; points and disqualifications; the list shows notes', async () => {
    const pid = await playerId('G4OED');
    const fp = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND player_id = ?1 LIMIT 1")
      .bind(pid)
      .first<{ fingerprint: string }>())!.fingerprint;
    const d = await run(
      'adjust',
      'wae-2027',
      'disallow',
      'G4OED',
      fp,
      '--public',
      'Not in the other log',
      '--note',
      'checked with the other station',
      '--reason',
      'judging',
    );
    expect(d.code).toBe(0);
    expect(d.text).toMatch(/^Adjustment \d+ made: G4OED, Contact disallowed\. G4OED has been re-scored\.$/);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE status IN ('pending', 'running')").first()).toEqual({ n: 0 });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM credits WHERE fingerprint = ?1').bind(fp).first()).toEqual({ n: 0 });
    expect((await run('adjust', 'wae-2027', 'points', 'M1DST', 'overall', '−5', '--public', 'Late log', '--reason', 'r')).text).toMatch(/M1DST, −5 points\.$/);
    expect((await run('adjust', 'wae-2027', 'disqualify', 'G4XYZ', '--public', 'Rules', '--reason', 'r')).text).toMatch(/G4XYZ, Disqualified\.$/);
    const list = await run('adjustments', 'wae-2027');
    expect(list.text).toMatch(/checked with the other station/);
    expect(list.text).toMatch(/Disqualified from Overall|−5 points/);
    const id = (list.json as { id: number }[])[1]!.id;
    expect((await run('undo', 'wae-2027', String(id), '--reason', 'appeal')).text).toBe(`Adjustment ${id} undone (M1DST, −5 points).`);
    expect((await run('adjustments', 'wae-2027')).json).toHaveLength(2);
    expect((await run('adjustments', 'wae-2027', '--all')).json).toHaveLength(3);
  });

  it('usage errors and refusals', async () => {
    expect((await run('adjust', 'wae-2027', 'points', 'M1DST', 'overall', '5', '--public', 'x')).code).toBe(2);
    expect((await run('adjust', 'wae-2027', 'points', 'M1DST', 'overall', '5', '--reason', 'x')).code).toBe(2);
    expect((await run('adjust', 'wae-2027', 'bonus', 'M1DST', '--public', 'x', '--reason', 'x')).code).toBe(2);
    expect((await run('adjust', 'wae-2027', 'points', 'M1DST', 'nope', '5', '--public', 'x', '--reason', 'x')).code).toBe(1);
    expect((await run('undo', 'wae-2027', 'abc', '--reason', 'x')).code).toBe(2);
  });

  it('warns when the public reason names another station (R14)', async () => {
    const args = ['adjust', 'wae-2027', 'points', 'M1DST', 'overall', '-3', '--public', 'Contact with DL1ABC not in his log', '--reason', 'r'];
    const refusedNoAnswer = await run(...args);
    expect(refusedNoAnswer.code).toBe(1);
    expect(refusedNoAnswer.text).toMatch(/names DL1ABC/);
    expect((await runCommand(ctx({ confirm: async () => false }), args)).code).toBe(1);
    expect((await runCommand(ctx({ confirm: async () => true }), args)).code).toBe(0);
    expect((await run(...args, '--yes')).code).toBe(1);
    expect((await run(...args, '--yes', '--force-public')).code).toBe(0);
    // The entrant's own callsign, and ordinary words with digits, aren't other stations.
    expect((await run('adjust', 'wae-2027', 'points', 'M1DST', 'overall', '2', '--public', 'M1DST sent 20m contacts late', '--reason', 'r')).code).toBe(0);
  });
});

describe('results awards, finalise and correct (US3)', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
    now = JUDGING_NOW;
  });

  it('awards prints the preview; finalise asks for the contest id, then publishes', async () => {
    const aw = await run('awards', 'wae-2027');
    expect(aw.code).toBe(0);
    expect(aw.text).toMatch(/^Awards for Worked All Europe 2027 \(judging\):/);
    expect(aw.text).toMatch(/Overall Winner \(Overall\)\n {2}1st: /);
    expect((await run('finalise', 'wae-2027')).code).toBe(2);
    // No answer, or a wrong one: nothing changes.
    expect((await run('finalise', 'wae-2027', '--reason', 'results night')).text).toBe('Nothing was changed.');
    expect((await runCommand(ctx({ ask: async () => 'wae-2026' }), ['finalise', 'wae-2027', '--reason', 'x'])).text).toBe('Nothing was changed.');
    expect(await status()).toBe('judging');
    const r = await runCommand(ctx({ ask: async () => 'wae-2027' }), ['finalise', 'wae-2027', '--reason', 'results night']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Published wae-2027 results, revision 1: \d+ table row\(s\), \d+ award place\(s\), \d+ certificate\(s\)\. wae-2027 is final\.$/);
    expect(await status()).toBe('final');
    expect((await run('finalise', 'wae-2027', '--reason', 'again', '--yes')).text).toMatch(/^Can't finalise wae-2027: Worked All Europe 2027 is final/);
    expect((await run('status', 'wae-2027', '--json')).json).toMatchObject({ status: 'final', revision: 1, canFinalise: false });
  });

  it('correct shows what changes, then publishes revision 2 with the note', async () => {
    await run('finalise', 'wae-2027', '--reason', 'results night', '--yes');
    expect((await run('correct', 'wae-2027', '--note', 'n', '--reason', 'r', '--yes')).code).toBe(1);
    now = JUDGING_NOW + 3600;
    const adj = await run('adjust', 'wae-2027', 'points', 'G4XYZ', 'overall', '7', '--public', 'Appeal upheld', '--reason', 'appeal');
    expect(adj.text).toMatch(/pending correction/);
    expect((await run('correct', 'wae-2027', '--reason', 'r', '--yes')).code).toBe(2);
    const r = await run('correct', 'wae-2027', '--note', 'Appeal upheld for G4XYZ.', '--reason', 'appeal', '--yes');
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/^Revision 2 of wae-2027 \(1 pending correction\(s\)\):\n {2}overall: G4XYZ \d+ \(\d\) → \d+ \(\d\)/);
    expect(r.text).toMatch(/Published wae-2027 results, revision 2/);
    expect((await run('adjustments', 'wae-2027')).text).toMatch(/published in revision 2/);
  });
});

describe('a whole contest life with the command alone (US6)', () => {
  it('advance, adjust, preview, finalise, correct; JSON shapes; usage', async () => {
    await resetDb();
    await seasonInJudging();
    // seasonInJudging moved WAE 2027 straight to judging; take it back to open to walk the steps.
    await env.DB.prepare("UPDATE contests SET status = 'open' WHERE id = 'wae-2027'").run();
    now = JUDGING_NOW;
    expect((await run('advance', 'wae-2027', '--reason', 'uploads closed')).text).toBe('wae-2027: open → closed, closed → judging.');
    const st = (await run('status', 'wae-2027', '--json')).json as Record<string, unknown>;
    expect(Object.keys(st).sort()).toEqual(['adjustments', 'canFinalise', 'id', 'next', 'pendingJobs', 'reasons', 'revision', 'status']);
    expect(st).toMatchObject({ status: 'judging', canFinalise: true, next: null });
    expect((await run('adjust', 'wae-2027', 'points', 'G4OED', 'overall', '+3', '--public', 'Bonus for the log check', '--reason', 'r')).code).toBe(0);
    const aw = (await run('awards', 'wae-2027', '--json')).json as Record<string, unknown>;
    expect(Object.keys(aw).sort()).toEqual(['awards', 'contest', 'disqualified', 'results']);
    expect((await run('finalise', 'wae-2027', '--reason', 'results night', '--yes')).code).toBe(0);
    now = JUDGING_NOW + 86_400;
    expect((await run('adjust', 'wae-2027', 'disqualify', 'G4XYZ', 'swindon', '--public', 'Not a Swindon member', '--reason', 'r')).code).toBe(0);
    expect((await run('correct', 'wae-2027', '--note', 'G4XYZ removed from the Swindon table.', '--reason', 'r', '--yes')).code).toBe(0);
    expect((await run('status', 'wae-2027', '--json')).json).toMatchObject({ status: 'final', revision: 2, adjustments: { active: 2, pendingCorrection: 0 } });

    const usage = await run();
    expect(usage.code).toBe(2);
    for (const cmd of ['status', 'advance', 'adjust', 'adjustments', 'undo', 'awards', 'finalise', 'correct']) expect(usage.text).toContain(`  ${cmd} `);
    for (const write of [
      ['advance', 'wae-2027'],
      ['undo', 'wae-2027', '1'],
      ['finalise', 'wae-2027'],
      ['correct', 'wae-2027', '--note', 'n'],
    ])
      expect((await run(...write)).code, write.join(' ')).toBe(2);
  });
});
