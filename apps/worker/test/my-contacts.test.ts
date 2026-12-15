/** 005 T046 (US5): an entrant's own contacts per contest, paged, with explanations. */
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from './fixtures/logs/m1dst-300.adi?raw';
import { client, registerAs, type Client } from './client.js';
import { resetDb } from './helpers.js';
import type { Contest } from '@worked-all/rules-engine';
import { lettersOf } from '../src/scoring/contacts.js';
import { scrabble2026 } from './rerun/helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from './scoring-helpers.js';

let g: Client;
let m: Client;

interface Row {
  fingerprint: string;
  workedCall: string;
  qsoAt: number;
  explanations: { board: string; outcome: string; code: string; message: string }[];
}

async function all(c: Client, filter?: string) {
  const rows: Row[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const q = new URLSearchParams({ ...(filter ? { filter } : {}), ...(cursor ? { cursor } : {}) });
    const r = await c.get(`/contests/wae-2027/me/contacts?${q}`);
    expect(r.status).toBe(200);
    expect(r.json.contacts.length).toBeLessThanOrEqual(100);
    rows.push(...r.json.contacts);
    cursor = r.json.next;
    if (!cursor) break;
  }
  return rows;
}

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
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

describe('GET /contests/:id/me/contacts', () => {
  it('pages the entrant’s contacts with explanations, and filters', async () => {
    const rows = await all(g);
    expect(rows.length).toBeGreaterThan(900);
    expect(new Set(rows.map((r) => r.fingerprint)).size).toBe(rows.length);
    expect(rows.every((r) => r.fingerprint.startsWith('G4OED|'))).toBe(true);
    const sorted = [...rows].sort((a, b) => a.qsoAt - b.qsoAt || (a.fingerprint < b.fingerprint ? -1 : 1));
    expect(rows.map((r) => r.fingerprint)).toEqual(sorted.map((r) => r.fingerprint));

    const counted = await all(g, 'counted');
    const notCounted = await all(g, 'not-counted');
    expect(counted.length + notCounted.length).toBe(rows.length);
    expect(counted[0]!.explanations.find((e) => e.board === 'overall')).toMatchObject({ outcome: 'counted', message: expect.stringMatching(/^Counts: /) });
    const dup = notCounted.flatMap((r) => r.explanations).find((e) => e.code === 'ALREADY_CREDITED');
    expect(dup?.message).toMatch(/^Already credited: .* was first worked with \S+ on /);
    expect(notCounted.flatMap((r) => r.explanations).some((e) => e.code === 'ENTITY_NOT_IN_SET')).toBe(true);
    // Only boards the entrant is on (not the club boards).
    expect(new Set(rows.flatMap((r) => r.explanations.map((e) => e.board)))).toEqual(new Set(['overall']));
    // The same boards, named, to show beside a contact's points (2026-12-14); and each counted line's points.
    expect((await g.get('/contests/wae-2027/me/contacts')).json.boards).toEqual([{ id: 'overall', title: expect.any(String) }]);
    // Not scored by letters: no tile values (2026-12-14).
    expect((await g.get('/contests/wae-2027/me/contacts')).json.tiles).toBeUndefined();
    expect(counted[0]!.explanations.find((e) => e.board === 'overall')).toMatchObject({ credit: { points: expect.any(Number) } });
  });

  it("never includes another entrant's contacts, and needs an entry and a session", async () => {
    const theirs = await all(m);
    expect(theirs.every((r) => r.fingerprint.startsWith('M1DST|'))).toBe(true);
    expect((await client({ now: NOW }).get('/contests/wae-2027/me/contacts')).status).toBe(401);
    expect((await g.get('/contests/nope/me/contacts')).status).toBe(404);
    expect((await g.get('/contests/wae-2027/me/contacts?filter=all')).status).toBe(400);
  });
});

describe('letter values for tiles (owner, 2026-12-14)', () => {
  it("a contest scored by letter values sends them once, with the table's digit rule", () => {
    const tiles = lettersOf(scrabble2026 as unknown as Contest).tiles;
    expect(tiles?.values).toMatchObject({ Q: 10, Z: 10, A: 1 });
    expect(tiles?.digits === 'face' || tiles?.digits === 'table').toBe(true);
  });
});
