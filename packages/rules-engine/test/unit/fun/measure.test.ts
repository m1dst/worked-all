/** 026 T007 (research R2, R3): each fun award's per-entrant measure. */
import { describe, expect, it } from 'vitest';
import { distanceKm } from '@sdarc/radio-kit/ham';
import { funContext, measureEntrant } from '../../../src/fun/measure.js';
import { c, input, PLAIN, scrabble } from './helpers.js';

const cc = scrabble();
const ctx = funContext(cc);
const m = (call: string, contacts: ReturnType<typeof c>[]) => measureEntrant(cc, ctx, input(call, contacts));

describe('counting contacts', () => {
  it('counts each contact once, however many boards it scores on', () => {
    // Every Scrabble contact scores on its month and the year: two credits, one contact.
    const r = m('G0TST', [c('K1ABC', '2026-01-10 12:00'), c('DL1ABC', '2026-02-10 12:00')]);
    expect(r.counted).toBe(2);
    expect(r.measures.grinder?.value).toBe(2);
  });

  it('leaves out a contact that gives no credit (outside the contest)', () => {
    const r = m('G0TST', [c('K1ABC', '2026-01-10 12:00'), c('DL1ABC', '2026-12-10 12:00')]);
    expect(r.counted).toBe(1);
  });
});

describe('time measures (UTC)', () => {
  const log = [
    c('K1ABC', '2026-03-01 23:59'),
    c('K1ABD', '2026-03-02 00:01'),
    c('K1ABE', '2026-03-02 04:59'),
    c('K1ABF', '2026-03-02 05:00'),
    c('K1ABG', '2026-03-03 12:00'),
    c('K1ABH', '2026-03-31 12:00'),
    c('K1ABJ', '2026-04-01 12:00'),
    c('K1ABK', '2026-04-02 12:00'),
    c('K1ABL', '2026-04-02 13:00'),
    c('K1ABM', '2026-04-02 14:00'),
  ];
  const r = m('G0TST', log);

  it('Never Off Air counts distinct dates; 23:59 and 00:01 are two', () => {
    expect(r.measures['never-off-air']?.value).toBe(6);
  });

  it('Night Owl counts 00:00–04:59 and not 05:00', () => {
    expect(r.measures['night-owl']?.value).toBe(2);
  });

  it('the Marathon takes the best date, and names it', () => {
    expect(r.measures.marathon).toEqual({ value: 3, detail: { day: '2026-03-02' } });
  });

  it('the Marathon names the earliest of equally good days', () => {
    const t = m('G0TST', [c('K1ABC', '2026-05-09 10:00'), c('K1ABD', '2026-05-02 10:00')]);
    expect(t.measures.marathon?.detail).toEqual({ day: '2026-05-02' });
  });

  it('Iron Streak finds the longest run of days, across a month end', () => {
    // 1, 2, 3 March is 3; 31 March, 1, 2 April is also 3.
    expect(r.measures['iron-streak']?.value).toBe(3);
    const longer = m('G0TST', [c('K1ABC', '2026-03-30 12:00'), ...log]);
    expect(longer.measures['iron-streak']?.value).toBe(4);
  });
});

describe('collections', () => {
  it('Band Hopper and Mode Master count distinct bands and modes (FT8 and FT4 are two)', () => {
    const r = m('G0TST', [
      c('K1ABC', '2026-01-10 12:00', {}, 'G0TST', '20m', 'FT8'),
      c('K1ABD', '2026-01-10 12:01', {}, 'G0TST', '20m', 'FT4'),
      c('K1ABE', '2026-01-10 12:02', {}, 'G0TST', '40m', 'FT8'),
      c('K1ABF', '2026-01-10 12:03', {}, 'G0TST', '2m', 'SSB'),
    ]);
    expect(r.measures['band-hopper']?.value).toBe(3);
    expect(r.measures['mode-master']?.value).toBe(3);
  });

  it('the Globetrotter and Zone Ranger count countries and CQ zones, skipping calls nobody can place', () => {
    const r = m('G0TST', [c('K1ABC', '2026-01-10 12:00'), c('JA1ABC', '2026-01-10 12:01'), c('DL1ABC', '2026-01-10 12:02'), c('ZZ9ZZ', '2026-01-10 12:03')]);
    expect(r.measures.globetrotter?.value).toBe(3);
    expect(r.measures['zone-ranger']?.value).toBe(3);
  });

  it('the Grid Collector counts upper-cased four-character squares', () => {
    const r = m('G0TST', [
      c('K1ABC', '2026-01-10 12:00', { grid: 'FN31pr' }),
      c('K1ABD', '2026-01-10 12:01', { grid: 'FN31' }),
      c('K1ABE', '2026-01-10 12:02', { grid: 'fn42' }),
      c('K1ABF', '2026-01-10 12:03'),
    ]);
    expect(r.measures['grid-collector']?.value).toBe(2);
  });

  it('the Island Hopper counts distinct IOTA references', () => {
    const r = m('G0TST', [
      c('K1ABC', '2026-01-10 12:00', { iota: 'NA-046' }),
      c('K1ABD', '2026-01-10 12:01', { iota: 'NA-046' }),
      c('K1ABE', '2026-01-10 12:02', { iota: 'EU-005' }),
    ]);
    expect(r.measures['island-hopper']?.value).toBe(2);
  });

  it('Club Spirit counts contacts with members, never the entrant themself', () => {
    const r = m('G0TST', [c('M0KYB', '2026-01-10 12:00'), c('G4AND/P', '2026-01-10 12:01'), c('K1ABC', '2026-01-10 12:02'), c('G0TST/M', '2026-01-10 12:03')]);
    expect(r.measures['club-spirit']?.value).toBe(2);
  });
});

