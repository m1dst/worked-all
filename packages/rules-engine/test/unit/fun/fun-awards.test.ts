/** 026 T008 (research R3, R4): ranking, ties, runners-up, "not given" and determinism. */
import { describe, expect, it } from 'vitest';
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { FUN_KIND_IDS, funAwards, type FunKindResult } from '../../../src/index.js';
import { c, input, PLAIN, scrabble } from './helpers.js';

const cc = scrabble();
const kind = (rs: FunKindResult[], id: string) => rs.find((r) => r.kind === id)!;

/** n contacts on n different January days at noon. */
const days = (n: number, station: string, extra: Parameters<typeof c>[2] = {}) =>
  Array.from({ length: n }, (_, i) =>
    c(`K1A${String.fromCharCode(65 + (i % 26))}${i >= 26 ? 'X' : ''}`, `2026-01-${String(3 + i).padStart(2, '0')} 12:00`, extra, station),
  );

describe('funAwards: ranking and ties', () => {
  const g0 = input('G0TST', days(5, 'G0TST'), 1);
  const m0 = input('M0KYB', days(5, 'M0KYB'), 2);
  const g4 = input('G4AND', days(3, 'G4AND'), 3);
  const rs = funAwards(cc, [g4, m0, g0], FUN_KIND_IDS);

  it('equal measures are joint winners, by callsign; the next value is the runner-up', () => {
    const g = kind(rs, 'grinder');
    expect(g.given).toBe(true);
    if (!g.given) return;
    expect(g.winners.map((w) => [w.callsign, w.measure, w.figure])).toEqual([
      ['G0TST', 5, '5 QSOs'],
      ['M0KYB', 5, '5 QSOs'],
    ]);
    expect(g.runnersUp).toEqual([{ callsign: 'G4AND', measure: 3 }]);
  });

  it('the Sniper compares only those with the most scoring periods, and the fewest contacts wins', () => {
    const one = input('G0TST', [c('K1ABC', '2026-01-10 12:00'), c('K1ABD', '2026-02-10 12:00')], 1);
    const many = input('M0KYB', [...days(4, 'M0KYB'), c('K1ABE', '2026-02-10 12:00', {}, 'M0KYB')], 2);
    const single = input('G4AND', [c('K1ABC', '2026-01-10 12:00', {}, 'G4AND')], 3);
    const s = kind(funAwards(cc, [one, many, single], ['sniper']), 'sniper');
    expect(s.given && s.winners.map((w) => [w.callsign, w.figure])).toEqual([['G0TST', '2 scoring months from just 2 QSOs']]);
    expect(s.given && s.runnersUp).toEqual([{ callsign: 'M0KYB', measure: 5 }]);
  });

  it('compares rounded values, so distances a few hundred metres apart tie', () => {
    // Both squares give the same whole-kilometre distance from the same home square.
    const a = input('G0TST', [c('ZL4ABC', '2026-01-10 12:00', { grid: 'RE54', myGrid: 'IO91' })], 1);
    const b = input('M0KYB', [c('ZL4ABD', '2026-01-10 12:00', { grid: 'RE54', myGrid: 'IO91' }, 'M0KYB')], 2);
    const l = kind(funAwards(cc, [a, b], ['long-hauler']), 'long-hauler');
    expect(l.given && l.winners.map((w) => w.callsign)).toEqual(['G0TST', 'M0KYB']);
  });
});

describe('funAwards: not given', () => {
  it('names the reason when the data is missing', () => {
    const rs = funAwards(cc, [input('G0TST', days(3, 'G0TST'), 1)], FUN_KIND_IDS);
    expect(kind(rs, 'island-hopper')).toEqual({ kind: 'island-hopper', label: 'ISLAND HOPPER', given: false, reason: 'no contact carries an IOTA reference' });
    expect(kind(rs, 'long-hauler')).toMatchObject({ given: false, reason: 'no contact has a distance from two locators' });
    expect(kind(rs, 'miles-per-watt')).toMatchObject({ given: false, reason: 'no contact has both a distance from two locators and a transmit power' });
    expect(kind(rs, 'grid-collector')).toMatchObject({ given: false, reason: 'no contact has a locator' });
    expect(kind(rs, 'lucky-charm')).toMatchObject({ given: false, reason: 'nobody has 20 or more contacts' });
  });

  it('names the reason when the contest lacks what a kind needs', () => {
    const plain = scrabble(PLAIN, null);
    const rs = funAwards(plain, [input('G0TST', days(25, 'G0TST'), 1)], FUN_KIND_IDS);
    expect(kind(rs, 'sniper')).toMatchObject({ given: false, reason: 'the contest has no scoring periods' });
    expect(kind(rs, 'lucky-charm')).toMatchObject({ given: false, reason: 'the contest has no bonuses' });
    expect(kind(rs, 'wordsmith')).toMatchObject({ given: false, reason: 'no board scores contacts by letter values' });
    expect(kind(rs, 'club-spirit')).toMatchObject({ given: false, reason: 'the contest has no members list' });
  });

  it('is not given when every measure is 0', () => {
    const rs = funAwards(cc, [input('G0TST', days(3, 'G0TST'), 1)], ['night-owl', 'club-spirit']);
    expect(kind(rs, 'night-owl')).toMatchObject({ given: false, reason: 'nobody qualifies' });
    expect(kind(rs, 'club-spirit')).toMatchObject({ given: false, reason: 'nobody qualifies' });
  });

  it('is not given with no entrants', () => {
    expect(kind(funAwards(cc, [], ['grinder']), 'grinder')).toMatchObject({ given: false, reason: 'nobody qualifies' });
  });
});

describe('funAwards: kinds and determinism', () => {
  it('returns only the kinds asked for, in the list order', () => {
    const rs = funAwards(cc, [input('G0TST', days(3, 'G0TST'), 1)], ['wordsmith', 'grinder']);
    expect(rs.map((r) => r.kind)).toEqual(['grinder', 'wordsmith']);
  });

  it('gives byte-identical output whatever the input order', () => {
    const logs = [
      input('G0TST', days(5, 'G0TST', { grid: 'FN31', myGrid: 'IO91', txPwr: '10' }), 1),
      input('M0KYB', days(7, 'M0KYB'), 2),
      input('G4AND', days(3, 'G4AND', { iota: 'EU-005' }), 3),
    ];
    const a = canonicalJson(funAwards(cc, logs, FUN_KIND_IDS));
    const shuffled = [logs[2]!, logs[0]!, logs[1]!].map((e) => ({ ...e, contacts: [...e.contacts].reverse() }));
    expect(canonicalJson(funAwards(cc, shuffled, FUN_KIND_IDS))).toBe(a);
  });
});
