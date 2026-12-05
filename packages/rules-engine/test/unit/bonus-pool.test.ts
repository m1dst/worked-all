/** 023 T044 (ADR-0025, contracts/engine.md "Bonus pool and draw"): the pool's templates and their candidates. */
import { describe, expect, it } from 'vitest';
import { BONUS_POOL, BONUS_POOL_VERSION, compileContest, enrichQso, timeTest, validateContest, withSecrets, type Contest } from '../../src/index.js';
import { loadRef, q } from '../helpers/fixtures.js';
import { secretContest } from '../helpers/secrets.js';

const KINDS = [
  'fixedMinute',
  'fixedMinuteOnWeekday',
  'wholeHour',
  'hourOnWeekday',
  'dayOfMonth',
  'nthWeekday',
  'lastDayOfMonth',
  'friday13',
  'minuteSet',
  'minuteDivisible',
  'themedDate',
  'bandOrMode',
];
const all = BONUS_POOL.flatMap((t) => t.candidates);
const byDescription = (d: string) => all.find((c) => c.description === d);

describe('the bonus pool', () => {
  it('is version 1, with the twelve kinds and every candidate unique', () => {
    expect(BONUS_POOL_VERSION).toBe(1);
    expect([...new Set(BONUS_POOL.map((t) => t.kind))].sort()).toEqual([...KINDS].sort());
    expect(new Set(all.map((c) => c.template)).size).toBe(all.length);
    expect(new Set(all.map((c) => JSON.stringify(c.when))).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(300);
  });

  it('describes candidates in plain words', () => {
    for (const d of [
      '13:37 UTC, every day',
      'Thursdays at 11:11 UTC',
      '12:00 to 12:59 UTC, every day',
      'Fridays from 17:00 to 17:59 UTC',
      'the 14th, all day',
      'the first Monday of the month, all day',
      'the last day of the month, all day',
      'Friday the 13th, all day',
      'minutes 3, 7 and 11 of every hour',
      'any minute divisible by 13 (:00, :13, :26, :39, :52)',
      'Halloween (31 October), all day',
      'contacts on 6m',
      'contacts made by CW',
    ])
      expect(byDescription(d), d).toBeDefined();
  });

  it('every candidate is a valid multiplier condition, with a label', () => {
    // A contest takes at most 50 multipliers: check them 50 at a time.
    for (let i = 0; i < all.length; i += 50) {
      const c = secretContest();
      c.points.multipliers = all.slice(i, i + 50).map((x) => ({ when: x.when, times: 2, label: x.label }));
      const r = validateContest(c);
      expect(r.ok ? [] : r.errors).toEqual([]);
    }
    for (const x of all) expect(x.label.length).toBeGreaterThan(0);
    for (const x of all) expect(x.label.length).toBeLessThanOrEqual(80);
  });

  it('the minute test of every time-only candidate agrees with the engine on 200 random minutes of 2027', () => {
    const ref = loadRef();
    let seed = 1;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const minutes = Array.from({ length: 200 }, () => Date.UTC(2027, 0, 1) / 1000 + Math.floor(rand() * 365 * 1440) * 60);
    for (const x of all.filter((c) => !c.activityDependent)) {
      const test = timeTest(x.when)!;
      expect(test, x.template).not.toBeNull();
      const contest: Contest = withSecrets(
        {
          ...secretContest(),
          period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' },
          leaderboards: [{ id: 'overall', title: 'Overall' }],
          aggregate: { kind: 'sum' },
        },
        [{ scope: '*', salt: '0'.repeat(32), rules: [{ when: x.when, times: 2, label: 'x', description: 'x' }] }],
      );
      const cc = compileContest(contest, ref);
      for (const t of minutes) {
        const d = new Date(t * 1000).toISOString();
        const engine = cc.rules.pointsOf(enrichQso(cc, q('K1ABC', `${d.slice(0, 10)} ${d.slice(11, 16)}`, '20m', 'CW'))).points === 26;
        if (engine !== test(t)) throw new Error(`${x.template} disagrees at ${d}`);
      }
    }
  });

  it('band and mode candidates depend on activity, and are not time-only', () => {
    const band = all.filter((c) => c.kind === 'bandOrMode');
    expect(band.length).toBe(8);
    for (const c of band) {
      expect(c.activityDependent).toBe(true);
      expect(timeTest(c.when)).toBeNull();
    }
  });
});
