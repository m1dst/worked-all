/**
 * 003 T076 (plan performance goals): planning a members sync of 1,000 rows (read the CSV, validate
 * the callsign column, plan against 1,000 open periods) stays within 2 ms of CPU in workerd.
 */
import { parseCsv, planSync, readCallsignColumn, type OpenPeriod } from '@worked-all/refdata';
import { describe, expect, it } from 'vitest';

const REPEAT = 20;
const calls = Array.from(
  { length: 1_000 },
  (_, i) => `G${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`,
);
const text = `Name,Callsign,Email,Phone\n${calls.map((c, i) => `Person ${i},${i % 50 === 0 ? `${c.toLowerCase()}/p` : c},p${i}@example.test,07700 900${String(i % 1000).padStart(3, '0')}`).join('\n')}\n`;
const open: OpenPeriod[] = calls
  .slice(10)
  .concat(['G9ZZA', 'G9ZZB'])
  .map((value, i) => ({ id: i + 1, value, grp: '', validFrom: 0 }));

describe('members sync CPU', () => {
  it('plans a 1,000-row sheet in ≤ 2 ms', () => {
    const work = () =>
      planSync({ open, overrides: [], sheet: readCallsignColumn(parseCsv(text), 'Callsign').values, now: 1_800_000_000, firstSync: false, by: 'sync:1' });
    const plan = work();
    expect(plan.counts).toMatchObject({ added: 10, removed: 2 });
    const t0 = performance.now();
    for (let i = 0; i < REPEAT; i++) work();
    const ms = (performance.now() - t0) / REPEAT;
    console.log(`[bench] plan a 1,000-row members sync: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThanOrEqual(2);
  });
});
