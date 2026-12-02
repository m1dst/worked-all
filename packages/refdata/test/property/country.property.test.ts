/** 003 T026: the change filter never misses a call whose country or continent changed. */
import { readFileSync } from 'node:fs';
import { diffCountryFiles, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { changedCallFilter, resolvesDifferently } from '../../src/country.js';

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');
const older = parseCountryFile(fixture('cty-older.dat'), { source: 'older' });
const newer = parseCountryFile(fixture('cty-newer.dat'), { source: 'newer' });
const affected = changedCallFilter(diffCountryFiles(older, newer));

const prefixes = [...new Set([...older.aliases.keys(), ...newer.aliases.keys()])];
const exacts = [...new Set([...older.exactCalls.keys(), ...newer.exactCalls.keys()])];

const call = fc.oneof(
  // prefix + digit + suffix letters, e.g. R9X + 1 + AB
  fc
    .tuple(fc.constantFrom(...prefixes), fc.integer({ min: 0, max: 9 }), fc.stringMatching(/^[A-Z]{1,3}$/))
    .map(([p, d, s]) => (/\d$/.test(p) ? `${p}${s}` : `${p}${d}${s}`)),
  fc.constantFrom(...exacts),
  // portable designators either side
  fc.tuple(fc.constantFrom(...prefixes), fc.constantFrom('DL1ABC', 'G4XYZ', 'K1AB')).map(([p, c]) => `${p}/${c}`),
  fc.tuple(fc.constantFrom('DL1ABC', 'G4XYZ', 'K1AB'), fc.constantFrom(...prefixes)).map(([c, p]) => `${c}/${p}`),
  fc.tuple(fc.constantFrom('W1ABC', 'UA9ABC', 'VE3AB'), fc.integer({ min: 0, max: 9 })).map(([c, d]) => `${c}/${d}`),
);

describe('changedCallFilter (property)', () => {
  it('resolvesDifferently(a, b, c) implies changedCallFilter(diff(a, b))(c)', () => {
    fc.assert(
      fc.property(call, (c) => {
        if (resolvesDifferently(older, newer, c)) expect(affected(c)).toBe(true);
      }),
      { numRuns: 2_000 },
    );
  });
});
