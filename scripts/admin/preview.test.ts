/** 008 T013 (US3; FR-009–FR-011; SC-003): local previews equal the live boards and write nothing. */
import { env } from 'cloudflare:test';
import { bingoCard, bingoDefinition, validateContest, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { boardView } from '../../apps/worker/src/public/boards.js';
import { awardsPreview } from '../../apps/worker/src/results/awards-preview.js';
import { registerContest } from '../../apps/worker/test/client.js';
import g4oed1200 from '../../apps/worker/test/fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from '../../apps/worker/test/fixtures/logs/m1dst-300.adi?raw';
import { playerId, wae2027 } from '../../apps/worker/test/scoring-helpers.js';
import { scriptedSeason, SEASON_END } from '../../apps/worker/test/season-005.js';
import { contestPreview, PAGE, preview, previewText } from './preview.js';
import { bingo2027, monthly2027, seedRow } from '../../apps/worker/test/bingo-helpers.js';
import { readOnlyDb } from './read-only.js';
import parksPeaks2028 from '../../contests/presets/parks-peaks-2028.json';

const parksPeaksLogs = import.meta.glob('../../contests/presets/__fixtures__/parks-peaks-2028/log-*.adi', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;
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

describe('011: previews of Bingo and per-period contests', () => {
  beforeEach(seasonWithAdjustment);
  const log = (station: string, calls: string[], month = '06') =>
    enc(
      '<EOH>\n' +
        calls
          .map(
            (call, i) =>
              `<STATION_CALLSIGN:${station.length}>${station} <CALL:${call.length}>${call} <QSO_DATE:8>2027${month}0${i + 1} <TIME_ON:4>1000 <BAND:3>20m <MODE:2>CW <EOR>`,
          )
          .join('\n'),
    );
  const calls = ['AA1ABC', 'BA1ABC', 'CA1ABC', 'DA1ABC', 'EA1ABC', 'FA1ABC', 'GA1ABC', 'HA1ABC', 'IA1ABC'];

  it('a published Bingo contest previews with its stored seed (the cards the site uses); nothing is written', async () => {
    await registerContest(bingo2027, 'open', NOW);
    const ro = readOnlyDb(env.DB);
    const p = await preview(ro.db, bingo2027, NOW, { logs: [{ name: 'g4oed.adi', bytes: log('G4OED', calls) }] });
    expect(p.cards).toBe('stored-seed');
    const s = (await seedRow())!;
    const card = bingoCard(JSON.parse(s.members) as string[], { contest: bingo2027, bingo: bingoDefinition(bingo2027) }, s.seed, 'G4OED');
    const marked = calls.map((c) => c[0]!).filter((t) => card.includes(t)).length;
    expect(p.boards.find((b) => b.id === 'overall')!.rows[0]).toMatchObject({ callsign: 'G4OED', total: expect.any(Number) });
    expect(p.boards.find((b) => b.id === 'overall')!.rows[0]!.total).toBeGreaterThanOrEqual(marked === 0 ? 0 : marked + 1);
    expect(previewText(p)).toContain("Bingo cards: the contest's own cards (its stored seed).");
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM bingo_cards').first()).toEqual({ n: 0 });
  });

  it('a file of Bingo rules (no seed yet) previews with PREVIEW-SEED and says so', async () => {
    const files = memFiles({ 'b.json': JSON.stringify({ ...bingo2027, id: 'bingo-file' }), 'g4oed.adi': log('G4OED', calls) });
    const r = await contestPreview(adminContext(NOW, { files }), ['b.json', '--logs', 'g4oed.adi']);
    expect(r.code, r.text).toBe(0);
    expect((r.json as { cards: string }).cards).toBe('preview-seed');
    expect(r.text).toContain("Bingo cards: drawn from PREVIEW-SEED, because this contest has no seed yet. The real contest's cards will differ.");
  });

  it('the per-period preset previews: the year and each month', async () => {
    // January counts continents: EU, SA and NA.
    const p = await preview(env.DB, monthly2027, NOW, { logs: [{ name: 'g4oed.adi', bytes: log('G4OED', ['DL1AAA', 'PY2AAA', 'K1AAA'], '01') }] });
    expect(p.boards.map((b) => b.id)).toEqual(['year', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']);
    expect(p.boards.find((b) => b.id === 'jan')!.rows[0]).toMatchObject({ callsign: 'G4OED', total: 3 });
    expect(p.boards.find((b) => b.id === 'year')!.rows[0]).toMatchObject({ callsign: 'G4OED', total: 3 });
    expect(p.cards).toBeUndefined();
  });
});

/** 016 T033 (SC-001; quickstart §2): the Parks & Peaks preset previews from its fixture logs as worked by hand. */
describe('contest preview: Parks & Peaks', () => {
  beforeEach(seasonWithAdjustment);

  it('ranks G0TST 15, M0KYB 11 (with 2 places activated) and G4AND 6', async () => {
    const doc = { ...(parksPeaks2028 as unknown as Contest), entry: { entrants: 'anyone' as const } };
    const logs = Object.entries(parksPeaksLogs).map(([path, text]) => ({ name: path.split('/').at(-1)!, bytes: enc(text) }));
    expect(logs).toHaveLength(3);
    const p = await preview(env.DB, doc, NOW, { logs });
    expect(p.boards[0]!.rows.map((r) => [r.callsign, r.total])).toEqual([
      ['G0TST', 15],
      ['M0KYB', 11],
      ['G4AND', 6],
    ]);
  });
});
