/**
 * 036 (ADR-0039, contracts/engine-entries.md): the narrow `letters` entry serves the very same
 * letter-value functions as the root entry, so the tiles and the scorer can't drift (FR-005).
 * Imported by package name, so the test goes through `package.json` exports.
 */
import { describe, expect, it } from 'vitest';
import * as root from '@worked-all/rules-engine';
import * as letters from '@worked-all/rules-engine/letters';
import type { LetterValues } from '@worked-all/rules-engine/letters';

const LV: LetterValues = { fn: 'letterValues', of: 'call', values: { Q: 10, Z: 10, M: 3, A: 1 }, partial: true };

describe('@worked-all/rules-engine/letters', () => {
  it('exports the same functions as the root entry', () => {
    expect(letters.charValue).toBe(root.charValue);
    expect(letters.letterValue).toBe(root.letterValue);
  });

  it('scores the same through both entries', () => {
    for (const ch of ['Q', 'M', 'B', '0', '7', '/']) expect(letters.charValue(ch, LV)).toBe(root.charValue(ch, LV));
    expect(letters.letterValue('M0QZA', LV)).toEqual(root.letterValue('M0QZA', LV));
    expect(letters.letterValue('M0QZA', LV).total).toBe(3 + 0 + 10 + 10 + 1);
  });

  it('exports nothing but letter values', () => {
    expect(Object.keys(letters).sort()).toEqual(['charValue', 'letterValue']);
  });
});
