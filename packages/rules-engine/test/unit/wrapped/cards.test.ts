/**
 * 029 T021 (US2, SC-001): each card's figures against counts worked by hand from small logs.
 * Countries come from the engine's test country file: F France (EU, zone 14), DL Germany (EU, 14),
 * JA Japan (AS, 25), K United States (NA, 5), P2 Papua New Guinea (OC, 28), EA8 Canary Islands
 * (AF, 33), PY Brazil (SA, 11).
 */
import { describe, expect, it } from 'vitest';
import { distanceKm, locatorCentre } from '@sdarc/radio-kit/ham';
import { MAX_SQUARES } from '../../../src/index.js';
import { c, figures, other } from './helpers.js';

const km = (a: string, b: string) => Math.round(distanceKm(locatorCentre(a)!, locatorCentre(b)!)!);

describe('Around the world', () => {
  it('counts countries, continents and zones, and the top countries by contacts then name', () => {
    const m = figures([
      c('F5AAA', '2026-02-01 10:00'),
      c('F5BBB', '2026-02-01 10:05'),
      c('F5CCC', '2026-02-01 10:10'),
      c('DL1AAA', '2026-02-01 11:00'),
      c('DL1BBB', '2026-02-01 11:05'),
      c('JA1AAA', '2026-02-02 08:00'),
      c('JA1BBB', '2026-02-02 08:05'),
      c('W1AW', '2026-02-03 20:00'),
      c('P29AAA', '2026-02-04 07:00'),
      c('EA8AAA', '2026-02-05 16:00'),
    ]);
    expect(m.world!.countries).toBe(6);
    expect(m.world!.continents).toEqual(['AF', 'AS', 'EU', 'NA', 'OC']);
    expect(m.world!.allContinents).toBe(false);
    expect(m.world!.zones).toBe(5); // 14 (F, DL), 25, 5, 28, 33
    // 3 France; 2 each for Germany and Japan (Germany first by name); then 1 each by name.
    expect(m.world!.top.map((t) => [t.name, t.n])).toEqual([
      ['France', 3],
      ['Germany', 2],
      ['Japan', 2],
      ['Canary Islands', 1],
      ['Papua New Guinea', 1],
    ]);
    expect(m.world!.top[0]!.flag).toBeTruthy();
    for (const [, lat, lon] of m.world!.points) {
      expect(Number.isInteger(lat)).toBe(true);
      expect(Number.isInteger(lon)).toBe(true);
    }
    expect(m.world!.points).toHaveLength(6);
  });

  it('the all-continents badge needs Africa, Asia, Europe, North and South America and Oceania', () => {
    const six = ['F5AAA', 'JA1AAA', 'W1AW', 'P29AAA', 'EA8AAA', 'PY2AAA'].map((call, i) => c(call, `2026-03-0${i + 1} 12:00`));
    expect(figures(six).world!.allContinents).toBe(true);
    expect(figures(six.slice(0, 5)).world!.allContinents).toBe(false);
  });

  it('is left out when no contact has a country', () => {
    // Australia isn't in the test country file: no contact has a country.
    expect(figures([c('VK2AAA', '2026-03-01 12:00')]).world).toBeUndefined();
  });
});

describe('New for you', () => {
  const now = [c('F5AAA', '2026-04-01 12:00', '20m', 'SSB', { grid: 'JN18' }), c('JA1AAA', '2026-04-02 12:00', '20m', 'SSB', { grid: 'PM95' })];

  it('countries, zones and squares never worked before', () => {
    const m = figures(now, { earlier: [c('DL1AAA', '2025-04-01 12:00', '20m', 'SSB', { grid: 'JN18' })] });
    // France is new (Germany was the earlier one), Japan too; zone 14 isn't new, 25 is; JN18 isn't new, PM95 is.
    expect(m.newForYou).toEqual({ countries: ['F', 'JA'], zones: [25], grids: 1 });
  });

  it('is left out when the member has no earlier contacts', () => {
    expect(figures(now).newForYou).toBeUndefined();
  });
});

describe('Furthest contact', () => {
  const at = (call: string, t: string, grid: string, extra: Record<string, string> = {}) => c(call, t, '20m', 'SSB', { grid, myGrid: 'IO91', ...extra });

  it('uses exact distances from both locators only, the earliest on a tie', () => {
    const m = figures([
      at('F5AAA', '2026-05-01 12:00', 'JN18'),
      at('P29AAA', '2026-05-02 12:00', 'QI30'),
      at('P29BBB', '2026-05-03 12:00', 'QI30'),
      c('PY2AAA', '2026-05-04 12:00'), // no locators: no distance
    ]);
    expect(m.furthest).toEqual({ km: km('IO91', 'QI30'), call: 'P29AAA', band: '20m', prefix: 'P2' });
  });

  it('best kilometres per watt from a positive power', () => {
    const m = figures([
      at('F5AAA', '2026-05-01 12:00', 'JN18', { txPwr: '5' }),
      at('P29AAA', '2026-05-02 12:00', 'QI30', { txPwr: '400' }),
      at('DL1AAA', '2026-05-03 12:00', 'JO62', { txPwr: '0' }),
    ]);
    expect(m.furthest!.kmPerWatt).toBe(Math.max(Math.round(km('IO91', 'JN18') / 5), Math.round(km('IO91', 'QI30') / 400)));
  });

  it('is left out without a contact that has both locators', () => {
    expect(figures([c('F5AAA', '2026-05-01 12:00', '20m', 'SSB', { grid: 'JN18' })]).furthest).toBeUndefined();
  });
});

