/** 025 T011 (research R11): the dry run's scores against the results published at the time. */
import { describe, expect, it } from 'vitest';
import { compareWithPublished, type EntrantScores } from '../../src/rerun/compare.js';

const scores: EntrantScores[] = [
  {
    callsign: 'G0TST',
    boards: [
      { board: 'year', total: 61, breakdown: { jan: 39, feb: 22 } },
      { board: 'jan', total: 39, breakdown: {} },
    ],
  },
  { callsign: 'G4AND', boards: [{ board: 'year', total: 39, breakdown: { jan: 39 } }] },
];
const opts = { periods: ['jan', 'feb', 'mar'], board: 'year' };

describe('compareWithPublished', () => {
  it('matches rows by callsign and period, given as an id or a 1-based position', () => {
    const r = compareWithPublished(
      scores,
      [
        { callsign: 'G0TST', period: 'jan', score: 39 },
        { callsign: 'g0tst', period: 2, score: 22 },
        { callsign: 'G4AND', period: 1, score: 39 },
      ],
      opts,
    );
    expect(r).toEqual({ matched: 3, total: 3, differences: [] });
  });

  it('lists differences with both scores, and rows the site scores that were never published', () => {
    const r = compareWithPublished(
      scores,
      [
        { callsign: 'G0TST', period: 'jan', score: 40 },
        { callsign: 'M0KYB', period: 'mar', score: 5 },
      ],
      opts,
    );
    expect(r.matched).toBe(0);
    expect(r.total).toBe(2);
    expect(r.differences).toEqual([
      { callsign: 'G0TST', period: 'jan', board: 'year', published: 40, site: 39 },
      { callsign: 'M0KYB', period: 'mar', board: 'year', published: 5, site: null },
      { callsign: 'G0TST', period: 'feb', board: 'year', published: null, site: 22 },
      { callsign: 'G4AND', period: 'jan', board: 'year', published: null, site: 39 },
    ]);
  });

  it('uses a named board', () => {
    const r = compareWithPublished(scores, [{ callsign: 'G0TST', period: 'jan', score: 39, board: 'jan' }], opts);
    expect(r.differences.filter((d) => d.board === 'jan')).toEqual([{ callsign: 'G0TST', period: 'jan', board: 'jan', published: 39, site: null }]);
  });

  it('refuses a period that is neither an id nor a position', () => {
    expect(() => compareWithPublished(scores, [{ callsign: 'G0TST', period: 'dec', score: 1 }], opts)).toThrow(/dec/);
    expect(() => compareWithPublished(scores, [{ callsign: 'G0TST', period: 4, score: 1 }], opts)).toThrow(/4/);
  });
});
