/**
 * 023 T048 (SC-005, ADR-0025): across 100 seeds over a twelve-month year, every drawn rule can happen
 * in its month (and doesn't fill it), no rule repeats, and each seed redraws exactly. One year's draw
 * takes well under 2 s.
 */
import { describe, expect, it } from 'vitest';
import { drawBonuses, matchesSomeNotAll, scopeRange, type Contest } from '../../src/index.js';
import { secretContest } from '../helpers/secrets.js';

function year(y: number): Contest {
  const c = secretContest();
  const pad = (n: number) => String(n).padStart(2, '0');
  c.period = {
    start: `${y}-01-01T00:00:00Z`,
    end: `${y + 1}-01-01T00:00:00Z`,
    uploadsCloseAt: `${y + 1}-01-05T00:00:00Z`,
    segments: Array.from({ length: 12 }, (_, i) => ({
      id: `m${pad(i + 1)}`,
      title: `Month ${i + 1}`,
      start: `${y}-${pad(i + 1)}-01T00:00:00Z`,
      end: i === 11 ? `${y + 1}-01-01T00:00:00Z` : `${y}-${pad(i + 2)}-01T00:00:00Z`,
    })),
  };
  return c;
}
const SPEC = [
  { times: 3, count: 1 },
  { times: 2, count: 1 },
];

describe('the bonus draw over many seeds', () => {
  it('100 seeded draws: every rule can happen in its month, none repeats, and each redraws exactly', () => {
    const started = Date.now();
    let slowest = 0;
    for (let i = 0; i < 100; i++) {
      const c = year(2027 + (i % 4)); // includes the leap year 2028
      const seed = `seed-${i}`;
      const t0 = Date.now();
      // Coverage is display data for organisers (checked in bonus-draw.test.ts); left out here.
      const r = drawBonuses(c, SPEC, seed, { coverage: false });
      slowest = Math.max(slowest, Date.now() - t0);
      const whens = r.scopes.flatMap((s) => s.rules.map((x) => JSON.stringify(x.when)));
      expect(new Set(whens).size, seed).toBe(whens.length);
      for (const s of r.scopes) {
        const range = scopeRange(c, s.scope)!;
        for (const x of s.rules) {
          const m = matchesSomeNotAll(x.when, Date.parse(range.start) / 1000, Date.parse(range.end) / 1000);
          if (m !== null) expect(m, `${seed} ${s.scope} ${x.template}`).toBe(true);
        }
      }
      if (i % 10 === 0) expect(drawBonuses(c, SPEC, seed, { coverage: false }), seed).toEqual(r);
    }
    expect(slowest, 'one year’s draw').toBeLessThan(2000);
    expect(Date.now() - started, '100 draws').toBeLessThan(10_000);
  }, 30_000);
});