describe('distance', () => {
  const near = c('DL1ABC', '2026-01-10 12:00', { grid: 'JO31', myGrid: 'IO91' });
  const far = c('JA1ABC', '2026-01-10 12:01', { grid: 'PM95', myGrid: 'IO91', txPwr: '50' });
  const guess = c('JA1ABD', '2026-01-10 12:02', { myGrid: 'IO91' }); // no far locator: estimated, so left out

  it('the Long Hauler takes the longest two-locator distance, with its country', () => {
    const r = m('G0TST', [near, far, guess]);
    expect(r.measures['long-hauler']?.value).toBe(Math.round(distanceKm('IO91', 'PM95')!));
    expect(r.measures['long-hauler']?.detail?.country).toBe('Japan');
  });

  it('Miles per Watt takes the best km per watt, only where power is logged above 0', () => {
    const qrp = c('DL1ABD', '2026-01-10 12:03', { grid: 'JO31', myGrid: 'IO91', txPwr: '5' });
    const zero = c('DL1ABE', '2026-01-10 12:04', { grid: 'JO31', myGrid: 'IO91', txPwr: '0' });
    const r = m('G0TST', [far, qrp, zero]);
    const best = Math.max(Math.round(distanceKm('IO91', 'PM95')!) / 50, Math.round(distanceKm('IO91', 'JO31')!) / 5);
    expect(r.measures['miles-per-watt']?.value).toBe(Math.round(best));
  });

  it('has no distance measures without two locators', () => {
    const r = m('G0TST', [guess]);
    expect(r.measures['long-hauler']).toBeUndefined();
    expect(r.measures['miles-per-watt']).toBeUndefined();
  });
});

describe('bonuses and letter values', () => {
  // January's revealed treble: Fridays at 17:00 (2026-01-02 is a Friday).
  const treble = c('K1ABC', '2026-01-02 17:05');
  const plain = c('K1ABD', '2026-01-03 12:00');

  it('Wordsmith takes the best single credit, bonus included', () => {
    const r = m('G0TST', [treble, plain]);
    // K1ABC: K5 + 1 + A1 + B3 + C3 = 13, ×3 on the treble.
    expect(r.measures.wordsmith?.value).toBe(39);
  });

  it('Lucky Charm is the share of contacts on a bonus, from 20 contacts', () => {
    const many = Array.from({ length: 19 }, (_, i) => c(`K1A${String.fromCharCode(65 + i)}`, `2026-01-${String(10 + (i % 15)).padStart(2, '0')} 12:00`));
    expect(m('G0TST', [treble, ...many.slice(0, 18)]).measures['lucky-charm']).toBeUndefined();
    expect(m('G0TST', [treble, ...many]).measures['lucky-charm']?.value).toBe(5);
  });

  it('a contest without letter values or bonuses has neither measure', () => {
    const p = scrabble(PLAIN);
    const r = measureEntrant(p, funContext(p), input('G0TST', [treble, plain]));
    expect(r.measures.wordsmith).toBeUndefined();
    expect(r.measures['lucky-charm']).toBeUndefined();
  });
});

describe('the Sniper', () => {
  it('records scoring months and contacts', () => {
    const r = m('G0TST', [c('K1ABC', '2026-01-10 12:00'), c('K1ABD', '2026-01-11 12:00'), c('K1ABE', '2026-03-10 12:00')]);
    expect(r.measures.sniper).toEqual({ value: 3, detail: { periods: 2, periodsAreMonths: true } });
  });

  it('has no measure in a contest without periods', () => {
    const p = scrabble(PLAIN);
    expect(measureEntrant(p, funContext(p), input('G0TST', [c('K1ABC', '2026-01-10 12:00')])).measures.sniper).toBeUndefined();
  });
});
