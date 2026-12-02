/** 003 T025: country-file helpers over radio-kit dxcc. */
import { readFileSync } from 'node:fs';
import { diffCountryFiles, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { describe, expect, it } from 'vitest';
import { changedCallFilter, peekMarker, resolvesDifferently, versionIdOf } from '../../src/country.js';

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), 'utf8');
const older = parseCountryFile(fixture('cty-older.dat'), { source: 'older' });
const newer = parseCountryFile(fixture('cty-newer.dat'), { source: 'newer' });
const diff = diffCountryFiles(older, newer);

describe('peekMarker and versionIdOf', () => {
  it('finds the version marker by string search', () => {
    expect(peekMarker(fixture('cty-older.dat'))).toBe('VER20261130');
    expect(peekMarker('Germany: 14: 28: EU: 51: -10: -1: DL:\n  DL;\n')).toBeNull();
  });

  it('turns a marker into a version id and refuses malformed markers', () => {
    expect(versionIdOf('VER20261130')).toBe('2026-11-30');
    for (const bad of ['VER2026113', 'ver20261130', 'VER20261340', 'X20261130']) expect(() => versionIdOf(bad), bad).toThrow();
  });
});

describe('resolvesDifferently', () => {
  it('is true when the entity or continent changes', () => {
    expect(resolvesDifferently(older, newer, 'R9XAC')).toBe(true); // Asiatic → European Russia
    expect(resolvesDifferently(older, newer, 'IT9ABC')).toBe(true); // Sicily → Italy, same continent
    expect(resolvesDifferently(older, newer, 'Z61AB')).toBe(true); // unknown → Kosovo
    expect(resolvesDifferently(older, newer, 'G4XYZ')).toBe(true); // exact call moved to Scotland
  });

  it('is false when only zones change, or nothing does', () => {
    expect(resolvesDifferently(older, newer, 'PA3ABC')).toBe(false); // ITU zone only
    expect(resolvesDifferently(older, newer, 'DL1ABC')).toBe(false);
    expect(resolvesDifferently(older, newer, 'R9AB')).toBe(false);
  });

  it('is false for a prefix moving between aliases of the same entity', () => {
    const a = parseCountryFile('England: 14: 27: EU: 52.77: 1.47: 0.0: G:\n    G,M;\n', { source: 'a' });
    const b = parseCountryFile('England: 14: 27: EU: 52.77: 1.47: 0.0: G:\n    G,M,M0;\n', { source: 'b' });
    expect(resolvesDifferently(a, b, 'M0ABC')).toBe(false);
  });
});

describe('changedCallFilter', () => {
  const affected = changedCallFilter(diff);

  it('says yes for every call that resolves differently', () => {
    for (const c of ['R9XAC', 'IT9ABC', 'IW9XYZ', 'Z61AB', 'G4XYZ', 'MM0ZET', 'R9XAC/P', 'DL1ABC/IT9', 'IT9/DL1ABC']) {
      if (resolvesDifferently(older, newer, c)) expect(affected(c), c).toBe(true);
    }
    expect(affected('DL1ABC/IT9')).toBe(true);
  });

  it('says no for calls nothing touched (a cheap pre-filter)', () => {
    for (const c of ['DL1ABC', 'G0ABC', 'F5XYZ', 'K1ABC', 'VE3ABC', 'R9AB']) expect(affected(c), c).toBe(false);
  });

  it('is case-insensitive and ignores spaces', () => {
    expect(affected(' r9xac ')).toBe(true);
  });
});
