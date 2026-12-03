/**
 * 011 T035 (SC-005): an upload batch and the finish step for a Callsign Bingo contest and the
 * twelve-month contest, through the Worker in workerd, within the same budget as WAE 2027's batch
 * (005: ≤ 8 ms CPU, ≤ 20 D1 queries per batch; ≤ 45 per finish). CPU = wall time less time
 * waiting for D1, as 005 T049. "Cold" empties the per-isolate caches first.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { RECORDS_PER_BATCH } from '../src/scoring/limits.js';
import { bingo2027, monthly2027 } from '../test/bingo-helpers.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { NOW, recordsOf, setupWae, token } from '../test/scoring-helpers.js';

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

describe('Bingo and per-period contests within the Free plan (SC-005)', () => {
  it('upload batches (cold and warm) and finish steps', { timeout: 300_000 }, async ({ annotate }) => {
    await setupWae(['G4OED']);
    await registerContest(bingo2027, 'open');
    await registerContest(monthly2027, 'open');
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    for (const id of ['wae-2027', bingo2027.id, monthly2027.id]) expect((await c.post(`/contests/${id}/entry`, {})).status).toBe(201);
    const records = recordsOf(g4oed1200);
    const slice = (i: number) => records.slice((i * RECORDS_PER_BATCH) % 1000, ((i * RECORDS_PER_BATCH) % 1000) + RECORDS_PER_BATCH);
    let lastImport = '';
    const send = async (db: D1Database, i: number) => {
      c.envOverrides = { DB: db } as never;
      const r = await c.post('/imports', { importToken: token(), batchIndex: 0, batchCount: 1, records: slice(i) });
      expect(r.status).toBe(200);
      lastImport = r.json.import.id;
    };
    const finish = (contest: string) => async (db: D1Database) => {
      c.envOverrides = { DB: db } as never;
      expect((await c.post(`/imports/${lastImport}/finish`, { contest })).status).toBe(200);
    };
    const results: Record<string, { ms: number; max: number; queries: number }> = {
      'batch (WAE, Bingo, monthly), cold': await measure(15, cold, send),
      'batch (WAE, Bingo, monthly), warm': await measure(15, () => {}, send),
      'finish Bingo, warm': await measure(6, () => {}, finish(bingo2027.id)),
      'finish monthly (13 boards), warm': await measure(6, () => {}, finish(monthly2027.id)),
      'finish monthly, cold': await measure(4, cold, finish(monthly2027.id)),
    };
    for (const [k, v] of Object.entries(results))
      await annotate(`[bench] ${k}: ${v.ms.toFixed(2)} ms CPU median (max ${v.max.toFixed(2)}), ${v.queries} D1 queries`);
    for (const [k, v] of Object.entries(results)) {
      expect(v.ms, `${k} ms`).toBeLessThanOrEqual(8);
      expect(v.queries, `${k} queries`).toBeLessThanOrEqual(k.startsWith('batch') ? 20 : 45);
    }
  });
});
