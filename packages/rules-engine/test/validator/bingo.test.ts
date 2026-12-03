/** 011 T010: a Bingo card is validated (data-model codes; ADR-0018). */
import { describe, expect, it } from 'vitest';
import { compileContest, RefDataError, validateContest } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;
const bingoDoc = (over: Record<string, unknown> = {}, bingo: Record<string, unknown> = {}) => ({
  ...base,
  entity: { of: 'prefixInitial', label: 'prefix initial', labelPlural: 'prefix initials', validSet: { builtin: 'prefixInitials' } },
  countOncePer: ['entity'],
  aggregate: { kind: 'bingo' },
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  awards: [],
  bingo: { size: 5, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 }, ...bingo },
  ...over,
});
const values = (n: number) => ({ values: Array.from({ length: n }, (_, i) => `T${i}`) });
const all = (doc: unknown) => {
  const r = validateContest(doc);
  return { errors: (r.ok ? [] : r.errors).map((i) => [i.code, i.path]), warnings: r.warnings.map((i) => [i.code, i.path]) };
};

describe('Bingo: validation', () => {
  it('a 5×5 card of prefix initials with a free centre is valid', () => {
    expect(all(bingoDoc())).toEqual({ errors: [], warnings: [] });
  });

  it('BINGO_SIZE: only 3, 4 or 5', () => {
    expect(all(bingoDoc({}, { size: 2 })).errors).toContainEqual(['BINGO_SIZE', '/bingo/size']);
    expect(all(bingoDoc({}, { size: 6 })).errors).toContainEqual(['BINGO_SIZE', '/bingo/size']);
  });

  it('BINGO_FREE_CENTRE_EVEN: no free centre on a 4×4 card', () => {
    expect(all(bingoDoc({}, { size: 4, freeCentre: true })).errors).toContainEqual(['BINGO_FREE_CENTRE_EVEN', '/bingo/freeCentre']);
  });

  it('BINGO_SET_TOO_SMALL names the shortfall', () => {
    const r = validateContest(bingoDoc({ entity: { of: 'prefixInitial', label: 'x', validSet: values(20) } }, { freeCentre: false }));
    expect(r.ok).toBe(false);
    const e = (r.ok ? [] : r.errors).find((i) => i.code === 'BINGO_SET_TOO_SMALL')!;
    expect(e.path).toBe('/entity/validSet');
    expect(e.message).toMatch(/needs 25 .* has 20 \(5 short\)/);
    expect(all(bingoDoc({ entity: { of: 'prefixInitial', label: 'x', validSet: values(23) } })).errors).toContainEqual([
      'BINGO_SET_TOO_SMALL',
      '/entity/validSet',
    ]);
    expect(all(bingoDoc({ entity: { of: 'prefixInitial', label: 'x', validSet: values(24) } })).errors).toEqual([]);
  });

  it('BINGO_SET_BARELY_BIGGER warns when cards would look alike', () => {
    expect(all(bingoDoc({ entity: { of: 'prefixInitial', label: 'x', validSet: values(26) } })).warnings).toContainEqual([
      'BINGO_SET_BARELY_BIGGER',
      '/entity/validSet',
    ]);
  });

  it('refuses a set that can’t be listed (no valid set, or Maidenhead squares)', () => {
    expect(all(bingoDoc({ entity: { of: 'prefixInitial', label: 'x' } })).errors).toContainEqual(['BINGO_SET_NOT_LISTABLE', '/entity']);
    expect(all(bingoDoc({ entity: { of: 'grid4', label: 'square', validSet: { maidenhead: { fields: ['IO'], level: 4 } } } })).errors).toContainEqual([
      'BINGO_SET_NOT_LISTABLE',
      '/entity/validSet',
    ]);
  });

  it('BINGO_AGGREGATE, BINGO_AGGREGATE_WITHOUT_CARD, BINGO_WITH_SEGMENT_RULES', () => {
    expect(all(bingoDoc({ leaderboards: [{ id: 'overall', title: 'Overall', aggregate: { kind: 'sum' } }] })).errors).toContainEqual([
      'BINGO_AGGREGATE',
      '/leaderboards/0/aggregate',
    ]);
    expect(all({ ...base, aggregate: { kind: 'bingo' } }).errors).toContainEqual(['BINGO_AGGREGATE_WITHOUT_CARD', '/aggregate']);
    const seg = bingoDoc({
      period: {
        ...base.period,
        segments: [{ id: 'p1', title: 'P1', start: base.period.start, end: base.period.end, rules: { countOncePer: ['entity', 'band'] } }],
      },
    });
    expect(all(seg).errors).toContainEqual(['BINGO_WITH_SEGMENT_RULES', '/bingo']);
  });

  it('a list or country-file set too small for the card is refused when compiled', () => {
    const doc = bingoDoc({ entity: { of: 'country', label: 'country', validSet: { countryFile: { continent: 'AN' } } } });
    const r = validateContest(doc);
    expect(r.ok).toBe(true);
    if (r.ok) expect(() => compileContest(r.contest, loadRef())).toThrow(RefDataError);
  });
});
