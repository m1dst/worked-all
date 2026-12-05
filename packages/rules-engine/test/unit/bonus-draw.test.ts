/** 023 T046 (ADR-0025, contracts/engine.md "Bonus pool and draw"): the seeded draw and coverage. */
import { describe, expect, it } from 'vitest';
import { coverage, drawBonuses, DrawError, minutesMatched, scopeRange, type Contest } from '../../src/index.js';
import { secretContest } from '../helpers/secrets.js';

/** A year of twelve months in 2027 (no 29 February; Friday the 13th falls in August only). */
function year(): Contest {
  const c = secretContest();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ids = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  c.period = {
    start: '2027-01-01T00:00:00Z',
    end: '2028-01-01T00:00:00Z',
    uploadsCloseAt: '2028-01-05T00:00:00Z',
    segments: ids.map((id, i) => ({
      id,
      title: id,
      start: `2027-${pad(i + 1)}-01T00:00:00Z`,
      end: i === 11 ? '2028-01-01T00:00:00Z' : `2027-${pad(i + 2)}-01T00:00:00Z`,
    })),
  };
  c.leaderboards = [{ id: 'year', title: 'The year' }];
  return c;
}
const SPEC = [
  { times: 3, count: 1 },
  { times: 2, count: 1 },
];
const MONTH = (c: Contest, scope: string) => {
  const r = scopeRange(c, scope)!;
  return [Date.parse(r.start) / 1000, Date.parse(r.end) / 1000] as const;
};

describe('coverage', () => {
  it('is the share of the period’s minutes a rule matches, or null when it depends on activity', () => {
    const c = year();
    expect(coverage(c, 'apr', { day: { eq: 14 } })).toBeCloseTo(1 / 30, 10);
    expect(coverage(c, 'jan', { hour: { eq: 13 }, minute: { eq: 37 } })).toBeCloseTo(1 / 1440, 10);
    expect(coverage(c, 'jan', { band: { eq: '6m' } })).toBeNull();
  });
});

describe('drawBonuses', () => {
  it('gives the same rules for the same seed, and different ones for another', () => {
    const a = drawBonuses(year(), SPEC, 'demo');
    expect(drawBonuses(year(), SPEC, 'demo')).toEqual(a);
    expect(drawBonuses(year(), SPEC, 'other')).not.toEqual(a);
    expect(a.poolVersion).toBe(1);
    expect(a.seed).toBe('demo');
  });

  it('draws the spec for every period, largest multiplier first, each with a description and coverage', () => {
    const r = drawBonuses(year(), SPEC, 'demo');
    expect(r.scopes.map((s) => s.scope)).toEqual(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']);
    for (const s of r.scopes) {
      expect(s.rules.map((x) => x.times)).toEqual([3, 2]);
      for (const x of s.rules) {
        expect(x.description.length).toBeGreaterThan(0);
        expect(x.template).toMatch(/^[a-zA-Z]+(:|$)/);
      }
    }
  });

  it('never chooses a rule that can’t happen in its period, or one that always does, or the same rule twice', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const c = year();
      const r = drawBonuses(c, SPEC, seed);
      const whens = r.scopes.flatMap((s) => s.rules.map((x) => JSON.stringify(x.when)));
      expect(new Set(whens).size, seed).toBe(whens.length);
      for (const s of r.scopes)
        for (const x of s.rules) {
          const m = minutesMatched(x.when, ...MONTH(c, s.scope));
          if (m) expect(m.matched > 0 && m.matched < m.total, `${seed} ${s.scope} ${x.template}`).toBe(true);
          if (x.template === 'friday13') expect(s.scope, seed).toBe('aug');
          if (x.template === 'themedDate:leap-day') throw new Error('29 February 2027 does not exist');
        }
    }
  });

  it('uses a kind once per period, and not in consecutive periods while others remain', () => {
    const r = drawBonuses(year(), SPEC, 'demo');
    const kinds = r.scopes.map((s) => s.rules.map((x) => x.template.split(':')[0]!));
    for (const k of kinds) expect(new Set(k).size).toBe(k.length);
    for (let i = 1; i < kinds.length; i++) for (const k of kinds[i]!) expect(kinds[i - 1], `${i} ${k}`).not.toContain(k);
  });

  it('leaves out excluded templates and kinds', () => {
    const r = drawBonuses(year(), SPEC, 'demo', { exclude: ['bandOrMode', 'fixedMinuteOnWeekday:THU:11:11'] });
    for (const x of r.scopes.flatMap((s) => s.rules)) {
      expect(x.template.startsWith('bandOrMode')).toBe(false);
      expect(x.template).not.toBe('fixedMinuteOnWeekday:THU:11:11');
    }
  });

  it('redraws one period, keeping the others', () => {
    const first = drawBonuses(year(), SPEC, 'demo');
    const again = drawBonuses(year(), SPEC, 'again', { only: 'mar', keep: first.scopes });
    expect(again.scopes.filter((s) => s.scope !== 'mar')).toEqual(first.scopes.filter((s) => s.scope !== 'mar'));
    expect(again.scopes.find((s) => s.scope === 'mar')).not.toEqual(first.scopes.find((s) => s.scope === 'mar'));
  });

  it('draws for the whole contest when it has no periods', () => {
    const c = year();
    delete c.period.segments;
    expect(drawBonuses(c, SPEC, 'demo').scopes.map((s) => s.scope)).toEqual(['*']);
  });

  it('refuses, naming the period, when the pool can’t meet the spec', () => {
    let error: unknown;
    try {
      drawBonuses(
        year(),
        [
          { times: 3, count: 10 },
          { times: 2, count: 10 },
        ],
        'demo',
        { exclude: ['fixedMinuteOnWeekday', 'hourOnWeekday', 'dayOfMonth', 'nthWeekday', 'wholeHour'] },
      );
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DrawError);
    expect(error).toMatchObject({ code: 'POOL_EXHAUSTED', scope: 'jan' });
  });
});
