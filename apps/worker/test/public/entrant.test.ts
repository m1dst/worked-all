/** 006 T022 (US3): entrant pages, public and own. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from '../fixtures/logs/m1dst-300.adi?raw';
import was2023 from '../../../../contests/presets/was-2023.json';
import { client, registerAs, registerContest, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { withdraw } from '../../src/entries/service.js';

let g: Client;
let m: Client;
const squares = {
  ...was2023,
  id: 'was-test',
  period: { ...was2023.period, start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
};

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
  await registerContest(squares, 'open');
  ({ c: g } = await registerAs('G4OED', { now: NOW }));
  ({ c: m } = await registerAs('M1DST', { now: NOW }));
  for (const [c, adif] of [
    [g, g4oed1200],
    [m, m1dst300],
  ] as const) {
    const { importId } = await upload(c, recordsOf(adif));
    await finishAll(c, importId);
  }
});

describe('GET /contests/:id/entrants/:callsign', () => {
  it('WAE: score card, a listable grid of European countries, and a country map', async () => {
    const r = await client({ now: NOW }).get('/contests/wae-2027/entrants/g4oed');
    expect(r.status).toBe(200);
    expect(r.json.callsign).toBe('G4OED');
    expect(r.json.boards[0]).toMatchObject({ id: 'overall', rank: expect.any(Number), total: expect.any(Number), entrants: 2 });
    const grid = r.json.grid;
    expect(grid).toMatchObject({ board: 'overall', listable: true });
    expect(grid.validSetSize).toBe(grid.entities.length);
    const de = grid.entities.find((e: { id: string }) => e.id === 'DL');
    expect(de.label).toBe('Germany');
    expect(grid.workedCount).toBe(grid.entities.filter((e: { done: boolean }) => e.done).length);
    expect(grid.columns.length).toBeGreaterThan(1);
    expect(r.json.map.kind).toBe('country');
    expect(r.json.map.points[0]).toMatchObject({ id: expect.any(String), lat: expect.any(Number), lon: expect.any(Number) });
  });

  it('squares: worked squares only, and a square map', async () => {
    const r = await client({ now: NOW }).get('/contests/was-test/entrants/G4OED');
    expect(r.json.grid).toMatchObject({ listable: false, validSetSize: null });
    expect(r.json.grid.entities.every((e: { id: string; worked: string[] }) => /^[A-R]{2}\d\d$/.test(e.id))).toBe(true);
    expect(r.json.map.kind).toBe('grid4');
  });

  it('shows no contact data, and is not found for the withdrawn or the unknown', async () => {
    const body = JSON.stringify((await client({ now: NOW }).get('/contests/wae-2027/entrants/G4OED')).json);
    const contacts = (
      await env.DB.prepare('SELECT worked_call, qso_at, fingerprint FROM contacts').all<{ worked_call: string; qso_at: number; fingerprint: string }>()
    ).results;
    for (const k of contacts.slice(0, 300)) {
      expect(body).not.toContain(`"${k.worked_call}"`);
      expect(body).not.toContain(k.fingerprint);
      expect(body).not.toContain(new Date(k.qso_at * 1000).toISOString().slice(0, 16));
    }
    await withdraw(env.DB, {
      contestId: 'wae-2027',
      entrant: { playerId: await playerId('M1DST'), callsign: 'M1DST' },
      actor: { kind: 'entrant', playerId: await playerId('M1DST') },
      now: NOW,
    });
    expect((await client({ now: NOW }).get('/contests/wae-2027/entrants/M1DST')).status).toBe(404);
    expect((await client({ now: NOW }).get('/contests/wae-2027/entrants/G0NONE')).status).toBe(404);
  });

  it("follows new scores: the entrant's own grid, and everyone's ranks (cached standings and progress)", async () => {
    const v = client({ now: NOW });
    const before = { m: (await v.get('/contests/wae-2027/entrants/M1DST')).json, g: (await v.get('/contests/wae-2027/entrants/G4OED')).json };
    // M1DST logs G4OED's contacts as their own: more countries, a higher total.
    const more = recordsOf(g4oed1200).map((r) => ({ ...r, station: 'M1DST', operator: undefined }));
    const { importId } = await upload(m, more);
    await finishAll(m, importId);
    const after = { m: (await v.get('/contests/wae-2027/entrants/M1DST')).json, g: (await v.get('/contests/wae-2027/entrants/G4OED')).json };
    // Both synthetic logs cover the same countries, so more bands and modes are worked, not more countries.
    const cells = (p: { grid: { entities: { worked: string[] }[] } }) => p.grid.entities.reduce((n, e) => n + e.worked.length, 0);
    expect(cells(after.m)).toBeGreaterThan(cells(before.m));
    expect(after.m.boards[0].total).toBeGreaterThan(before.m.boards[0].total);
    expect(after.m.boards[0].breakdown).not.toEqual(before.m.boards[0].breakdown);
    // G4OED's own part is unchanged; their rank agrees with the leaderboard.
    expect(after.g.grid).toEqual(before.g.grid);
    const board = (await v.get('/contests/wae-2027/boards/overall')).json;
    for (const p of [after.m, after.g]) expect(p.boards[0].rank).toBe(board.rows.find((r: { callsign: string }) => r.callsign === p.callsign).rank);
  });
});

describe('GET /contests/:id/me/next', () => {
  it('lists up to 20 unworked entities, most held first, for the signed-in entrant only', async () => {
    const r = await g.get('/contests/wae-2027/me/next');
    expect(r.status).toBe(200);
    expect(r.json.items.length).toBeGreaterThan(0);
    expect(r.json.items.length).toBeLessThanOrEqual(20);
    const holders = r.json.items.map((i: { holders: number }) => i.holders);
    expect(holders).toEqual([...holders].sort((a, b) => b - a));
    const mine = (await g.get('/contests/wae-2027/entrants/G4OED')).json.grid.entities
      .filter((e: { done: boolean }) => e.done)
      .map((e: { label: string }) => e.label);
    for (const i of r.json.items) expect(mine).not.toContain(i.label);
    expect((await client({ now: NOW }).get('/contests/wae-2027/me/next')).status).toBe(401);
  });
});
