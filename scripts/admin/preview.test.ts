/** 008 T013 (US3; FR-009–FR-011; SC-003): local previews equal the live boards and write nothing. */
import { env } from 'cloudflare:test';
import { validateContest, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { boardView } from '../../apps/worker/src/public/boards.js';
import { awardsPreview } from '../../apps/worker/src/results/awards-preview.js';
import { registerContest } from '../../apps/worker/test/client.js';
import g4oed1200 from '../../apps/worker/test/fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from '../../apps/worker/test/fixtures/logs/m1dst-300.adi?raw';
import { playerId, wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { scriptedSeason, SEASON_END } from '../../apps/worker/test/season-005.js';
import { contestPreview, PAGE, preview } from './preview.js';
import { readOnlyDb } from './read-only.js';
import { adminContext, memFiles } from './test-helpers.js';

const NOW = SEASON_END + 60;
const enc = (s: string) => new TextEncoder().encode(s);

async function seasonWithAdjustment() {
  await scriptedSeason();
  await env.DB.prepare(
    "INSERT INTO adjustments (contest_id, player_id, kind, board, amount, public_reason, phase, made_by, made_at) VALUES ('wae-2027', ?1, 'points', 'overall', -5, 'log check', 'judging', 'organiser:t', ?2)",
  )
    .bind(await playerId('M1DST'), NOW)
    .run();
}

describe('contest preview', () => {
  beforeEach(seasonWithAdjustment);

  it('--stored of the current rules equals each live board, adjustments included (SC-003), and awards equal the award preview', async () => {
    const ro = readOnlyDb(env.DB);
    const p = await preview(ro.db, wae2027 as unknown as Contest, NOW, { stored: true });
    for (const b of (wae2027 as unknown as Contest).leaderboards) {
      const live = (await boardView(env.DB, 'wae-2027', b.id))!;
      const mine = p.boards.find((x) => x.id === b.id)!;
      expect(
        mine.rows.map((r) => [r.rank, r.callsign, r.total, r.adjustment]),
        b.id,
      ).toEqual(live.rows.map((r) => [r.rank, r.callsign, r.total, r.adjustment]));
    }
    expect(p.boards.find((b) => b.id === 'overall')!.rows.some((r) => r.adjustment === -5)).toBe(true);
    const ap = (await awardsPreview(env.DB, 'wae-2027'))!;
    expect(p.awards.map((a) => [a.awardId, a.places.map((pl) => pl.winners.map((w) => [w.callsign, w.score]))])).toEqual(
      ap.awards.map((a) => [a.awardId, a.places.map((pl) => pl.winners.map((w) => [w.callsign, w.score]))]),
    );
    expect(Object.keys(p.notCounted).length).toBeGreaterThan(0);
    for (const [code, n] of Object.entries(p.notCounted)) {
      expect(code).toMatch(/^[A-Z_]+$/);
      expect(n).toBeGreaterThan(0);
    }
  });

  it('writes nothing and reads stored contacts in pages of at most 1,000 rows', async () => {
    const counts = await env.DB.prepare(
      'SELECT (SELECT COUNT(*) FROM audit_log) AS a, (SELECT COUNT(*) FROM scores) AS s, (SELECT COUNT(*) FROM credits) AS c',
    ).first();
    const ro = readOnlyDb(env.DB);
    const p = await preview(ro.db, wae2027 as unknown as Contest, NOW, { stored: true });
    expect(p.contacts).toBeGreaterThan(PAGE); // G4OED alone has 1,200 contacts: paging is exercised
    expect(Math.max(...ro.reads)).toBeLessThanOrEqual(PAGE);
    expect(ro.reads.filter((n) => n === PAGE).length).toBeGreaterThan(0);
    expect(
      await env.DB.prepare('SELECT (SELECT COUNT(*) FROM audit_log) AS a, (SELECT COUNT(*) FROM scores) AS s, (SELECT COUNT(*) FROM credits) AS c').first(),
    ).toEqual(counts);
  });

  it('--logs ranks the stations of two ADIF files', async () => {
    const files = memFiles();
    files.store.set('logs/g4oed.adi', enc(g4oed1200));
    files.store.set('logs/m1dst.adi', enc(m1dst300));
    const r = await contestPreview(adminContext(NOW, { files }), ['wae-2027', '--logs', 'logs', '--json']);
    expect(r.code, r.text).toBe(0);
    const overall = (r.json as { boards: { id: string; rows: { callsign: string; source: string; total: number }[] }[] }).boards.find(
      (b) => b.id === 'overall',
    )!;
    expect(overall.rows.map((x) => x.callsign).sort()).toEqual(['G4OED', 'M1DST']);
    expect(overall.rows.every((x) => x.source === 'log' && x.total > 0)).toBe(true);
    expect(r.text).toMatch(/Nothing was written/);
    expect(r.text).toMatch(/\[log\]/);
  });

  it("a draft contest's --stored preview finds eligible players by the entry rules", async () => {
    const draft = { ...wae2027, id: 'draft-2027', title: 'Draft 2027' };
    expect(validateContest(draft).ok).toBe(true);
    await registerContest(draft, 'draft', NOW);
    const p = await preview(env.DB, draft as unknown as Contest, NOW, { stored: true });
    const calls = p.boards
      .find((b) => b.id === 'overall')!
      .rows.map((r) => r.callsign)
      .sort();
    expect(calls).toEqual(['G4OED', 'M1DST']); // G4DEL was deleted; both others are members
  });

  it('a file of rules: usage, refusals and --json', async () => {
    const files = memFiles({ 'r.json': JSON.stringify({ ...wae2027, id: 'unreg-2027' }) });
    const ctx = adminContext(NOW, { files });
    await expect(contestPreview(ctx, ['r.json'])).rejects.toThrow(/at least one of --logs and --stored/);
    expect((await contestPreview(ctx, ['r.json', '--stored', '--board', 'nope'])).text).toMatch(/no board "nope"/);
    const r = await contestPreview(ctx, ['r.json', '--stored', '--top', '1']);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toMatch(/not registered/);
    expect(r.text).toMatch(/… and 1 more/);
  });
});
