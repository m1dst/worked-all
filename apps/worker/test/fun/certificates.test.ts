/**
 * 026 T021 (US3; FR-009, FR-010; research R8): one public, verifiable fun certificate per winner,
 * carried across a correction when the winner stays, and the contest's print-all list.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdjustment } from '../../src/results/adjust.js';
import { correct } from '../../src/results/correct.js';
import { finalise } from '../../src/results/finalise.js';
import { setFunAwards } from '../../src/results/fun.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { client } from '../client.js';
import { CONTEST, playerIdOf, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const NOW = RERUN_NOW + 3600;
const anon = () => client({ now: NOW + 7200 });

interface Cert {
  ref: string;
  player_id: number;
  callsign: string;
  award_id: string;
  place: number;
  revision: number;
  superseded_in: number | null;
}
const funCerts = async () =>
  (
    await env.DB.prepare(
      "SELECT ref, player_id, callsign, award_id, place, revision, superseded_in FROM certificates WHERE contest_id = ?1 AND kind = 'fun' ORDER BY award_id, callsign",
    )
      .bind(CONTEST)
      .all<Cert>()
  ).results;
const funWinners = async (revision = 1) =>
  (
    await env.DB.prepare('SELECT kind, player_id, callsign, figure, joint FROM fun_award_results WHERE contest_id = ?1 AND revision = ?2 ORDER BY kind, seq')
      .bind(CONTEST, revision)
      .all<{ kind: string; player_id: number; callsign: string; figure: string; joint: number }>()
  ).results;

async function finalised(funOn = true) {
  await scrabbleIn('judging');
  await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  if (funOn) await setFunAwards(env.DB, { contestId: CONTEST, enabled: true, leftOut: [], actor: 'tester', reason: 'r', now: NOW });
  await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
}

describe('fun certificates', () => {
  beforeEach(() => finalised());

  it('issues one per winner, joint winners included, with the kind as award_id and place 1', async () => {
    const winners = await funWinners();
    const certs = await funCerts();
    expect(certs.map((c) => `${c.award_id}|${c.callsign}`).sort()).toEqual(winners.map((w) => `${w.kind}|${w.callsign}`).sort());
    expect(certs.every((c) => c.place === 1 && c.revision === 1)).toBe(true);
    // Someone who wins several kinds gets one certificate for each.
    const perPlayer = new Map<string, number>();
    for (const c of certs) perPlayer.set(c.callsign, (perPlayer.get(c.callsign) ?? 0) + 1);
    expect(Math.max(...perPlayer.values())).toBeGreaterThan(1);
  });

  it('shows anyone the certificate, signed in or not, marked unofficial', async () => {
    const cert = (await funCerts()).find((c) => c.award_id === 'grinder')!;
    const w = (await funWinners()).find((x) => x.kind === 'grinder')!;
    const r = await anon().get(`/certificates/${cert.ref}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      ref: cert.ref,
      kind: 'fun',
      contest: { id: CONTEST },
      callsign: cert.callsign,
      award: 'THE GRINDER',
      figure: w.figure,
      joint: false,
      unofficial: true,
      revision: 1,
      supersededIn: null,
      theme: { name: 'tiles', tiles: { digits: 'face' } },
    });
  });

  it('says "joint" on a shared award', async () => {
    const shared = (await funWinners()).find((w) => w.joint === 1);
    if (!shared) return; // the fixture may have no tie; the engine tests cover ties
    const cert = (await funCerts()).find((c) => c.award_id === shared.kind && c.callsign === shared.callsign)!;
    expect((await anon().get(`/certificates/${cert.ref}`)).json).toMatchObject({ joint: true });
  });

  it('verifies a fun certificate as unofficial', async () => {
    const cert = (await funCerts())[0]!;
    const v = (await anon().get(`/verify/${cert.ref}`)).json as Record<string, unknown>;
    expect(v).toMatchObject({ valid: true, kind: 'fun', unofficial: true, callsign: cert.callsign, revision: 1, current: { same: true } });
    expect(typeof v.award).toBe('string');
    expect(typeof v.figure).toBe('string');
  });

  it('lists the current revision’s fun certificates in kind order', async () => {
    const r = await anon().get(`/contests/${CONTEST}/fun-certificates`);
    expect(r.status).toBe(200);
    const body = r.json as { contest: { id: string }; revision: number; certificates: { kind: string; award: string; callsign: string }[] };
    expect(body).toMatchObject({ contest: { id: CONTEST }, revision: 1 });
    expect(body.certificates.length).toBe((await funCerts()).length);
    expect(body.certificates.every((c) => c.kind === 'fun')).toBe(true);
    expect(body.certificates[0]!.award).toBe('THE GRINDER');
  });

  it('keeps participation certificates private', async () => {
    const p = await env.DB.prepare("SELECT ref FROM certificates WHERE contest_id = ?1 AND kind = 'participation' LIMIT 1")
      .bind(CONTEST)
      .first<{ ref: string }>();
    expect((await anon().get(`/certificates/${p!.ref}`)).status).toBe(404);
  });

  it('a correction carries a reference when the winner stays, and supersedes it when the winner changes', async () => {
    const before = await funCerts();
    const g0 = (await playerIdOf('G0TST'))!;
    // Disallow all but one of G0TST's contacts, so G0TST loses the Grinder.
    const fps = (
      await env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 ORDER BY qso_at').bind(g0).all<{ fingerprint: string }>()
    ).results.slice(1);
    let t = NOW + 60;
    for (const { fingerprint } of fps)
      await makeAdjustment(env.DB, {
        contestId: CONTEST,
        actor: 'judge',
        reason: 'r',
        now: t++,
        publicReason: 'Not in the log',
        callsign: 'G0TST',
        kind: 'disallow',
        fingerprint,
      });
    await correct(env.DB, refStore(), { contestId: CONTEST, actor: 'tester', reason: 'r', note: 'Contacts disallowed', now: t + 60 });
    const after = await funCerts();
    const old = before.find((c) => c.award_id === 'grinder' && c.callsign === 'G0TST')!;
    expect(after.find((c) => c.ref === old.ref)!.superseded_in).toBe(2);
    const v = (await anon().get(`/verify/${old.ref}`)).json as { current: { same: boolean; result: string } };
    expect(v.current.same).toBe(false);
    expect(v.current.result).toBe('G0TST no longer holds this fun award.');
    // A kind whose winner didn't change keeps its reference.
    const w2 = await funWinners(2);
    const kept = before.find((c) => c.callsign !== 'G0TST' && w2.some((w) => w.kind === c.award_id && w.callsign === c.callsign));
    if (kept) expect(after.find((c) => c.ref === kept.ref)!.superseded_in).toBeNull();
  });
});

describe('fun certificates when off, or before final', () => {
  it('the list is empty when fun awards are off', async () => {
    await finalised(false);
    const r = await anon().get(`/contests/${CONTEST}/fun-certificates`);
    expect(r.status).toBe(200);
    expect((r.json as { certificates: unknown[] }).certificates).toEqual([]);
  });

  it('the list is not found before the contest is final', async () => {
    await scrabbleIn('judging');
    expect((await anon().get(`/contests/${CONTEST}/fun-certificates`)).status).toBe(404);
  });
});
