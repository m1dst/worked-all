/**
 * 026 T016 (US2; FR-003, FR-008, FR-016): finalising stores the fun awards with the revision; they
 * never change by themselves; a correction works them out again and keeps the earlier revision's.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdjustment, runEntrantJobs } from '../../src/results/adjust.js';
import { correct } from '../../src/results/correct.js';
import { buildRevision, finalise, writeRevision } from '../../src/results/finalise.js';
import { funPreview, setFunAwards } from '../../src/results/fun.js';
import { rebuildContest, applyRebuild } from '../../src/scoring/rebuild.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { client } from '../client.js';
import { CONTEST, playerIdOf, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const NOW = RERUN_NOW + 3600;

interface FunRow {
  revision: number;
  kind: string;
  seq: number;
  callsign: string;
  measure: number;
  figure: string;
  joint: number;
}
const funRows = async (revision?: number) =>
  (
    await env.DB.prepare(
      `SELECT revision, kind, seq, callsign, measure, figure, joint FROM fun_award_results WHERE contest_id = ?1 ${revision ? 'AND revision = ?2' : ''} ORDER BY revision, kind, seq`,
    )
      .bind(...(revision ? [CONTEST, revision] : [CONTEST]))
      .all<FunRow>()
  ).results;

const on = (leftOut: string[] = []) => setFunAwards(env.DB, { contestId: CONTEST, enabled: true, leftOut, actor: 'tester', reason: 'r', now: NOW });

/** The given kinds of a preview as stored rows would be. */
async function expected(revision: number) {
  const p = (await funPreview(env.DB, refStore(), CONTEST, NOW))!;
  return p.kinds
    .filter((k) => k.given && !p.leftOut.includes(k.kind))
    .flatMap((k) =>
      k.given
        ? k.winners.map((w, seq) => ({
            revision,
            kind: k.kind,
            seq,
            callsign: w.callsign,
            measure: w.measure,
            figure: w.figure,
            joint: k.winners.length > 1 ? 1 : 0,
          }))
        : [],
    )
    .sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.seq - b.seq));
}

describe('fun awards at finalisation', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  });

  it('stores revision 1’s fun awards, equal to the preview made just before', async () => {
    await on();
    const want = await expected(1);
    expect(want.length).toBeGreaterThan(5);
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    expect(await funRows()).toEqual(want);
  });

  it('stores nothing when fun awards are off, or never chosen', async () => {
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    expect(await funRows()).toEqual([]);
  });

  it('stores nothing with the settings switched off again', async () => {
    await on();
    await setFunAwards(env.DB, { contestId: CONTEST, enabled: false, leftOut: [], actor: 'tester', reason: 'r', now: NOW });
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    expect(await funRows()).toEqual([]);
  });

  it('leaves out the kinds the organiser left out: listed in the preview, absent from the stored rows, the results and the certificates', async () => {
    await on(['grinder', 'never-off-air']);
    const preview = (await funPreview(env.DB, refStore(), CONTEST, NOW))!;
    expect(preview.leftOut).toEqual(['grinder', 'never-off-air']);
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    const kinds = new Set((await funRows()).map((r) => r.kind));
    expect(kinds.has('grinder')).toBe(false);
    expect(kinds.has('never-off-air')).toBe(false);
    expect(kinds.has('night-owl') || kinds.has('band-hopper')).toBe(true);
    const anon = client({ now: NOW + 60 });
    const shown = ((await anon.get(`/contests/${CONTEST}/results`)).json as { funAwards: { kind: string }[] }).funAwards.map((f) => f.kind);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown).not.toContain('grinder');
    expect(shown).not.toContain('never-off-air');
    const certs = (
      await env.DB.prepare("SELECT DISTINCT award_id FROM certificates WHERE contest_id = ?1 AND kind = 'fun'").bind(CONTEST).all<{ award_id: string }>()
    ).results.map((r) => r.award_id);
    expect(certs.sort()).toEqual([...kinds].sort());
  });

  it('a contact disallowed before finalising counts towards nothing', async () => {
    await on();
    const g0 = (await playerIdOf('G0TST'))!;
    const before = await expected(1);
    const fp = (await env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 ORDER BY qso_at LIMIT 1')
      .bind(g0)
      .first<{ fingerprint: string }>())!.fingerprint;
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: NOW,
      publicReason: 'Not in the log',
      callsign: 'G0TST',
      kind: 'disallow',
      fingerprint: fp,
    });
    await runEntrantJobs(env.DB, refStore(), CONTEST, g0, NOW);
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW + 60 });
    const grinder = (await funRows()).find((r) => r.kind === 'grinder')!;
    expect(grinder.callsign).toBe('G0TST');
    expect(grinder.measure).toBe(before.find((r) => r.kind === 'grinder')!.measure - 1);
  });

  it('keeps the stored rows invisible until published, and an interrupted attempt is cleaned up', async () => {
    await on();
    const plan = await buildRevision(env.DB, CONTEST, 1, { now: NOW });
    await writeRevision(env.DB, plan);
    await writeRevision(env.DB, plan);
    expect((await funRows()).length).toBe(plan.fun.length);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM result_revisions WHERE contest_id = ?1').bind(CONTEST).first<{ n: number }>())!.n).toBe(0);
  });

  it('does not change after final, when the contest is rebuilt', async () => {
    await on();
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    const stored = await funRows();
    await applyRebuild(env.DB, await rebuildContest(env.DB, refStore(), CONTEST, NOW + 600), NOW + 600);
    expect(await funRows()).toEqual(stored);
  });

  it('a correction works them out again in revision 2 and keeps revision 1’s', async () => {
    await on();
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    const first = await funRows(1);
    const g0 = (await playerIdOf('G0TST'))!;
    const fp = (await env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 ORDER BY qso_at LIMIT 1')
      .bind(g0)
      .first<{ fingerprint: string }>())!.fingerprint;
    await makeAdjustment(env.DB, {
      contestId: CONTEST,
      actor: 'judge',
      reason: 'r',
      now: NOW + 60,
      publicReason: 'Not in the log',
      callsign: 'G0TST',
      kind: 'disallow',
      fingerprint: fp,
    });
    await correct(env.DB, refStore(), { contestId: CONTEST, actor: 'tester', reason: 'r', note: 'One contact disallowed', now: NOW + 120 });
    expect(await funRows(1)).toEqual(first);
    const second = await funRows(2);
    const g1 = first.find((r) => r.kind === 'grinder')!;
    const g2 = second.find((r) => r.kind === 'grinder')!;
    expect(g2.callsign).toBe('G0TST');
    expect(g2.measure).toBe(g1.measure - 1);
  });

  it('writes fewer than 100 rows for fun awards, and counts them in the audit row', async () => {
    await on();
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    const n = (await funRows()).length;
    expect(n).toBeLessThan(100);
    const detail = JSON.parse(
      (await env.DB.prepare("SELECT detail_json FROM audit_log WHERE action = 'results.finalise'").first<{ detail_json: string }>())!.detail_json,
    );
    expect(detail.funAwards).toBe(n);
  });
});
