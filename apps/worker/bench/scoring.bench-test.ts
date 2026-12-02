/**
 * 005 T049 (SC-006): upload batch, finish and job step, end to end through the Worker in workerd,
 * with 5,000 members loaded. CPU = wall time less time waiting for D1 (I/O, not billed), as 004
 * T079. "Cold" empties the per-isolate caches (country table, compiled contests) first. Contests:
 * WAE 2027, Worked All Squares 2023 and Worked All Members 2022 (17 boards), moved to 2027.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import was2023 from '../../../contests/presets/was-2023.json';
import wam2022 from '../../../contests/presets/wam-2022.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { RECORDS_PER_BATCH } from '../src/scoring/limits.js';
import { createJob, stepJob, type JobRow } from '../src/scoring/jobs.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { NOW, playerId, recordsOf, setupWae, token } from '../test/scoring-helpers.js';

const MEMBERS = 5_000;
const call = (i: number) => `M${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`;
const to2027 = <T extends { period: { start: string; end: string; uploadsCloseAt: string } }>(c: T, id: string) => ({
  ...c,
  id,
  period: { ...c.period, start: c.period.start.replace(/^\d{4}/, '2027'), end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
});
const cold = () => {
  clearContestCache();
  clearCountryTableCache();
  clearListSnapshotCache();
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface Measure {
  /** Median CPU (robust to a busy test machine); the mean is reported too. */
  ms: number;
  mean: number;
  max: number;
  queries: number;
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

async function measure(
  n: number,
  before: () => void | Promise<void>,
  act: (db: D1Database, i: number) => Promise<void>,
  after?: () => Promise<void>,
): Promise<Measure> {
  const cpu: number[] = [];
  let queries = 0;
  for (let i = 0; i < n; i++) {
    await before();
    const counted = countingDb(env.DB);
    const t0 = performance.now();
    await act(counted.db, i);
    cpu.push(Math.max(0, performance.now() - t0 - counted.ioMs()));
    queries = Math.max(queries, counted.queries());
    await after?.();
  }
  return { ms: median(cpu), mean: mean(cpu), max: Math.max(...cpu), queries };
}

describe('scoring within the Free plan (SC-006)', () => {
  it('batch (cold and warm), finish and a job step', { timeout: 300_000 }, async ({ annotate }) => {
    await setupWae(['G4OED']);
    const stmts: D1PreparedStatement[] = [];
    for (let i = 0; i < MEMBERS; i++)
      stmts.push(
        env.DB.prepare("INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', ?1, '', 0, 1, 'bench')").bind(
          call(i),
        ),
      );
    for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
    await registerContest(to2027(was2023, 'was-test'), 'open');
    await registerContest(to2027(wam2022, 'wam-test'), 'open');
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    const pid = await playerId('G4OED');
    const records = recordsOf(g4oed1200);
    const SIZE = Number((globalThis as { BENCH_BATCH?: number }).BENCH_BATCH ?? RECORDS_PER_BATCH);
    const slice = (i: number) => records.slice((i * SIZE) % 1000, ((i * SIZE) % 1000) + SIZE);
    const send = async (db: D1Database, i: number) => {
      c.envOverrides = { DB: db } as never;
      const r = await c.post('/imports', { importToken: token(), batchIndex: 0, batchCount: 1, records: slice(i) });
      expect(r.status).toBe(200);
      lastImport = r.json.import.id;
    };
    let lastImport = '';

    const results: Record<string, Measure> = {};
    // Reported, not budgeted: a first batch from a client that hasn't entered the contests also
    // enters them (004 ensureEntry). The upload page enters them before sending.
    const firstBatch = await measure(1, cold, send);
    await annotate(`[bench] (info) first batch also entering 3 contests, cold: ${firstBatch.ms.toFixed(2)} ms CPU, ${firstBatch.queries} D1 queries`);
    results['batch, cold'] = await measure(15, cold, send);
    results['batch, warm'] = await measure(15, () => {}, send);
    results['finish (Members, 17 boards), warm'] = await measure(
      6,
      () => {},
      async (db) => {
        c.envOverrides = { DB: db } as never;
        const r = await c.post(`/imports/${lastImport}/finish`, { contest: 'wam-test' });
        expect(r.status).toBe(200);
      },
    );
    results['finish (Members), cold'] = await measure(4, cold, async (db) => {
      c.envOverrides = { DB: db } as never;
      expect((await c.post(`/imports/${lastImport}/finish`, { contest: 'wam-test' })).status).toBe(200);
    });

    // Job set-up and clean-up stay outside the timed section.
    let job: JobRow | null = null;
    const newJob = async () => {
      job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    };
    const closeJob = async () => void (await env.DB.prepare("UPDATE scoring_jobs SET status = 'done' WHERE id = ?1").bind(job!.id).run());
    const stepIt = async (db: D1Database) => {
      const r = await stepJob(db, createD1RefStore(db), job!, NOW);
      expect(['running', 'done']).toContain(r.status);
    };
    results['job step (500 contacts, the cold size), cold'] = await measure(9, async () => (cold(), await newJob()), stepIt, closeJob);
    results['job step (1,000 contacts), warm'] = await measure(9, newJob, stepIt, closeJob);

    for (const [k, v] of Object.entries(results))
      await annotate(`[bench] ${k}: ${v.ms.toFixed(2)} ms CPU median (mean ${v.mean.toFixed(2)}, max ${v.max.toFixed(2)}), ${v.queries} D1 queries`);
    for (const [k, v] of Object.entries(results)) {
      expect(v.ms, `${k} ms`).toBeLessThanOrEqual(8);
      expect(v.queries, `${k} queries`).toBeLessThanOrEqual(k.startsWith('batch') ? 20 : 45);
    }
  });
});
