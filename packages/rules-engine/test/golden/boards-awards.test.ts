/** 002 T045: clubs, deliberate ties and one-award-per-entrant, against hand-computed results. */
import { describe, it } from 'vitest';
import { expectGoldenJson } from '../helpers/golden.js';
import { FIXTURES, fullResults, loadFixture } from '../helpers/fixtures.js';

describe('boards-awards fixture', () => {
  it('ranks, shares tied places and allocates awards as computed by hand', () => {
    expectGoldenJson(fullResults(loadFixture('boards-awards')), new URL('boards-awards/expected.json', FIXTURES));
  });
});
