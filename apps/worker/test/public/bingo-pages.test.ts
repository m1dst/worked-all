/** 011 T023: Bingo and per-period data on the public pages and the entrant's own card. */
import { env } from 'cloudflare:test';
import { bingoCard, bingoDefinition, CARD_FREE } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearPublicMemo } from '../../src/public/cache.js';
import { BINGO_CLOSE, BINGO_ID, bingo2027, monthly2027, seedRow } from '../bingo-helpers.js';
import { client, registerAs, registerContest, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../scoring-helpers.js';

const f = (k: string, v: string) => `<${k}:${v.length}>${v}`;
const adif = (station: string, rows: { call: string; date: string; band: string; mode?: string }[]) =>
  '<EOH>\n' +
  rows
    .map(
      (r) =>
        [f('STATION_CALLSIGN', station), f('CALL', r.call), f('QSO_DATE', r.date), f('TIME_ON', '1000'), f('BAND', r.band), f('MODE', r.mode ?? 'CW')].join(
          ' ',
        ) + ' <EOR>',
    )
    .join('\n');

let m: Client;
let card: string[];

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
  await registerContest(bingo2027, 'open');
  await registerContest(monthly2027, 'open');
  await registerContest({ ...bingo2027, id: 'bingo-draft' }, 'draft');
  ({ c: m } = await registerAs('M1DST', { now: NOW }));
  const s = (await seedRow())!;
  card = bingoCard(JSON.parse(s.members) as string[], { contest: bingo2027, bingo: bingoDefinition(bingo2027) }, s.seed, 'M1DST');
  // Row 1 of M1DST's card, all on 20m in June; and a January contact for the monthly contest.
  const row1 = card.slice(0, 5).map((t, i) => ({ call: `${t}A1ABC`, date: `2027060${i + 1}`, band: '20m' }));
  const { importId } = await upload(m, recordsOf(adif('M1DST', [...row1, { call: 'PY2AAA', date: '20270105', band: '40m' }])));
  await finishAll(m, importId);
});

describe('GET /contests/:id/cards', () => {
  it('gives the definition, frozen members and fingerprint, and the seed only from the close', async () => {
    const s = (await seedRow())!;
    const before = await client({ now: NOW }).get(`/contests/${BINGO_ID}/cards`);
    expect(before.status).toBe(200);
    expect(before.json).toMatchObject({ id: BINGO_ID, size: 5, freeCentre: true, diagonals: true, fingerprint: s.fingerprint, seed: null });
    expect(before.json.members).toEqual(JSON.parse(s.members));
    expect(before.json.revealsAt).toMatch(/^2027-12-05T00:00/);
    // The same contest, nothing else changed: the first request after the close shows the seed.
    expect((await client({ now: BINGO_CLOSE }).get(`/contests/${BINGO_ID}/cards`)).json.seed).toBe(s.seed);
  });

  it('is not found for a non-Bingo contest or a draft', async () => {
    expect((await client({ now: NOW }).get('/contests/wae-2027/cards')).status).toBe(404);
    expect((await client({ now: NOW }).get('/contests/bingo-draft/cards')).status).toBe(404);
  });

  it('a cached response costs at most two queries', async () => {
    await client({ now: NOW }).get(`/contests/${BINGO_ID}/cards`);
    clearPublicMemo();
    const counted = countingDb(env.DB);
    const r = await client({ now: NOW, env: { DB: counted.db } }).get(`/contests/${BINGO_ID}/cards`);
    expect(r.status).toBe(200);
    expect(counted.queries()).toBeLessThanOrEqual(2);
  });
});

describe('GET /contests/:id/rules (Bingo)', () => {
  it('gains the fingerprint, and the seed through the cache once uploads close', async () => {
    const s = (await seedRow())!;
    const before = await client({ now: NOW }).get(`/contests/${BINGO_ID}/rules`);
    expect(before.json.bingo).toEqual({ fingerprint: s.fingerprint, seed: null, revealedAt: null });
    const after = await client({ now: BINGO_CLOSE + 60 }).get(`/contests/${BINGO_ID}/rules`);
    expect(after.json.bingo).toMatchObject({ fingerprint: s.fingerprint, seed: s.seed, revealedAt: expect.stringMatching(/^2027-12-05T00:00/) });
    expect((await client({ now: NOW }).get('/contests/wae-2027/rules')).json.bingo).toBeUndefined();
  });
});

describe('the entrant page and the own card', () => {
  it('the public card: targets, and for marked squares only the band; lines; no worked call or time', async () => {
    const r = await client({ now: NOW }).get(`/contests/${BINGO_ID}/entrants/M1DST`);
    expect(r.status).toBe(200);
    const c = r.json.card;
    expect(c.size).toBe(5);
    expect(c.squares.map((q: { target: string }) => q.target)).toEqual(card);
    // The card comes from a random seed: a row-1 square that the January contact (PY2AAA, 40m) also
    // matches shows its earliest mark's band, 40m (seen in CI on 2026-12-05).
    const expected = card.slice(0, 5).map((t) => ({ band: 'PY2AAA'.startsWith(t) ? '40m' : '20m' }));
    expect(c.squares.slice(0, 5).map((q: { marked: unknown }) => q.marked)).toEqual(expected);
    expect(c.squares[12]).toMatchObject({ target: CARD_FREE, free: true, label: 'Free', marked: null });
    expect(c.lines).toEqual([{ kind: 'row', index: 1 }]);
    expect(c.fullHouse).toBe(false);
    const body = JSON.stringify(r.json);
    for (const t of card.slice(0, 5)) expect(body).not.toContain(`${t}A1ABC`);
    expect(body).not.toMatch(/2027-06-0\d/);
    expect(r.json.grid).toBeNull();
  });

  it('GET /me/contests/:id/card: the own card with each mark’s call, time and band; 401 signed out', async () => {
    const r = await m.get(`/me/contests/${BINGO_ID}/card`);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    // The card is drawn from a random seed: when the first target also matches the January contact
    // (PY2AAA, 40m), that earlier contact is the square's mark (seen in CI on 2026-12-05).
    const january = 'PY2AAA'.startsWith(card[0]!);
    expect(r.json.card.squares[0].marked).toEqual(
      january
        ? { band: '40m', call: 'PY2AAA', at: expect.stringMatching(/^2027-01-05T10:00/) }
        : { band: '20m', call: `${card[0]}A1ABC`, at: expect.stringMatching(/^2027-06-01T10:00/) },
    );
    expect((await client({ now: NOW }).get(`/me/contests/${BINGO_ID}/card`)).status).toBe(401);
    expect((await m.get('/me/contests/wae-2027/card')).status).toBe(404);
  });
});

describe('per-period contests', () => {
  it('the entrant view lists each period’s score and rank; the contest view names the period in progress', async () => {
    const r = await client({ now: NOW }).get('/contests/monthly-2027/entrants/M1DST');
    expect(r.status).toBe(200);
    expect(r.json.segments).toHaveLength(12);
    expect(r.json.segments[0]).toEqual({ id: 'jan', title: 'January: continents', score: 1, rank: 1, board: 'jan' });
    expect(r.json.segments[1]).toMatchObject({ id: 'feb', score: 0 });
    const c = await client({ now: NOW }).get('/contests/monthly-2027');
    expect(c.json.currentSegment).toEqual({ id: 'dec', title: 'December: prefix initials on 10m', counts: 'Collect prefix initials, 10m only.', board: 'dec' });
    expect((await client({ now: NOW }).get('/contests/wae-2027')).json.currentSegment).toBeNull();
  });
});
