/** 026 T015 (US2, US5; FR-001; research R7): switching fun awards on or off, audited, never once final. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { funSettings, setFunAwards } from '../../src/results/fun.js';
import { CONTEST, RERUN_NOW, scrabbleIn } from '../rerun/helpers.js';

const NOW = RERUN_NOW + 3600;
const set = (over: Partial<Parameters<typeof setFunAwards>[1]> = {}) =>
  setFunAwards(env.DB, { contestId: CONTEST, enabled: true, leftOut: [], actor: 'tester', reason: 'For the dinner', now: NOW, ...over });
const audit = async () =>
  (
    await env.DB.prepare("SELECT actor, target, reason, detail_json FROM audit_log WHERE action = 'results.fun' ORDER BY id").all<{
      actor: string;
      target: string;
      reason: string;
      detail_json: string;
    }>()
  ).results;

describe('setFunAwards', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('stores the settings and audits who, when and why', async () => {
    await set({ leftOut: ['night-owl', 'marathon'] });
    expect(await funSettings(env.DB, CONTEST)).toEqual({ enabled: true, leftOut: ['night-owl', 'marathon'] });
    const rows = await audit();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor: 'organiser:tester', target: CONTEST, reason: 'For the dinner' });
    expect(JSON.parse(rows[0]!.detail_json)).toEqual({ enabled: true, leftOut: ['night-owl', 'marathon'], before: null });
  });

  it('a second call replaces the first, and the audit row says what it was', async () => {
    await set();
    await set({ enabled: false, reason: 'Not this year' });
    expect(await funSettings(env.DB, CONTEST)).toEqual({ enabled: false, leftOut: [] });
    expect(JSON.parse((await audit())[1]!.detail_json)).toEqual({ enabled: false, leftOut: [], before: { enabled: true, leftOut: [] } });
  });

  it('refuses unknown kinds, naming the valid ones', async () => {
    await expect(set({ leftOut: ['lifetime-grinder'] })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: expect.stringMatching(/lifetime-grinder.*grinder, sniper/),
    });
    expect(await audit()).toHaveLength(0);
  });

  it('needs a reason of at most 500 characters', async () => {
    await expect(set({ reason: ' ' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(set({ reason: 'x'.repeat(501) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('refuses a final contest and a draft, and allows published, open, closed and judging', async () => {
    for (const s of ['published', 'open', 'closed', 'judging']) {
      await env.DB.prepare('UPDATE contests SET status = ?2 WHERE id = ?1').bind(CONTEST, s).run();
      await set();
    }
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(CONTEST).run();
    await expect(set()).rejects.toMatchObject({
      code: 'RESULTS_FINAL',
      message: 'Fun awards are fixed with the results; publish a correction to recompute them.',
    });
    await env.DB.prepare("UPDATE contests SET status = 'draft' WHERE id = ?1").bind(CONTEST).run();
    await expect(set()).rejects.toMatchObject({ code: 'NOT_PUBLISHED' });
  });

  it('refuses an unknown contest', async () => {
    await expect(set({ contestId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
