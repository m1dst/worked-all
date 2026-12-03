/** 010 T018: the reference data a draft is scored with, and typed playground members (FR-009). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, PRINCIPAL } from '../test-api.js';
import { loadRefData, resetRefDataCache, typedList } from './refdata.js';

afterEach(() => {
  vi.unstubAllGlobals();
  resetRefDataCache();
});

const META = {
  local: false,
  country: { version: 'VER20261130' },
  lists: [
    { name: 'members', version: 'members@41' },
    { name: 'invited', version: 'invited@7' },
    { name: 'uk-ei-squares', version: 'uk-ei-squares@1' },
  ],
  contests: [{ id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open' }],
};
const TABLE = { format: 1 };

describe('loadRefData', () => {
  it('signed out: the country table at the site’s version, shipped lists, synced lists unavailable', async () => {
    const { calls } = fakeApi({
      'GET /playground': () => ({ json: META }),
      'GET /refdata/country/VER20261130': () => ({ json: { version: 'VER20261130', table: TABLE } }),
      'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    });
    const r = await loadRefData();
    expect(r.countryVersion).toBe('VER20261130');
    expect(r.countryTable).toEqual(TABLE);
    expect(r.unavailable).toEqual(['invited', 'members']);
    expect(r.lists.map((l) => l.name)).toEqual([]);
    expect(r.contests).toEqual(META.contests);
    expect(calls.map((c) => c.path)).not.toContain('/refdata/lists/members/41');
  });

  it('signed in: the synced lists are fetched', async () => {
    const { calls } = fakeApi({
      'GET /playground': () => ({ json: META }),
      'GET /refdata/country/VER20261130': () => ({ json: { version: 'VER20261130', table: TABLE } }),
      'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
      'GET /refdata/lists/members/41': () => ({ json: { name: 'members', version: 'members@41', entries: [{ value: 'G0TST' }] } }),
      'GET /refdata/lists/invited/7': () => ({ json: { name: 'invited', version: 'invited@7', entries: [] } }),
    });
    const r = await loadRefData();
    expect(r.unavailable).toEqual([]);
    expect(r.lists.map((l) => l.version).sort()).toEqual(['invited@7', 'members@41']);
    expect(calls.filter((c) => c.path.startsWith('/refdata/lists')).length).toBe(2);
  });

  it('locally, synced lists are always typed', async () => {
    fakeApi({
      'GET /playground': () => ({ json: { ...META, local: true, synthetic: true, lists: [{ name: 'uk-ei-squares', version: 'uk-ei-squares@1' }] } }),
      'GET /refdata/country/VER20261130': () => ({ json: { version: 'VER20261130', table: TABLE } }),
    });
    const r = await loadRefData();
    expect(r.local).toBe(true);
    expect(r.synthetic).toBe(true);
    expect(r.unavailable).toEqual(['invited', 'members']);
  });

  it('keeps the version it started with until reloaded (spec edge case)', async () => {
    let version = 'VER20261130';
    fakeApi({
      'GET /playground': () => ({ json: { ...META, country: { version } } }),
      'GET /refdata/country/VER20261130': () => ({ json: { version: 'VER20261130', table: TABLE } }),
      'GET /refdata/country/VER20270101': () => ({ json: { version: 'VER20270101', table: { format: 2 } } }),
      'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    });
    const first = await loadRefData();
    version = 'VER20270101';
    const second = await loadRefData();
    expect(second.countryVersion).toBe(first.countryVersion);
  });
});

describe('typedList', () => {
  it('parses CALL or CALL GROUP lines into a snapshot, reporting bad lines', () => {
    const r = typedList('members', 'g0tst\nM0KYB SWINDON\n\nnot a call!\n');
    expect(r.list).toEqual({ name: 'members', version: 'members@typed', entries: [{ value: 'G0TST' }, { value: 'M0KYB', group: 'SWINDON' }] });
    expect(r.errors).toEqual([{ line: 4, text: 'not a call!' }]);
  });
});