describe('Rarest catch', () => {
  const mine = [c('F5AAA', '2026-06-01 12:00'), c('JA1AAA', '2026-06-02 12:00'), c('W1AW', '2026-06-03 12:00')];

  it('the country fewest compared members worked, with how many', () => {
    const m = figures(mine, { others: [other(2, 50, ['F', 'K', 'JA']), other(3, 40, ['F', 'K']), other(4, 30, ['F'])] });
    // France: 4 members (with me), United States: 3, Japan: 2.
    expect(m.rarest).toMatchObject({ prefix: 'JA', name: 'Japan', members: 2 });
  });

  it("no one else worked it: 'members' is left out", () => {
    const m = figures(mine, { others: [other(2, 50, ['F', 'K'])] });
    expect(m.rarest).toMatchObject({ prefix: 'JA' });
    expect(m.rarest!.members).toBeUndefined();
  });

  it("members who chose 'none' don't count", () => {
    const m = figures(mine, { others: [other(2, 50, ['F', 'K', 'JA'], 'none'), other(3, 40, ['F', 'K'])] });
    expect(m.rarest!.prefix).toBe('JA');
    expect(m.rarest!.members).toBeUndefined();
  });
});

describe('QSO buddy', () => {
  it('the callsign worked most (at least twice), first alphabetically on a tie, and club members worked', () => {
    const m = figures(
      [
        c('M0BBB', '2026-07-01 12:00'),
        c('M0BBB', '2026-07-02 12:00'),
        c('M0AAA', '2026-07-03 12:00'),
        c('M0AAA', '2026-07-04 12:00'),
        c('G4XB', '2026-07-05 12:00'),
      ],
      { clubCalls: ['G4XB', 'M0AAA', 'G4WRA'] },
    );
    expect(m.buddy).toEqual({ call: 'M0AAA', n: 2, clubMembersWorked: 2 });
  });

  it('is left out when no callsign was worked twice', () => {
    expect(figures([c('M0AAA', '2026-07-01 12:00'), c('M0BBB', '2026-07-02 12:00')]).buddy).toBeUndefined();
  });
});

describe('Grid squares', () => {
  it('distinct 4-character squares, sorted, listing at most 100', () => {
    const m = figures([
      c('F5AAA', '2026-08-01 12:00', '20m', 'SSB', { grid: 'jn18eu' }),
      c('F5BBB', '2026-08-02 12:00', '20m', 'SSB', { grid: 'JN18' }),
      c('G0AAA', '2026-08-03 12:00', '20m', 'SSB', { grid: 'IO91' }),
    ]);
    expect(m.grids).toEqual({ count: 2, squares: ['IO91', 'JN18'] });
    const many = Array.from({ length: 120 }, (_, i) =>
      c(`G0A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, '2026-08-04 12:00', '20m', 'SSB', {
        grid: `${'ABCDEFGHIJKLMNOPQR'[i % 18]}${'ABCDEFGHIJKLMNOPQR'[Math.floor(i / 18)]}00`,
      }),
    );
    const g = figures(many).grids!;
    expect(g.count).toBe(120);
    expect(g.squares).toHaveLength(MAX_SQUARES);
  });
});

describe('Out and about', () => {
  it('distinct references by kind, and satellite contacts by propagation mode or satellite name', () => {
    const m = figures([
      c('G0AAA', '2026-09-01 12:00', '20m', 'SSB', { potaRef: 'GB-0001' }),
      c('G0BBB', '2026-09-01 12:10', '20m', 'SSB', { potaRef: 'gb-0001, GB-0002' }),
      c('G0CCC', '2026-09-01 12:20', '20m', 'SSB', { sotaRef: 'G/LD-001' }),
      c('G0DDD', '2026-09-01 12:30', '20m', 'SSB', { wwffRef: 'GFF-0001' }),
      c('G0EEE', '2026-09-01 12:40', '20m', 'SSB', { iota: 'EU-005' }),
      c('G0FFF', '2026-09-01 12:50', '2m', 'FM', { propMode: 'sat' }),
      c('G0GGG', '2026-09-01 13:00', '2m', 'FM', { satName: 'SO-50' }),
    ]);
    // The first reference of a list counts, case ignored: GB-0001 only.
    expect(m.outdoors).toEqual({ pota: 1, sota: 1, wwff: 1, iota: 1, satellite: 2 });
  });

  it('is left out when all are zero', () => {
    expect(figures([c('G0AAA', '2026-09-01 12:00')]).outdoors).toBeUndefined();
  });
});

describe('Your schemes', () => {
  it('passes the finalised schemes through, and is left out without any', () => {
    const s = [{ contest: 'scrabble-2026', title: 'Scrabble 2026', place: 2, award: 'Runner-up', fun: ['Night Owl'], certificates: 2 }];
    expect(figures([c('G0AAA', '2026-09-01 12:00')], { schemes: s }).schemes).toEqual(s);
    expect(figures([c('G0AAA', '2026-09-01 12:00')]).schemes).toBeUndefined();
  });
});
