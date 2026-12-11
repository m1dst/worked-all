/** 008 T017 (US4 AS1–AS4; FR-012, FR-013): `contest amend` shows, asks, applies, and refuses. */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { boardView } from '../../apps/worker/src/public/boards.js';
import { setStatus } from '../../apps/worker/test/results-helpers.js';
import { wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { scriptedSeason, SEASON_END } from '../../apps/worker/test/season-005.js';
import { contestAmend, lineDiff } from './amend.js';
import { adminContext, memFiles } from './test-helpers.js';

const NOW = SEASON_END + 600;
const base = wae2027 as unknown as Contest;
const noUhf: Contest = { ...base, contacts: { ...base.contacts, bands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'] } };
const files = () => memFiles({ 'amended.json': JSON.stringify(noUhf), 'other.json': JSON.stringify({ ...noUhf, id: 'other-2027' }) });
const amendments = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM contest_amendments').first<{ n: number }>())!.n;

describe('contest amend', () => {
  beforeEach(scriptedSeason);

  it('shows the changes, the rules-text diff and the projected standings, then asks for the typed contest id', async () => {
    let asked = '';
    const r = await contestAmend(adminContext(NOW, { files: files(), ask: async (q) => ((asked = q), 'wae') }), [
      'wae-2027',
      'amended.json',
      '--reason',
      'AGM',
    ]);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/Nothing was changed\.$/);
    expect(await amendments()).toBe(0);
    expect(asked).toMatch(/Changes:\n {2}Bands: all → 160m, 80m, 40m, 20m, 15m, 10m, 6m, 2m/);
    expect(asked).toMatch(/Rules text:\n(?: {2}[-+] .*\n)+/);
    expect(asked).toMatch(/Projected standings \(2 entrants' stored contacts/);
    expect(asked).toMatch(/G4OED +#\d+ \d+ → #\d+ \d+/);
    expect(asked).toMatch(/Type the contest id \(wae-2027\) to apply it:$/);
    const json = r.json as { projection: { boards: { id: string; changes: { before: { total: number }; after: { total: number } }[] }[] } };
    const overall = json.projection.boards.find((b) => b.id === 'overall')!;
    expect(overall.changes.every((c) => c.after.total < c.before.total)).toBe(true);
  });

  it('without anyone to ask and without --yes, changes nothing', async () => {
    expect((await contestAmend(adminContext(NOW, { files: files() }), ['wae-2027', 'amended.json', '--reason', 'AGM'])).code).toBe(1);
    expect(await amendments()).toBe(0);
  });

  it('applies with the typed id; --now re-scores at once so the board shows the new rules', async () => {
    const before = (await boardView(env.DB, 'wae-2027', 'overall'))!.rows.map((x) => [x.callsign, x.total]);
    const r = await contestAmend(adminContext(NOW, { files: files(), ask: async () => 'wae-2027' }), ['wae-2027', 'amended.json', '--reason', 'AGM', '--now']);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toMatch(/Amended wae-2027 \(amendment \d+\); \d+ entries queued for re-scoring\.\nRe-scoring finished/);
    expect(await amendments()).toBe(1);
    const after = (await boardView(env.DB, 'wae-2027', 'overall'))!.rows.map((x) => [x.callsign, x.total]);
    expect(after).not.toEqual(before);
    const projected = (
      r.json as { projection: { boards: { id: string; changes: { callsign: string; after: { total: number } }[] }[] } }
    ).projection.boards.find((b) => b.id === 'overall')!;
    for (const c of projected.changes) expect(after).toContainEqual([c.callsign, c.after.total]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE status IN ('pending', 'running')").first()).toEqual({ n: 0 });
  });

  it('--yes applies without asking', async () => {
    expect((await contestAmend(adminContext(NOW, { files: files() }), ['wae-2027', 'amended.json', '--reason', 'AGM', '--yes'])).code).toBe(0);
    expect(await amendments()).toBe(1);
  });

  it('refusals say why, exit 1, and change nothing', async () => {
    const ctx = adminContext(NOW, { files: files(), ask: async () => 'wae-2027' });
    expect((await contestAmend(ctx, ['wae-2027', 'other.json', '--reason', 'r'])).text).toMatch(/for contest other-2027, not wae-2027/);
    await setStatus('wae-2027', 'judging');
    const j = await contestAmend(ctx, ['wae-2027', 'amended.json', '--reason', 'r']);
    expect(j).toMatchObject({ code: 1 });
    expect(j.text).toMatch(/in judging/);
    expect((await contestAmend(ctx, ['nope', 'amended.json', '--reason', 'r'])).text).toMatch(/No contest nope/);
    await expect(contestAmend(ctx, ['wae-2027', 'amended.json'])).rejects.toThrow(/--reason/);
    expect(await amendments()).toBe(0);
  });

  it('in judging, a wording-only change shows the text diff, projects nothing and re-scores nobody', async () => {
    const notes = (base.text?.notes ?? []).map((n) => n.replace(/ ?Results are announced at the Christmas Dinner\./, ''));
    const ctx = adminContext(NOW, {
      files: memFiles({ 'reworded.json': JSON.stringify({ ...base, text: { ...base.text, notes } }) }),
      ask: async (q) => ((asked = q), 'wae-2027'),
    });
    let asked = '';
    await setStatus('wae-2027', 'judging');
    const r = await contestAmend(ctx, ['wae-2027', 'reworded.json', '--reason', 'Dinner line removed']);
    expect(r.code, r.text).toBe(0);
    expect(asked).toMatch(/Changes:\n {2}Rules text changed\n/);
    expect(asked).toMatch(/- .*Christmas Dinner/);
    expect(asked).toMatch(/Scores: unchanged\. Only the wording changes, so nobody is re-scored\./);
    expect(asked).not.toMatch(/Projected standings/);
    expect(asked).toMatch(/The rules page will show the new wording\. Type the contest id \(wae-2027\) to apply it:$/);
    expect(r.text).toMatch(/the wording only, so nobody is re-scored\.$/);
    expect(r.json).toMatchObject({ applied: true, wordingOnly: true, queued: 0, projection: null });
    expect(await amendments()).toBe(1);
  });

  it('lineDiff marks removed and added lines only', () => {
    expect(lineDiff(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual(['- b', '+ x', '+ d']);
    expect(lineDiff(['a'], ['a'])).toEqual([]);
  });
});
