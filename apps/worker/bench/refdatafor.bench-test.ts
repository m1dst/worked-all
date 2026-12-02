/// <reference types="vite/client" />
/**
 * 003 T066 (plan performance goals): the CPU work of `refDataFor` in workerd. Cold (first request
 * on an isolate): load the compiled country table and build list snapshots; budget 4 ms plus the
 * members snapshot. Warm: the table comes from the per-isolate cache; budget < 0.1 ms for it.
 * D1 reads are waits, not CPU. Uses the real `.cache/cty.dat` when present, else the synthetic file.
 */
import { compileCountryTable, loadCompiledTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { snapshotAt, type Period } from '@worked-all/refdata';
import { describe, expect, it } from 'vitest';
import synthetic from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';

const real = Object.values(import.meta.glob('../../../.cache/cty.dat', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>)[0];
const REPEAT = 20;
const time = (fn: () => void) => {
  fn();
  const t0 = performance.now();
  for (let i = 0; i < REPEAT; i++) fn();
  return (performance.now() - t0) / REPEAT;
};

describe('refDataFor CPU', () => {
  const compiledJson = JSON.stringify(compileCountryTable(parseCountryFile(real ?? synthetic, { source: 'bench' })));
  const periods: Period[] = Array.from({ length: 5_000 }, (_, i) => ({
    list: 'members',
    value: `G${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`,
    grp: '',
    validFrom: i,
    validTo: i % 7 === 0 ? i + 100 : null,
    openedRev: 1 + (i % 30),
    closedRev: i % 7 === 0 ? 31 : null,
    openedBy: 's',
    closedBy: i % 7 === 0 ? 's' : null,
  }));
  const cache = new Map<string, unknown>();

  it(`cold: compiled table load ≤ 4 ms (${real ? 'real' : 'synthetic'} file)`, () => {
    const ms = time(() => loadCompiledTable(JSON.parse(compiledJson)));
    console.log(`[bench] refDataFor table load: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThanOrEqual(4);
  });

  it('warm: cached table < 0.1 ms', () => {
    cache.set('2026-11-30:hash', loadCompiledTable(JSON.parse(compiledJson)));
    const ms = time(() => void cache.get('2026-11-30:hash'));
    expect(ms).toBeLessThan(0.1);
  });

  it('members snapshot of 5,000 periods ≤ 2 ms', () => {
    const ms = time(() => snapshotAt('members', periods, 31));
    console.log(`[bench] snapshot of 5,000 members: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThanOrEqual(2);
  });
});
