/** 011 T005: a segment's own rules are validated as strictly as the contest's (ADR-0017). */
import { describe, expect, it } from 'vitest';
import { validateContest, type Contest } from '../../src/index.js';
import { loadFixture } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;

/** Twelve monthly segments in 2027, each with its own rules where given. */
function monthly(rules: (i: number) => Record<string, unknown> | undefined, extra: Partial<Contest> = {}): Record<string, unknown> {
  const segments = Array.from({ length: 12 }, (_, i) => {
    const start = `2027-${String(i + 1).padStart(2, '0')}-01T00:00:00Z`;
    const end = i === 11 ? '2028-01-01T00:00:00Z' : `2027-${String(i + 2).padStart(2, '0')}-01T00:00:00Z`;
    const r = rules(i);
    return { id: `m${i + 1}`, title: `Month ${i + 1}`, start, end, ...(r ? { rules: r } : {}) };
  });
  return {
    ...base,
    period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z', segments },
    leaderboards: [
      { id: 'year', title: 'Year', aggregate: { kind: 'segments', combine: 'sum' } },
      ...segments.map((s) => ({ id: s.id, title: s.title, segment: s.id })),
    ],
    awards: [],
    ...extra,
  };
}

const codes = (doc: unknown) => {
  const r = validateContest(doc);
  return [...(r.ok ? [] : r.errors), ...r.warnings].map((i) => [i.code, i.path] as const);
};

describe('segment rules: validation', () => {
  it('a valid twelve-month document passes', () => {
    const doc = monthly((i) =>
      i === 0
        ? { entity: { of: 'continent', label: 'continent' }, aggregate: { kind: 'count', of: 'entity' } }
        : i === 1
          ? { countOncePer: ['entity', 'band'] }
          : undefined,
    );
    const r = validateContest(doc);
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
  });

  it('refuses an unknown property in a segment’s rules', () => {
    expect(codes(monthly((i) => (i === 2 ? { colour: 'blue' } : undefined)))).toContainEqual(['UNKNOWN_PROPERTY', '/period/segments/2/rules/colour']);
  });

  it('refuses an unknown entity field, an empty valid set and an unknown dimension', () => {
    const c = codes(
      monthly((i) =>
        i === 0
          ? { entity: { of: 'contnent', label: 'x' } }
          : i === 1
            ? { entity: { of: 'country', label: 'country', validSet: { values: [] } } }
            : i === 2
              ? { countOncePer: ['entity', 'bnad'] }
              : undefined,
      ),
    );
    expect(c).toContainEqual(['UNKNOWN_FIELD', '/period/segments/0/rules/entity/of']);
    expect(c).toContainEqual(['EMPTY_VALID_SET', '/period/segments/1/rules/entity/validSet/values']);
    expect(c).toContainEqual(['UNKNOWN_DIMENSION', '/period/segments/2/rules/countOncePer/1']);
  });

  it('refuses the segments aggregate inside a segment, and firstToComplete in a segment’s bonuses', () => {
    const c = codes(
      monthly((i) =>
        i === 0 ? { aggregate: { kind: 'segments' } } : i === 1 ? { bonuses: [{ kind: 'firstToComplete', points: 5, label: 'First' }] } : undefined,
      ),
    );
    expect(c).toContainEqual(['SEGMENTS_AGGREGATE_MISPLACED', '/period/segments/0/rules/aggregate']);
    expect(c).toContainEqual(['SEGMENT_FIRST_TO_COMPLETE', '/period/segments/1/rules/bonuses/0']);
  });

  it('a whole-contest board must combine segments when any segment has rules', () => {
    const doc = monthly((i) => (i === 0 ? { countOncePer: ['entity', 'band'] } : undefined));
    (doc.leaderboards as Record<string, unknown>[])[0] = { id: 'year', title: 'Year' };
    expect(codes(doc)).toContainEqual(['SEGMENT_RULES_NEED_SEGMENTS_AGGREGATE', '/leaderboards/0']);
  });

  it('refuses the segments aggregate with no segment rules, or on a per-segment board', () => {
    expect(codes(monthly(() => undefined))).toContainEqual(['SEGMENTS_AGGREGATE_MISPLACED', '/leaderboards/0/aggregate']);
    const doc = monthly((i) => (i === 0 ? { countOncePer: ['entity', 'band'] } : undefined));
    (doc.leaderboards as Record<string, unknown>[])[1] = { id: 'm1', title: 'Month 1', segment: 'm1', aggregate: { kind: 'segments' } };
    expect(codes(doc)).toContainEqual(['SEGMENTS_AGGREGATE_MISPLACED', '/leaderboards/1/aggregate']);
  });
});
