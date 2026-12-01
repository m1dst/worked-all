import { describe, expect, it } from 'vitest';
import { allDescriptors } from '../../src/registry/index.js';
import { describeDescriptor } from '../../src/registry/registry.js';

describe('registry coverage (engine-api invariant 5)', () => {
  it('every vocabulary item describes itself in English', () => {
    const all = allDescriptors();
    expect(all.length).toBeGreaterThan(0);
    for (const d of all) {
      const text = describeDescriptor(d);
      expect(text, `${d.kind} ${d.name}`).toMatch(/\S/);
    }
  });

  it('names are unique within each kind', () => {
    const seen = new Set<string>();
    for (const d of allDescriptors()) {
      const key = `${d.kind}:${d.name}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it('ships no Scrabble function (decision D6, FR-027)', () => {
    expect(allDescriptors().some((d) => /scrabble/i.test(d.name))).toBe(false);
  });
});
