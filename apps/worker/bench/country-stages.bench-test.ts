/// <reference types="vite/client" />
/**
 * 003 T030 (FR-050, research R2): each country-file stage's CPU work stays within 8 ms in workerd.
 * Run: `npm run bench` (project bench-worker).
 *
 * Measures the computation each stage does (the D1 and network waits are not CPU time):
 *   check  peek the version marker, measure the body, SHA-256
 *   parse  three invocations: parse + compile + serialise each half of the file; then the merge
 *          and serialising the whole table
 *   diff   two invocations, each JSON.parse of both compiled tables + part of the diff (no lookup
 *          maps): entities and prefixes; then exact calls, the merge and the summary
 *   apply  read the summary and write 20 contests' changelog text
 *
 * Uses the real `.cache/cty.dat` when present (never committed); its "previous version" is the same
 * file with an earlier marker and a few prefixes removed, so the diff has work to do. Always runs
 * the synthetic files too. The local workerd clock advances during computation with 1 ms
 * resolution, so each measurement repeats the work and divides.
 */
import {
  compileCountryTable,
  diffCountryFiles,
  mergeCompiledTables,
  mergeDiffs,
  parseCountryFile,
  peekVersionMarker,
  splitCountryFile,
} from '@sdarc/radio-kit/dxcc';
import { versionIdOf } from '@worked-all/refdata';
import { describe, expect, it } from 'vitest';
import { describeUpdate } from '../src/refdata/country-stages.js';
import olderSynthetic from '../../../packages/refdata/test/fixtures/cty-older.dat?raw';
import newerSynthetic from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';

const BUDGET_MS = 8;
const REPEAT = 20;
const real = Object.values(import.meta.glob('../../../.cache/cty.dat', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>)[0];
const runtime = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers' ? 'workerd' : 'node';

function olderOf(text: string): string {
  // An earlier marker, and R8X/R9X/R8F/R9F/R9G removed (they were added to European Russia in 2026).
  return text.replace(/=VER\d{8}/, '=VER20261001').replace(/,R8X\b[^,;\n]*|,R9X\b[^,;\n]*|,R8F\b[^,;\n]*|,R9F\b[^,;\n]*|,R9G\b[^,;\n]*/g, '');
}

async function sha256(text: string) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

function time(fn: () => void): number {
  fn(); // warm
  const t0 = performance.now();
  for (let i = 0; i < REPEAT; i++) fn();
  return (performance.now() - t0) / REPEAT;
}

async function timeAsync(fn: () => Promise<void>): Promise<number> {
  await fn();
  const t0 = performance.now();
  for (let i = 0; i < REPEAT; i++) await fn();
  return (performance.now() - t0) / REPEAT;
}

const sets: [string, string, string][] = [['synthetic', olderSynthetic, newerSynthetic]];
if (real) sets.push(['real', olderOf(real), real]);

describe.each(sets)('country stages, %s file', (label, olderText, newerText) => {
  const prevCompiled = JSON.stringify(compileCountryTable(parseCountryFile(olderText, { source: 'older' })));
  const newCompiled = JSON.stringify(compileCountryTable(parseCountryFile(newerText, { source: 'newer' })));
  const summary = JSON.stringify(diffCountryFiles(JSON.parse(prevCompiled), JSON.parse(newCompiled)));
  const results: Record<string, number> = {};

  it('check', async () => {
    results.check = await timeAsync(async () => {
      const m = peekVersionMarker(newerText);
      versionIdOf(m!);
      new TextEncoder().encode(newerText);
      await sha256(newerText);
    });
  });

  // Parse runs as three invocations: each half of the file, then the merge.
  const [half1 = '', half2 = ''] = splitCountryFile(newerText, 2);
  const json1 = JSON.stringify(compileCountryTable(parseCountryFile(half1, { source: 'newer' })));
  const json2 = JSON.stringify(compileCountryTable(parseCountryFile(half2, { source: 'newer' })));
  it('parse, part 1', () => {
    results.parse1 = time(() => {
      JSON.stringify(compileCountryTable(parseCountryFile(splitCountryFile(newerText, 2)[0]!, { source: 'newer' })));
    });
  });

  it('parse, part 2', () => {
    results.parse2 = time(() => {
      void `${json1}\n${JSON.stringify(compileCountryTable(parseCountryFile(splitCountryFile(newerText, 2)[1] ?? '', { source: 'newer' })))}`;
    });
  });

  it('parse, part 3 (merge and store)', () => {
    results.parse3 = time(() => {
      JSON.stringify(mergeCompiledTables([JSON.parse(json1), JSON.parse(json2)]));
    });
  });

  // The diff runs as two invocations (entities and prefixes, then exact calls and the merge).
  it('diff, part 1', () => {
    results.diff1 = time(() => {
      JSON.stringify(diffCountryFiles(JSON.parse(prevCompiled), JSON.parse(newCompiled), { sections: ['entities', 'prefixes'] }));
    });
  });

  it('diff, part 2', () => {
    const part1 = JSON.stringify(diffCountryFiles(JSON.parse(prevCompiled), JSON.parse(newCompiled), { sections: ['entities', 'prefixes'] }));
    results.diff2 = time(() => {
      const d = mergeDiffs([JSON.parse(part1), diffCountryFiles(JSON.parse(prevCompiled), JSON.parse(newCompiled), { sections: ['exact'] })]);
      JSON.stringify(d);
    });
  });

  it('apply (20 contests)', () => {
    results.apply = time(() => {
      const d = JSON.parse(summary);
      for (let i = 0; i < 20; i++) describeUpdate('2026-11-30', '2026-10-01', d);
    });
  });

  it(`stays within ${BUDGET_MS} ms per stage`, () => {
    console.log(
      `[bench] ${runtime}/${label} country stages (ms): ${JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, Math.round(v * 100) / 100])))}`,
    );
    for (const [stage, ms] of Object.entries(results)) expect(ms, stage).toBeLessThanOrEqual(BUDGET_MS);
  });
});
