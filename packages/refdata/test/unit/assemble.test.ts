/** 003 T062: the reference snapshot the engine consumes (FR-030). */
import { readFileSync } from 'node:fs';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { describe, expect, it } from 'vitest';
import { assembleRefData } from '../../src/assemble.js';
import { shippedSnapshot } from '../../src/shipped.js';

const table = parseCountryFile(readFileSync(new URL('../fixtures/cty-older.dat', import.meta.url), 'utf8'), { source: 't' });

describe('assembleRefData', () => {
  it('keys lists by name and keeps every version', () => {
    const members = { name: 'members', version: 'members@37', entries: [{ value: 'G0AAA', validFrom: 0 }] };
    const r = assembleRefData({ countryTable: table, countryVersion: '2026-11-30', lists: [members, shippedSnapshot('uk-ei-squares')] });
    expect(r.countryVersion).toBe('2026-11-30');
    expect(r.countryTable).toBe(table);
    expect(Object.keys(r.lists).sort()).toEqual(['members', 'uk-ei-squares']);
    expect(r.lists.members!.version).toBe('members@37');
    expect(r.lists['uk-ei-squares']!.version).toBe('uk-ei-squares@1');
  });

  it('refuses the same list twice', () => {
    const l = { name: 'members', version: 'members@1', entries: [] };
    expect(() => assembleRefData({ countryTable: table, countryVersion: 'x', lists: [l, l] })).toThrow(expect.objectContaining({ code: 'REFDATA_INVALID' }));
  });
});
