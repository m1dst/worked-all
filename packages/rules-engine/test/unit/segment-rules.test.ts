/** 011 T006: per-segment rules (ADR-0017): each segment counts by its own rules; a `segments` board combines them. */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, mapQso, reduceBoard, validateContest, winnersOf, type Contest, type EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST');

/** Three months: January counts continents (once each), February counts countries per band, March scores 3 per country. */
const doc: Contest = {
  ...base,
  period: {
    start: '2027-01-01T00:00:00Z',
    end: '2027-04-01T00:00:00Z',
    uploadsCloseAt: '2027-04-05T00:00:00Z',
    segments: [
      {
        id: 'jan',
        title: 'January',
        start: '2027-01-01T00:00:00Z',
        end: '2027-02-01T00:00:00Z',
        rules: { entity: { of: 'continent', label: 'continent' }, countOncePer: ['entity'] },
      },
      { id: 'feb', title: 'February', start: '2027-02-01T00:00:00Z', end: '2027-03-01T00:00:00Z', rules: { countOncePer: ['entity', 'band'] } },
      { id: 'mar', title: 'March', start: '2027-03-01T00:00:00Z', end: '2027-04-01T00:00:00Z', rules: { points: { value: 3 } } },
    ],
  },
  leaderboards: [
    { id: 'year', title: 'Year', aggregate: { kind: 'segments', combine: 'sum' } },
    { id: 'entered', title: 'Months entered', aggregate: { kind: 'segments', combine: 'entered' } },
    { id: 'jan', title: 'January', segment: 'jan' },
    { id: 'feb', title: 'February', segment: 'feb' },
    { id: 'feb-once', title: 'February, once each', segment: 'feb', countOncePer: ['entity'] },
    { id: 'mar', title: 'March', segment: 'mar' },
  ],
  awards: [],
};
const v = validateContest(doc);
if (!v.ok) throw new Error(JSON.stringify(v.errors));
const cc = compileContest(v.contest, ref);

const log: EngineQso[] = [
  q('DL1AAA', '2027-01-05 10:00', '20m', 'CW'), // Jan: Europe
  q('F5AAA', '2027-01-06 10:00', '20m', 'CW'), // Jan: Europe again: no new credit
  q('JA1AAA', '2027-01-07 10:00', '20m', 'CW'), // Jan: Asia
  q('DL1AAA', '2027-02-02 10:00', '20m', 'CW'), // Feb: Germany 20m
  q('DL1AAB', '2027-02-03 10:00', '40m', 'CW'), // Feb: Germany 40m (a new band)
  q('DL1AAC', '2027-02-04 10:00', '40m', 'CW'), // Feb: Germany 40m again
  q('F5AAA', '2027-03-02 10:00', '20m', 'CW'), // Mar: France, 3 points
  q('I1AAA', '2027-03-03 10:00', '20m', 'CW'), // Mar: Italy, 3 points
];
const credits = (l: EngineQso[]) => l.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me));
const score = (board: string, l = log) => reduceBoard(cc, board, winnersOf(credits(l)).values(), me);

describe('per-segment rules: map', () => {
  it("scores a contact under its segment's rules, keyed on the segment", () => {
    const jan = credits([log[0]!]).filter((c) => c.board === 'year');
    expect(jan).toHaveLength(1);
    expect(jan[0]!.dims).toMatchObject({ segment: 'jan', entity: 'EU' });
    expect(jan[0]!.key).toBe('jan|EU');
    const feb = credits([log[3]!]).filter((c) => c.board === 'year');
    expect(feb[0]!.key).toBe('feb|DL|20m');
    const mar = credits([log[6]!]).filter((c) => c.board === 'year');
    expect(mar[0]!.points).toBe(3);
  });

  it('a segment overriding only points keeps the contest’s entity', () => {
    expect(credits([log[6]!]).find((c) => c.board === 'mar')!.dims.entity).toBe('F');
  });

  it('a contact outside every segment gets no per-segment credit', () => {
    const c = compileContest({ ...v.contest, period: { ...v.contest.period, end: '2027-05-01T00:00:00Z', uploadsCloseAt: '2027-05-05T00:00:00Z' } }, ref);
    const april = mapQso(c, enrichQso(c, q('DL1AAA', '2027-04-02 10:00', '20m', 'CW')), me);
    expect(april.filter((x) => x.board === 'year')).toEqual([]);
  });
});

describe('per-segment rules: reduce', () => {
  it("each segment board ranks on its segment's rules", () => {
    expect(score('jan').total).toBe(2);
    expect(score('feb').total).toBe(2);
    expect(score('mar').total).toBe(6);
  });

  it("a leaderboard's own countOncePer beats its segment's (precedence)", () => {
    expect(score('feb-once').total).toBe(1);
  });

  it('the year board sums segment totals; "entered" counts segments above zero; breakdown by segment', () => {
    const year = score('year');
    expect(year.total).toBe(2 + 2 + 6);
    expect(year.breakdown).toEqual({ feb: 2, jan: 2, mar: 6 });
    expect(score('entered').total).toBe(3);
    expect(score('entered', log.slice(0, 3)).total).toBe(1);
  });

  it('is order-independent', () => {
    const shuffled = [log[5]!, log[2]!, log[7]!, log[0]!, log[4]!, log[1]!, log[6]!, log[3]!];
    for (const b of ['year', 'entered', 'jan', 'feb', 'feb-once', 'mar']) expect(JSON.stringify(score(b, shuffled))).toBe(JSON.stringify(score(b)));
  });
});

describe('per-segment rules: explanations', () => {
  it("name the segment's own entity", () => {
    const e = explainQso(cc, enrichQso(cc, log[0]!), me).find((x) => x.board === 'year')!;
    expect(e.message).toMatch(/January · EU/);
    const outside = {
      ...v.contest,
      period: {
        ...v.contest.period,
        segments: v.contest.period.segments!.map((s) =>
          s.id === 'mar' ? { ...s, rules: { ...s.rules, entity: { of: 'country', label: 'country', validSet: { values: ['I'] } } } } : s,
        ),
      },
    };
    const c2 = compileContest(outside, ref);
    const fr = explainQso(c2, enrichQso(c2, log[6]!), me).find((x) => x.board === 'mar')!;
    expect(fr.message).toMatch(/isn't one of the 1 countrys in March/);
  });
});
