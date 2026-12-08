/// <reference types="vite/client" />
/**
 * 002 T079 (SC-003, research R11): engine budgets, measured in the runtime this file runs in:
 * workerd (project bench-workers) and Node (project bench-node). Run: `npm run bench`.
 *
 * - map: 500 QSOs into 3 contests (WAE 2027, Squares 2023, Members 2022: 17 tables) < 4 ms
 * - reduce: 2,000 winning credits on one table < 1 ms
 * - compile: each contest, uncached, reported (the Worker caches compiled contests per isolate)
 * - no metric may regress more than 20% against bench/baseline.json for the same runtime and data
 *
 * The absolute budgets apply in workerd, the production runtime. Node (same V8 engine, different
 * host) is held to the regression check only.
 *
 * Uses the real country file if `.cache/cty.dat` exists (never committed), else the synthetic one.
 * The local workerd's clock advances during computation (production freezes it), with 1 ms
 * resolution, so every measurement repeats the work and divides.
 */
import { describe, expect, it } from 'vitest';
import { compileCountryTable, loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import { compileContest, enrichQso, mapQso, reduceBoard } from '../src/index.js';
import type { CandidateCredit, CompiledContest, Contest, EngineQso, ListSnapshot } from '../src/index.js';
import { entrant, refFrom, toEngineQso } from '../test/helpers/pipeline.js';

const BUDGET = { mapMs: 4, reduceMs: 1, compileMs: 5 };
const REGRESSION = 1.2;

const presets = import.meta.glob('../../../contests/presets/{wae-2027,was-2023,wam-2022}.json', { eager: true, import: 'default' }) as Record<string, Contest>;
const lists = import.meta.glob('../../../contests/presets/__fixtures__/{wae-2027,wam-2022}/lists/*.json', { eager: true, import: 'default' }) as Record<
  string,
  ListSnapshot
>;
const realCty = import.meta.glob('../../../.cache/cty.dat', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const syntheticCty = import.meta.glob('../../../contests/presets/__fixtures__/_shared/cty-test.dat', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;
const baselines = import.meta.glob('./baseline.json', { eager: true, import: 'default' }) as Record<string, Record<string, Record<string, number>>>;

const ctyText = Object.values(realCty)[0] ?? Object.values(syntheticCty)[0]!;
const dataSource = Object.values(realCty)[0] ? 'real-cty' : 'synthetic-cty';
const runtime = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers' ? 'workerd' : 'node';
const key = `${runtime}/${dataSource}`;
const enforceBudget = runtime === 'workerd';

// Every contest re-dated to 2027 so all 500 QSOs are evaluated in full.
const redate = (c: Contest): Contest => ({
  ...c,
  period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' },
});
const contests = Object.values(presets).map(redate);
const memberLists = Object.values(lists).filter((l, i, all) => all.findIndex((x) => x.name === l.name) === i);
const ref = refFrom(ctyText, memberLists);

/** Deterministic, realistic log: varied countries, bands, modes, locators and times through 2027. */
function workload(n: number): EngineQso[] {
  const calls = [
    'DL1',
    'F5',
    'G4',
    'M0',
    'EA3',
    'I2',
    'OK1',
    'SP2',
    'UA3',
    'UA9',
    'JA1',
    'K1',
    'VE3',
    'PY2',
    'ZS6',
    'VK2',
    '9A2',
    'OH2',
    'SM5',
    'LA1',
    'ON4',
    'PA0',
    'HB9',
    'OE1',
    'YO3',
    'LZ1',
    'UR5',
    'GM4',
    'GW4',
    'EI2',
    'IT9',
    'M1',
  ];
  const bands = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m', '2m', '70cm'];
  const modes = ['CW', 'SSB', 'FT8', 'FT4', 'FM', 'RTTY', 'DIGITALVOICE'];
  const grids = ['JO62', 'JN18', 'IO91', 'IO92', 'JN45', 'JO70', 'KO85', 'PM95', 'FN31', 'IN88', 'KN04', ''];
  let s = 12345;
  const rnd = (m: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % m);
  return Array.from({ length: n }, (_, i) => {
    const t = new Date(Date.UTC(2027, 0, 1) + rnd(360) * 86_400_000 + rnd(1440) * 60_000);
    const call = `${calls[rnd(calls.length)]}${String.fromCharCode(65 + rnd(26), 65 + rnd(26), 65 + rnd(26))}`;
    const iso = t.toISOString();
    return toEngineQso(
      {
        call,
        date: iso.slice(0, 10).replaceAll('-', ''),
        time: `${iso.slice(11, 13)}${iso.slice(14, 16)}${String(i % 60).padStart(2, '0')}`,
        band: bands[rnd(bands.length)]!,
        mode: modes[rnd(modes.length)]!,
        grid: grids[rnd(grids.length)] || undefined,
        station: 'G0TST',
      },
      { callsign: 'G0TST', aliases: [] },
    );
  });
}

/** Median milliseconds per run of `fn`, each sample repeating it until ≥ 20 ms have passed. */
function measure(fn: () => void, samples = 15): number {
  fn(); // warm up (JIT)
  const per: number[] = [];
  for (let k = 0; k < samples; k++) {
    let reps = 0;
    const start = performance.now();
    do {
      fn();
      reps++;
    } while (performance.now() - start < 20);
    per.push((performance.now() - start) / reps);
  }
  per.sort((a, b) => a - b);
  return per[Math.floor(per.length / 2)]!;
}

describe(`engine benchmarks (${key})`, () => {
  const qsos = workload(500);
  const me = entrant('G0TST', { lists: ['members'] });
  const results: Record<string, number> = {};
  let compiled: CompiledContest[] = [];

  it('compile', () => {
    for (const c of contests) results[`compile:${c.id}`] = measure(() => void compileContest(c, ref));
    compiled = contests.map((c) => compileContest(c, ref));
    if (enforceBudget) for (const c of contests) expect(results[`compile:${c.id}`], `compile ${c.id}`).toBeLessThan(BUDGET.compileMs);
  });

  it(`map 500 QSOs × 3 contests < ${BUDGET.mapMs} ms (SC-003)`, () => {
    let credits = 0;
    results.map500x3 = measure(() => {
      credits = 0;
      for (const cc of compiled) for (const eq of qsos) credits += mapQso(cc, enrichQso(cc, eq), me).length;
    });
    expect(credits).toBeGreaterThan(100); // the workload really scores
    if (enforceBudget) expect(results.map500x3).toBeLessThan(BUDGET.mapMs);
  });

  it(`reduce 2,000 winning credits < ${BUDGET.reduceMs} ms`, () => {
    const wae = compiled.find((c) => c.contest.id === 'wae-2027')!;
    const winners: CandidateCredit[] = Array.from({ length: 2000 }, (_, i) => ({
      board: 'overall',
      key: `E${i % 73}|B${i % 12}|M${i % 3}|${i}`,
      qsoAt: 1798761600 + i * 600,
      fingerprint: `G0TST|X${i}`,
      call: `DL${i}ABC`,
      points: 1,
      dims: { entity: `E${i % 73}`, band: `B${i % 12}`, modeGroup: ['CW', 'VOICE', 'DATA'][i % 3]! },
    }));
    results.reduce2000 = measure(() => void reduceBoard(wae, 'overall', winners, me));
    if (enforceBudget) expect(results.reduce2000).toBeLessThan(BUDGET.reduceMs);
  });

  it('country table load (cold start): JSON.parse + loadCompiledTable, reported', () => {
    // Reported, not budgeted: it runs once per isolate, on the first request it serves.
    const json = JSON.stringify(compileCountryTable(ref.countryTable));
    results.loadCountryTable = measure(() => void loadCompiledTable(JSON.parse(json) as Parameters<typeof loadCompiledTable>[0]), 9);
    results.countryTableKB = json.length / 1024;
    expect(results.loadCountryTable).toBeGreaterThan(0);
  });

  it('no metric regresses more than 20% against the baseline', async ({ annotate }) => {
    const summary = Object.entries(results)
      .map(([k, v]) => (k.endsWith('KB') ? `${k.slice(0, -2)}=${v.toFixed(0)}KB` : `${k}=${v.toFixed(3)}ms`))
      .join('  ');
    await annotate(`${key}: ${summary}`);
    const env = typeof process !== 'undefined' ? process.env : {};
    if (runtime === 'node' && env.UPDATE_BENCH_BASELINE === '1') {
      const { readFileSync, writeFileSync, existsSync } = await import('node:fs');
      const file = new URL('./baseline.json', import.meta.url);
      const all = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {};
      all[key] = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, Number(v.toFixed(4))]));
      writeFileSync(file, JSON.stringify(all, null, 2) + '\n');
      return;
    }
    const base = Object.values(baselines)[0]?.[key] as Record<string, number> | undefined;
    if (!base) return; // no baseline yet for this runtime and data source
    for (const [k, v] of Object.entries(results))
      if (base[k] !== undefined) expect(v, `${k} vs baseline ${base[k]}`).toBeLessThan(Math.max(base[k]! * REGRESSION, base[k]! + 0.05));
  });
});
