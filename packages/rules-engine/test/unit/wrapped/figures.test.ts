/** 029 T009 (data-model.md "Rules"): the core figures, determinism and the row-size limit. */
import { describe, expect, it } from 'vitest';
import { c, figures } from './helpers.js';

describe('Year on the Air: core figures', () => {
  it('counts contacts and gives the short version under 10', () => {
    const few = figures([c('DL1TST', '2026-03-01 10:00'), c('F4TST', '2026-03-02 10:00')]);
    expect(few.contacts).toBe(2);
    expect(few.short).toBe(true);
    const many = figures(Array.from({ length: 10 }, (_, i) => c('DL1TST', `2026-03-${String(i + 1).padStart(2, '0')} 10:00`)));
    expect(many.short).toBeUndefined();
  });

  it('counts contacts per month, and the busiest month is the earliest on a tie', () => {
    const m = figures([c('DL1TST', '2026-02-01 10:00'), c('F4TST', '2026-02-02 10:00'), c('DL1TST', '2026-05-01 10:00'), c('F4TST', '2026-05-09 10:00')]);
    expect(m.rhythm.months).toEqual([0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(m.rhythm.top).toBe(2);
  });

  it('bands: count, share in band order, and the top band is the first in band order on a tie', () => {
    const m = figures([c('DL1TST', '2026-03-01 10:00', '40m'), c('F4TST', '2026-03-01 11:00', '20m'), c('F4TST', '2026-03-01 12:00', '2m')]);
    expect(m.bands).toEqual({
      top: '40m',
      count: 3,
      share: [
        ['40m', 1],
        ['20m', 1],
        ['2m', 1],
      ],
    });
  });

  it('modes: top mode (alphabetical on a tie) and the CW, phone and digital split', () => {
    const m = figures([
      c('DL1TST', '2026-03-01 10:00', '20m', 'FT8'),
      c('F4TST', '2026-03-01 11:00', '20m', 'CW'),
      c('EI4TST', '2026-03-01 12:00', '20m', 'SSB'),
      c('EI4TST', '2026-03-01 13:00', '20m', 'FT8'),
    ]);
    expect(m.modes).toEqual({ top: 'FT8', groups: { cw: 1, phone: 1, digital: 2, other: 0 } });
  });

  it('new bands and modes only when the member has earlier contacts', () => {
    const now = [c('DL1TST', '2026-03-01 10:00', '6m', 'CW')];
    expect(figures(now).bands!.newBands).toBeUndefined();
    const m = figures(now, { earlier: [c('DL1TST', '2025-03-01 10:00', '20m', 'SSB')] });
    expect(m.bands!.newBands).toEqual(['6m']);
    expect(m.modes!.newModes).toEqual(['CW']);
  });

  it('change on last year: contacts in the same period a year earlier, absent when there were none', () => {
    const now = [c('DL1TST', '2026-03-01 10:00')];
    expect(figures(now, { earlier: [c('DL1TST', '2024-03-01 10:00')] }).big.lastYear).toBeUndefined();
    expect(figures(now, { earlier: [c('DL1TST', '2025-03-01 10:00'), c('F4TST', '2025-11-30 10:00'), c('F4TST', '2025-12-15 10:00')] }).big.lastYear).toBe(2);
  });

  it('is deterministic: the same contacts in any order give byte-identical JSON', () => {
    const log = Array.from({ length: 40 }, (_, i) =>
      c(
        ['DL1TST', 'F4TST', 'EI4TST', 'JA1TST', 'K1TST'][i % 5]!,
        `2026-0${1 + (i % 9)}-1${i % 9} 1${i % 10}:00`,
        ['20m', '40m', '15m'][i % 3]!,
        ['SSB', 'CW', 'FT8'][i % 3]!,
        {
          grid: 'JO62',
          myGrid: 'IO91',
        },
      ),
    );
    const a = JSON.stringify(figures(log));
    const shuffled = [...log].reverse().sort((x, y) => (x.fingerprint < y.fingerprint ? 1 : -1));
    expect(JSON.stringify(figures(shuffled))).toBe(a);
  });

  it('stays under the 8 KB row limit for a very busy member', () => {
    const squares: string[] = [];
    for (const a of 'ABCDEFGHIJKLMNOPQR')
      for (const b of 'ABCDEFGHIJKLMNOPQR') for (const d of '0123456789') if (squares.length < 500) squares.push(`${a}${b}${d}5`);
    const log = squares.map((g, i) =>
      c(['DL1TST', 'F4TST', 'EI4TST', 'JA1TST', 'K1TST', 'VE1TST', 'PY1TST', 'P29TST'][i % 8]!, '2026-04-01 10:00', '20m', 'FT8', {
        grid: g,
        myGrid: 'IO91',
        potaRef: `K-${i}`,
        txPwr: '100',
      }),
    );
    const json = JSON.stringify(figures(log));
    expect(json.length).toBeLessThan(8192);
  });
});
