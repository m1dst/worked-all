/**
 * 012 T018 (SC-006): distance scoring (the Kilometre Club) within WAE 2027's batch budget: upload
 * batches cold and warm, and a finish, through the Worker in workerd (≤ 8 ms CPU, ≤ 20 D1 queries per
 * batch; ≤ 45 per finish). Every record carries both locators, so every contact computes a distance.
 */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import kilometre2028 from '../../../contests/presets/kilometre-2028.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { RECORDS_PER_BATCH } from '../src/scoring/limits.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { NOW, recordsOf, setupWae, token } from '../test/scoring-helpers.js';

const kilometre2027 = {
  ...(kilometre2028 as unknown as Contest),
  id: 'kilometre-2027',
  period: { start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
} as Contest;
const GRIDS = ['JO31', 'JN18', 'FN42', 'PM95', 'QF56', 'RF64', 'GG66', 'KP20', 'IO91WM', 'JN45'];
const cold = () => {
  clearContestCache();
  clearCountryTableCache();
  clearListSnapshotCache();
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

async function measure(n: number, before: () => void, act: (db: D1Database, i: number) => Promise<void>) {
  const cpu: number[] = [];
  let queries = 0;
  for (let i = 0; i < n; i++) {
    before();
    const counted = countingDb(env.DB);
    const t0 = performance.now();
    await act(counted.db, i);
    cpu.push(Math.max(0, performance.now() - t0 - counted.ioMs()));
    queries = Math.max(queries, counted.queries());
  }
  return { ms: median(cpu), max: Math.max(...cpu), queries };
}

describe('distance scoring within the Free plan (SC-006)', () => {
  it('upload batches (cold and warm) and a finish', { timeout: 300_000 }, async ({ annotate }) => {
    await setupWae(['G4OED']);
    await registerContest(kilometre2027, 'open');
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    for (const id of ['wae-2027', kilometre2027.id]) expect((await c.post(`/contests/${id}/entry`, {})).status).toBe(201);
    const records = recordsOf(g4oed1200).map((r, i) => ({ ...r, grid: GRIDS[i % GRIDS.length], myGrid: 'IO91WM' }));
    const slice = (i: number) => records.slice((i * RECORDS_PER_BATCH) % 1000, ((i * RECORDS_PER_BATCH) % 1000) + RECORDS_PER_BATCH);
    let lastImport = '';
    const send = async (db: D1Database, i: number) => {
      c.envOverrides = { DB: db } as never;
      const r = await c.post('/imports', { importToken: token(), batchIndex: 0, batchCount: 1, records: slice(i) });
      expect(r.status).toBe(200);
      lastImport = r.json.import.id;
    };
    const results = {
      'batch (WAE, Kilometre Club), cold': await measure(15, cold, send),
      'batch (WAE, Kilometre Club), warm': await measure(15, () => {}, send),
      'finish Kilometre Club, warm': await measure(
        6,
        () => {},
        async (db) => {
          c.envOverrides = { DB: db } as never;
          expect((await c.post(`/imports/${lastImport}/finish`, { contest: kilometre2027.id })).status).toBe(200);
        },
      ),
    };
    const scored = await env.DB.prepare("SELECT total FROM scores WHERE contest_id = 'kilometre-2027' AND board = 'overall'").first<{ total: number }>();
    expect(scored?.total ?? 0).toBeGreaterThan(0);
    for (const [k, v] of Object.entries(results))
      await annotate(`[bench] ${k}: ${v.ms.toFixed(2)} ms CPU median (max ${v.max.toFixed(2)}), ${v.queries} D1 queries`);
    for (const [k, v] of Object.entries(results)) {
      expect(v.ms, `${k} ms`).toBeLessThanOrEqual(8);
      expect(v.queries, `${k} queries`).toBeLessThanOrEqual(k.startsWith('batch') ? 20 : 45);
    }
  });
});
