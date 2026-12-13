/**
 * 025 T025 (US3; FR-017, FR-018): an imported contest shows its re-run note publicly, and finalises
 * with the existing results command: results, winners and certificates as for any other contest.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdjustment } from '../../src/results/adjust.js';
import { finalise } from '../../src/results/finalise.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { client, registerContest } from '../client.js';
import { CONTEST, RERUN_NOW, refStore, scrabble2026, scrabbleIn, SETUP_AT, sourceFiles } from './helpers.js';

const LATER = RERUN_NOW + 3600;
const anon = () => client({ now: LATER });
const imported = async (note?: string) =>
  runImport(env.DB, refStore(), {
    contestId: CONTEST,
    source: await readSource(sourceFiles()),
    now: RERUN_NOW,
    organiser: 'test',
    reason: 'r',
    ...(note ? { note } : {}),
  });

describe('a re-run contest in public', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('carries a note only when the organiser gave one, and other contests carry none', async () => {
    await registerContest({ ...scrabble2026, id: 'other-2026', title: 'Other' }, 'open', SETUP_AT);
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = 'other-2026'").run();
    await imported();
    const r = await anon().get(`/contests/${CONTEST}`);
    expect(r.status).toBe(200);
    expect(r.json).not.toHaveProperty('rerun');
    await imported('Re-run from the members’ logs.');
    expect((await anon().get(`/contests/${CONTEST}`)).json.rerun).toEqual({ note: 'Re-run from the members’ logs.' });
    expect((await anon().get('/contests/other-2026')).json).not.toHaveProperty('rerun');
  });

  it('shows a changed note at once (the cached page moves on)', async () => {
    await imported('First note.');
    await anon().get(`/contests/${CONTEST}`);
    await imported('Scored again from the logs.');
    expect((await anon().get(`/contests/${CONTEST}`)).json.rerun).toEqual({ note: 'Scored again from the logs.' });
  });

  it('finalises with the existing command; winners get certificates that verify (FR-017)', async () => {
    await imported();
    await finalise(env.DB, { contestId: CONTEST, actor: 'judge', reason: 'results night', now: RERUN_NOW + 60 });
    expect((await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(CONTEST).first<{ status: string }>())?.status).toBe('final');
    const award = await env.DB.prepare(
      "SELECT ref, callsign FROM certificates WHERE contest_id = ?1 AND kind = 'award' AND award_id IS NOT NULL ORDER BY ref LIMIT 1",
    )
      .bind(CONTEST)
      .first<{ ref: string; callsign: string }>();
    expect(award).not.toBeNull();
    const cert = await anon().get(`/certificates/${award!.ref}`);
    expect(cert.status).toBe(200);
    expect(cert.json).toMatchObject({ ref: award!.ref, kind: 'award', contest: { id: CONTEST } });
    const results = await anon().get(`/contests/${CONTEST}/results`);
    expect(results.status).toBe(200);
  });

  it('gives an imported entrant the same public entrant page as any entrant (FR-019)', async () => {
    await imported();
    const r = await anon().get(`/contests/${CONTEST}/entrants/G0TST`);
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).toContain('G0TST');
  });

  it('removes an imported entrant on request with a judging adjustment (FR-021)', async () => {
    await imported();
    const onBoard = async () => ((await anon().get(`/contests/${CONTEST}/boards/year`)).json.rows as { callsign: string }[]).map((x) => x.callsign);
    expect(await onBoard()).toContain('M0KYB');
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'Asked to be left out',
      now: RERUN_NOW + 120,
      publicReason: 'Asked to be left out',
      callsign: 'M0KYB',
      kind: 'disqualify',
    });
    expect(await onBoard()).not.toContain('M0KYB');
  });
});
