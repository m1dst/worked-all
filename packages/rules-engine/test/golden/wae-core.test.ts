/** 002 T025: the WAE core fixture scores to hand-computed results (spec US1). */
import { describe, expect, it } from 'vitest';
import { expectGoldenJson } from '../helpers/golden.js';
import { FIXTURES, loadFixture, scoreFixture } from '../helpers/fixtures.js';

describe('wae-core fixture', () => {
  it('scores to the hand-computed expected results', () => {
    const f = loadFixture('wae-core');
    expect(f.logs.get('G0TST')).toHaveLength(25);
    const { scores } = scoreFixture(f);
    const pick = (s: (typeof scores)[string][string]) => ({
      total: s.total,
      credits: s.credits,
      entities: s.entities,
      breakdown: s.breakdown,
      reachedAt: s.reachedAt,
    });
    const actual = {
      boards: Object.fromEntries(
        Object.entries(scores).map(([b, byEntrant]) => [b, Object.fromEntries(Object.entries(byEntrant).map(([e, s]) => [e, pick(s)]))]),
      ),
    };
    expectGoldenJson(actual, new URL('wae-core/expected.json', FIXTURES));
  });
});
