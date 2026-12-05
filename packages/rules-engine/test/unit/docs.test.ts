/** 022 T001: every setting and vocabulary entry is described, once, and nothing describes a setting that doesn't exist. */
import { describe, expect, it } from 'vitest';
import { undescribedSettings, undescribedVocabulary } from '../../src/docs/coverage.js';
import { walkSpec } from '../../src/docs/walk.js';

describe('the contest format is fully described', () => {
  it('every setting has a description, and every description names a real setting', () => {
    expect(undescribedSettings()).toEqual({ missing: [], unknown: [] });
  });

  it('every field, operator, pattern, dimension and tie-break has a description', () => {
    expect(undescribedVocabulary()).toEqual([]);
  });

  it('the walk is stable: same paths, same order, every time', () => {
    expect(walkSpec().map((v) => v.path)).toEqual(walkSpec().map((v) => v.path));
    expect(walkSpec().at(-1)!.path.startsWith('period')).toBe(true);
  });
});
