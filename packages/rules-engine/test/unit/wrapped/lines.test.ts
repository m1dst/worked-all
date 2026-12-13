/** 029 T022 (US2 scenario 5, FR-002a): each playful line at its smallest qualifying figures. */
import { describe, expect, it } from 'vitest';
import { linesFor, type MemberYear } from '../../../src/index.js';
import { PERIOD } from './helpers.js';

const HOURS = (PERIOD.to - PERIOD.from) / 3600; // 8016 in the 2026 edition (1 January to 30 November)
const months = (top: number, n: number) => Object.assign(new Array<number>(12).fill(0), { [top - 1]: n });
const base = (contacts: number, over: Partial<MemberYear> = {}): MemberYear => ({
  v: 1,
  callsign: 'G4WRA',
  contacts,
  big: {},
  rhythm: { months: months(3, contacts), top: 3 },
  personality: { id: 'all-rounder' },
  lines: {},
  ...over,
});
const line = (m: MemberYear, card: string) => linesFor(m, PERIOD)[card];
const groups = (g: Partial<{ cw: number; phone: number; digital: number; other: number }>) => ({
  top: 'SSB',
  groups: { cw: 0, phone: 0, digital: 0, other: 0, ...g },
});
const world = (countries: number, allContinents = false) => ({ countries, continents: [], allContinents, zones: 1, top: [], points: [] });

describe('playful lines', () => {
  it('the big number', () => {
    expect(line(base(HOURS), 'big')).toBe("That's more than one an hour, all year.");
    expect(line(base(365), 'big')).toBe(`That's one every ${Math.round(HOURS / 365)} hours.`);
    expect(line(base(364), 'big')).toBe('Every one of them counted.');
  });

  it('your rhythm names the busiest month', () => {
    expect(line(base(1), 'rhythm')).toBe('March was your busiest month, with 1 contact.');
    expect(line(base(1234), 'rhythm')).toBe('March was your busiest month, with 1,234 contacts.');
  });

  it('bands', () => {
    expect(line(base(10, { bands: { top: '20m', count: 6, share: [] } }), 'bands')).toBe('A real band hopper: 6 bands.');
    expect(line(base(10, { bands: { top: '40m', count: 1, share: [] } }), 'bands')).toBe('All on 40m. Loyal!');
    expect(line(base(10, { bands: { top: '20m', count: 2, share: [] } }), 'bands')).toBe('20m was your favourite band.');
  });

  it('modes: more than half in a group', () => {
    expect(line(base(10, { modes: groups({ cw: 6, phone: 4 }) }), 'modes')).toBe('Dit-dah! Over half your contacts were in CW.');
    expect(line(base(10, { modes: groups({ digital: 6, phone: 4 }) }), 'modes')).toBe('The computers did the talking: mostly digital.');
    expect(line(base(10, { modes: groups({ phone: 6, cw: 4 }) }), 'modes')).toBe('You let your voice do the work.');
    expect(line(base(10, { modes: groups({ phone: 5, cw: 5 }) }), 'modes')).toBe('A bit of everything.');
  });

  it('around the world', () => {
    expect(line(base(10, { world: world(6, true) }), 'world')).toBe('Every continent. The whole world heard you.');
    expect(line(base(10, { world: world(50) }), 'world')).toBe('50 countries. No passport needed.');
    expect(line(base(10, { world: world(1) }), 'world')).toBe('One country, and every contact a good one.');
    expect(line(base(10, { world: world(2) }), 'world')).toBe('2 countries, all from your radio.');
  });

  it('new for you, furthest, rarest, buddy, squares, outdoors and schemes', () => {
    expect(line(base(10, { newForYou: { countries: ['F'], zones: [], grids: 0 } }), 'newForYou')).toBe("1 country you'd never worked before on the site.");
    expect(line(base(10, { newForYou: { countries: [], zones: [14], grids: 0 } }), 'newForYou')).toBe('New places for your log.');
    expect(line(base(10, { furthest: { km: 401, call: 'F5AAA', band: '20m' } }), 'furthest')).toBe("That's 1% of the way round the world.");
    expect(line(base(10, { furthest: { km: 200, call: 'F5AAA', band: '20m' } }), 'furthest')).toBe('Every kilometre counts.');
    expect(line(base(10, { rarest: { prefix: 'JA', name: 'Japan', flag: 'jp', members: 2 } }), 'rarest')).toBe('Only 2 club members worked it.');
    expect(line(base(10, { rarest: { prefix: 'JA', name: 'Japan', flag: 'jp' } }), 'rarest')).toBe('No one else in the club worked it this year.');
    expect(line(base(10, { buddy: { call: 'M0AAA', n: 2, clubMembersWorked: 0 } }), 'buddy')).toBe('You worked M0AAA 2 times. Old friends!');
    expect(line(base(10, { grids: { count: 1, squares: ['IO91'] } }), 'grids')).toBe('One square, well worked.');
    expect(line(base(10, { grids: { count: 2, squares: [] } }), 'grids')).toBe('2 squares on the map.');
    expect(line(base(10, { outdoors: { pota: 0, sota: 0, wwff: 0, iota: 0, satellite: 1 } }), 'outdoors')).toBe('Out and about, and up into space.');
    expect(line(base(10, { outdoors: { pota: 1, sota: 0, wwff: 0, iota: 0, satellite: 0 } }), 'outdoors')).toBe('Out and about, on the air.');
    expect(line(base(10, { schemes: [] }), 'schemes')).toBe('Well played.');
  });

  it('never speaks of days on air, streaks or quiet months (FR-002a)', () => {
    const everything = base(HOURS, {
      bands: { top: '20m', count: 6, share: [] },
      modes: groups({ cw: 9000 }),
      world: world(60, true),
      newForYou: { countries: ['F'], zones: [], grids: 0 },
      furthest: { km: 20000, call: 'P29AAA', band: '20m' },
      rarest: { prefix: 'JA', name: 'Japan', flag: 'jp' },
      buddy: { call: 'M0AAA', n: 9, clubMembersWorked: 1 },
      grids: { count: 1, squares: [] },
      outdoors: { pota: 1, sota: 0, wwff: 0, iota: 0, satellite: 1 },
      schemes: [],
    });
    for (const text of Object.values(linesFor(everything, PERIOD))) expect(text).not.toMatch(/\bdays?\b|streak|quiet/i);
  });
});
