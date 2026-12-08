/** 007 T039 (US5; FR-026–FR-029, FR-020; research R10, R12): certificates and verification. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, setSetting } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { runScoringUntilIdle } from '../season-005.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { finalise } from '../../src/results/finalise.js';
import { correct } from '../../src/results/correct.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { deleteAccount } from '../../src/entrants/deletion.js';

const LATER = JUDGING_NOW + 3600;
const anon = () => client({ now: LATER });
type Cert = { ref: string; kind: string; callsign: string; player_id: number; award_id: string | null; place: number | null };
const certs = async () =>
  (await env.DB.prepare('SELECT ref, kind, callsign, player_id, award_id, place FROM certificates ORDER BY kind, callsign').all<Cert>()).results;

describe('certificates', () => {
  let clients: Awaited<ReturnType<typeof seasonInJudging>>;
  beforeEach(async () => {
    await resetDb();
    clients = await seasonInJudging();
    await setSetting('club.name', 'Test Radio Club');
    await finalise(env.DB, { contestId: 'wae-2027', actor: 'j', reason: 'r', now: JUDGING_NOW });
    for (const c of Object.values(clients)) c.now = LATER;
  });

  it('an award certificate is public; a participation certificate only for its entrant', async () => {
    const all = await certs();
    const award = all.find((c) => c.kind === 'award' && c.award_id === 'winner')!;
    const a = await anon().get(`/certificates/${award.ref}`);
    expect(a.status).toBe(200);
    expect(a.json).toMatchObject({
      ref: award.ref,
      kind: 'award',
      club: 'Test Radio Club',
      contest: { id: 'wae-2027', title: 'Worked All Europe 2027' },
      callsign: award.callsign,
      award: 'Overall Winner',
      place: 1,
      score: expect.any(Number),
      boards: null,
      revision: 1,
      supersededIn: null,
    });
    // Lower case and look-alike letters are accepted.
    expect((await anon().get(`/certificates/${award.ref.toLowerCase()}`)).status).toBe(200);

    const part = all.find((c) => c.kind === 'participation' && c.callsign === 'M1DST')!;
    expect((await anon().get(`/certificates/${part.ref}`)).status).toBe(404);
    expect((await clients.g.get(`/certificates/${part.ref}`)).status).toBe(404);
    const own = await clients.m.get(`/certificates/${part.ref}`);
    expect(own.status).toBe(200);
    expect(own.json).toMatchObject({ kind: 'participation', callsign: 'M1DST', award: null, place: null });
    expect(own.json.boards[0]).toMatchObject({ title: 'Overall', rank: expect.any(Number), total: expect.any(Number) });
    expect(own.headers.get('Cache-Control')).toBe('private, no-store');
    expect((await anon().get('/certificates/NOSUCHREF123')).status).toBe(404);
    expect((await anon().get('/certificates/short')).status).toBe(404);
  });

  it('an entrant lists their own certificates', async () => {
    expect((await anon().get('/contests/wae-2027/certificates/mine')).status).toBe(401);
    const mine = (await clients.m.get('/contests/wae-2027/certificates/mine')).json.certificates as { kind: string }[];
    expect(mine.some((c) => c.kind === 'participation')).toBe(true);
  });

  it('verification: valid, unknown, and superseded with the current result', async () => {
    const all = await certs();
    const winner = all.find((c) => c.kind === 'award' && c.award_id === 'winner')!;
    const v = await anon().get(`/verify/${winner.ref}`);
    expect(v.json).toMatchObject({
      valid: true,
      kind: 'award',
      contest: 'Worked All Europe 2027',
      callsign: winner.callsign,
      award: 'Overall Winner',
      place: 1,
      revision: 1,
      current: { revision: 1, same: true },
    });
    const unknown = await anon().get('/verify/0000000000ZZ');
    expect(unknown.status).toBe(200);
    expect(unknown.json).toEqual({ ref: '0000000000ZZ', valid: false });

    // A correction takes the overall award to someone else.
    const other = ['G4OED', 'M1DST', 'G4XYZ'].find((c) => c !== winner.callsign)!;
    await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: other,
      kind: 'points',
      board: 'overall',
      amount: 100_000,
      publicReason: 'Appeal',
      actor: 'j',
      reason: 'r',
      now: LATER,
    });
    await correct(env.DB, createD1RefStore(env.DB), { contestId: 'wae-2027', actor: 'j', reason: 'r', note: 'Overall winner corrected.', now: LATER });
    const after = await anon().get(`/verify/${winner.ref}`);
    expect(after.json).toMatchObject({ valid: true, revision: 1, current: { revision: 2, same: false } });
    expect(after.json.current.result).toMatch(new RegExp(`^${winner.callsign} (no longer holds this award|now holds place \\d+ of Overall Winner)\\.$`));
    expect((await anon().get(`/certificates/${winner.ref}`)).json.supersededIn).toBe(2);
  });

  it('after the winner deletes their account, their award certificate and its verification are unchanged (FR-020)', async () => {
    const winner = (await certs()).find((c) => c.kind === 'award' && c.award_id === 'winner')!;
    const before = [(await anon().get(`/certificates/${winner.ref}`)).json, (await anon().get(`/verify/${winner.ref}`)).json];
    await deleteAccount(env.DB, { playerId: await playerId(winner.callsign), callsign: winner.callsign, actor: 'entrant', reason: 'asked', now: LATER });
    await runScoringUntilIdle(LATER);
    expect([(await anon().get(`/certificates/${winner.ref}`)).json, (await anon().get(`/verify/${winner.ref}`)).json]).toEqual(before);
  });
});
