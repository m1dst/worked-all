/**
 * 026 T025 (US4; FR-011; contracts/http.md): the public results carry the revision's fun awards, in
 * table order with joint winners by callsign, each linking to its certificate.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { FUN_KIND_IDS } from '@worked-all/rules-engine';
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

interface FunAward {
  kind: string;
  label: string;
  winners: { callsign: string; certificate: string | null }[];
  figure: string;
  joint: boolean;
}
const results = async (path = `/contests/${CONTEST}/results`) => (await anon().get(path)).json as { funAwards?: FunAward[] };

async function finalised(funOn = true) {
  await scrabbleIn('judging');
  await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  if (funOn) await setFunAwards(env.DB, { contestId: CONTEST, enabled: true, leftOut: [], actor: 'tester', reason: 'r', now: NOW });
  await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
}

describe('fun awards in the public results', () => {
  it('lists each kind given, in table order, winners by callsign, with their certificates', async () => {
    await finalised();
    const fun = (await results()).funAwards!;
    expect(fun.length).toBeGreaterThan(0);
    const order = fun.map((f) => FUN_KIND_IDS.indexOf(f.kind as (typeof FUN_KIND_IDS)[number]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const grinder = fun.find((f) => f.kind === 'grinder')!;
    expect(grinder).toMatchObject({ label: 'THE GRINDER', joint: false });
    expect(grinder.figure).toMatch(/QSOs?$/);
    for (const f of fun) {
      expect(f.joint).toBe(f.winners.length > 1);
      expect(f.winners.map((w) => w.callsign)).toEqual([...f.winners.map((w) => w.callsign)].sort());
      for (const w of f.winners) {
        const cert = (await anon().get(`/certificates/${w.certificate}`)).json as { kind: string; callsign: string; award: string };
        expect(cert).toMatchObject({ kind: 'fun', callsign: w.callsign, award: f.label });
      }
    }
  });

  it('a revision shows its own fun awards after a correction', async () => {
    await finalised();
    const g0 = (await playerIdOf('G0TST'))!;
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
    const grinderOf = (r: { funAwards?: FunAward[] }) => r.funAwards!.find((f) => f.kind === 'grinder')!.winners.map((w) => w.callsign);
    expect(grinderOf(await results(`/contests/${CONTEST}/results/revisions/1`))).toContain('G0TST');
    expect(grinderOf(await results())).not.toContain('G0TST');
  });

  it('is an empty list when fun awards are off', async () => {
    await finalised(false);
    expect((await results()).funAwards).toEqual([]);
  });

  it('is absent before the contest is final', async () => {
    await scrabbleIn('judging');
    expect((await results()).funAwards).toBeUndefined();
  });
});
