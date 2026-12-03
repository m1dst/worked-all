/** 010 T002: the line diff shared by 008's amendments and the playground's comparison. */
import { describe, expect, it } from 'vitest';
import { diffLines, lineDiff } from '../../src/index.js';

describe('diffLines', () => {
  it('marks kept, removed and added lines, removals first on a tie', () => {
    expect(diffLines(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual([
      { op: ' ', text: 'a' },
      { op: '-', text: 'b' },
      { op: '+', text: 'x' },
      { op: ' ', text: 'c' },
      { op: '+', text: 'd' },
    ]);
  });
  it('equal inputs give only kept lines; empty inputs give nothing', () => {
    expect(diffLines(['a', 'b'], ['a', 'b']).every((l) => l.op === ' ')).toBe(true);
    expect(diffLines([], [])).toEqual([]);
    expect(diffLines([], ['a'])).toEqual([{ op: '+', text: 'a' }]);
    expect(diffLines(['a'], [])).toEqual([{ op: '-', text: 'a' }]);
  });
});

describe('lineDiff (008 format)', () => {
  it('keeps only changed lines as "- " and "+ ", without blank changes', () => {
    expect(lineDiff(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual(['- b', '+ x', '+ d']);
    expect(lineDiff(['a'], ['a'])).toEqual([]);
    expect(lineDiff(['a', ''], ['a'])).toEqual([]);
  });
});
