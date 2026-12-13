/** 029 T022 (US2 scenario 4, data-model.md "Personality"): fixed rules, first match wins. */
import { describe, expect, it } from 'vitest';
import { PERSONALITIES, personalityOf, type MemberYear } from '../../../src/index.js';

/** 100 contacts, all phone, on one band, in one country: the All-Rounder unless a rule matches. */
function m(over: Partial<MemberYear> = {}, groups: Partial<NonNullable<MemberYear['modes']>['groups']> = {}): MemberYear {
  return {
    v: 1,
    callsign: 'G4WRA',
    contacts: 100,
    big: {},
    rhythm: { months: new Array(12).fill(0), top: 1 },
    bands: { top: '20m', count: 1, share: [['20m', 100]] },
    modes: { top: 'SSB', groups: { cw: 0, phone: 0, digital: 0, other: 100, ...groups } },
    world: { countries: 1, continents: ['EU'], allContinents: false, zones: 1, top: [], points: [] },
    personality: { id: 'all-rounder' },
    lines: {},
    ...over,
  };
}
const world = (countries: number) => ({ countries, continents: ['EU'], allContinents: false, zones: 1, top: [], points: [] });
const outdoors = (pota: number) => ({ pota, sota: 0, wwff: 0, iota: 0, satellite: 0 });

describe('personality', () => {
  it('every personality has a name and a kind description', () => {
    expect(PERSONALITIES.map((p) => p.id)).toEqual([
      'dx-hunter',
      'park-hunter',
      'band-hopper',
      'collector',
      'ragchewer',
      'key-pounder',
      'data-whizz',
      'all-rounder',
    ]);
    for (const p of PERSONALITIES) expect(p.description.length).toBeGreaterThan(20);
  });

  it('The DX Hunter: half the contacts outside the home continent and 25 countries', () => {
    expect(personalityOf(m({ world: world(25) }), 50)).toBe('dx-hunter');
    expect(personalityOf(m({ world: world(25) }), 49)).not.toBe('dx-hunter');
    expect(personalityOf(m({ world: world(24) }), 50)).not.toBe('dx-hunter');
  });

  it('The Park Hunter: 20 POTA, SOTA or WWFF references', () => {
    expect(personalityOf(m({ outdoors: outdoors(20) }), 0)).toBe('park-hunter');
    expect(personalityOf(m({ outdoors: { pota: 10, sota: 5, wwff: 5, iota: 9, satellite: 0 } }), 0)).toBe('park-hunter');
    expect(personalityOf(m({ outdoors: { pota: 19, sota: 0, wwff: 0, iota: 9, satellite: 0 } }), 0)).toBe('all-rounder');
  });

  it('The Band Hopper: 6 bands', () => {
    expect(personalityOf(m({ bands: { top: '20m', count: 6, share: [] } }), 0)).toBe('band-hopper');
    expect(personalityOf(m({ bands: { top: '20m', count: 5, share: [] } }), 0)).toBe('all-rounder');
  });

  it('The Collector: 100 squares or 50 countries', () => {
    expect(personalityOf(m({ grids: { count: 100, squares: [] } }), 0)).toBe('collector');
    expect(personalityOf(m({ world: world(50) }), 0)).toBe('collector');
    expect(personalityOf(m({ grids: { count: 99, squares: [] }, world: world(49) }), 0)).toBe('all-rounder');
  });

  it('The Ragchewer: 60% phone and a buddy worked 5 times', () => {
    const buddy = (n: number) => ({ call: 'M0AAA', n, clubMembersWorked: 0 });
    expect(personalityOf(m({ buddy: buddy(5) }, { phone: 60, other: 40 }), 0)).toBe('ragchewer');
    expect(personalityOf(m({ buddy: buddy(4) }, { phone: 60, other: 40 }), 0)).toBe('all-rounder');
    expect(personalityOf(m({ buddy: buddy(5) }, { phone: 59, other: 41 }), 0)).toBe('all-rounder');
  });

  it('The Key Pounder and The Data Whizz: 60% CW or digital', () => {
    expect(personalityOf(m({}, { cw: 60, other: 40 }), 0)).toBe('key-pounder');
    expect(personalityOf(m({}, { cw: 59, other: 41 }), 0)).toBe('all-rounder');
    expect(personalityOf(m({}, { digital: 60, other: 40 }), 0)).toBe('data-whizz');
    expect(personalityOf(m({}, { digital: 59, other: 41 }), 0)).toBe('all-rounder');
  });

  it('rules are taken in order: the first that matches wins', () => {
    const all = m({ world: world(60), outdoors: outdoors(30), bands: { top: '20m', count: 8, share: [] } }, { cw: 100, other: 0 });
    expect(personalityOf(all, 80)).toBe('dx-hunter');
    expect(personalityOf(all, 0)).toBe('park-hunter');
    expect(personalityOf({ ...all, outdoors: outdoors(0) }, 0)).toBe('band-hopper');
  });

  it('the same figures always give the same personality', () => {
    const a = m({ world: world(30) }, { cw: 70, other: 30 });
    expect(personalityOf(a, 10)).toBe(personalityOf(structuredClone(a), 10));
  });
});
