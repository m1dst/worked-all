/** 034 (research R2–R5): a period's detail from its winning credits, and a bonus's size from its label. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { bonusFactor, detailFor, periodDetail } from '../../src/score/period-detail.js';
import type { Contest } from '../../src/schema/types.js';
import type { CandidateCredit } from '../../src/types.js';

const MULTIPLIERS = [
  { times: 3, label: 'January: Friday at five' },
  { times: 2, label: 'January: Nine o’clock' },
];

let n = 0;
const credit = (points: number, over: Partial<CandidateCredit> = {}): CandidateCredit => ({
  board: 'jan',
  key: `k${++n}`,
  qsoAt: 1_000 + n,
  fingerprint: `f${n}`,
  call: `AT${n}TST`,
  points,
  dims: {},
  ...over,
});

describe('bonusFactor', () => {
  it('is the multiplier named by a public label', () => {
    expect(bonusFactor('January: Friday at five', MULTIPLIERS, false)).toBe(3);
    expect(bonusFactor('January: Nine o’clock', MULTIPLIERS, false)).toBe(2);
  });

  it('multiplies the parts of a stacked label, whatever the case of their first letter', () => {
    expect(bonusFactor('January: Friday at five + january: Nine o’clock', MULTIPLIERS, true)).toBe(6);
    expect(bonusFactor('January: Friday at five + secret bonus ×2', MULTIPLIERS, true)).toBe(6);
  });

  it('reads the size of a neutral secret label', () => {
    expect(bonusFactor('Secret bonus ×3', MULTIPLIERS, false)).toBe(3);
  });

  it('is 1 for no label or one the rules no longer have', () => {
    expect(bonusFactor(undefined, MULTIPLIERS, false)).toBe(1);
    expect(bonusFactor('Renamed bonus', MULTIPLIERS, false)).toBe(1);
  });
});

describe('periodDetail', () => {
  const opts = { multipliers: MULTIPLIERS, stack: false, sizes: [2, 3] };

  it('counts the counted contacts and each bonus size, keeping zeros', () => {
    const d = periodDetail(
      [credit(10), credit(20, { multiplierLabel: 'January: Nine o’clock' }), credit(30, { multiplierLabel: 'January: Nine o’clock' })],
      opts,
    );
    expect(d.contacts).toBe(3);
    expect(d.bonuses).toEqual({ '2': 2, '3': 0 });
  });

  it('leaves bonus credits (keys starting "#") out of the contacts', () => {
    expect(periodDetail([credit(10), credit(50, { key: '#set' })], opts).contacts).toBe(1);
  });

  it('adds a stacked size that occurs', () => {
    const d = periodDetail([credit(60, { multiplierLabel: 'January: Friday at five + January: Nine o’clock' })], { ...opts, stack: true });
    expect(d.bonuses).toEqual({ '2': 0, '3': 0, '6': 1 });
  });

  it('picks the most points as the best contact, ties going to the earliest, then the smaller fingerprint', () => {
    const a = credit(42, { qsoAt: 500, fingerprint: 'b', call: 'AT3WWA', multiplierLabel: 'January: Friday at five' });
    const b = credit(42, { qsoAt: 500, fingerprint: 'a', call: 'G4TST' });
    const c = credit(42, { qsoAt: 400, fingerprint: 'z', call: 'M0TST' });
    expect(periodDetail([a, b], opts).best).toEqual({ call: 'G4TST', points: 42, times: 1 });
    expect(periodDetail([a, b, c, credit(41)], opts).best).toEqual({ call: 'M0TST', points: 42, times: 1 });
    expect(periodDetail([a, credit(5)], opts).best).toEqual({ call: 'AT3WWA', points: 42, times: 3, label: 'January: Friday at five' });
  });

  it('keeps nothing else of a contact (FR-004)', () => {
    const d = periodDetail([credit(9, { dims: { band: '20m', mode: 'CW', date: '2026-01-02' }, bucket: 'x' })], opts);
    expect(Object.keys(d.best!).sort()).toEqual(['call', 'points', 'times']);
  });

  it('has no best contact without contacts', () => {
    expect(periodDetail([], opts)).toEqual({ contacts: 0, bonuses: { '2': 0, '3': 0 } });
  });

  it('stays well under the stored limit with many sizes', () => {
    const many = { ...opts, sizes: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20] };
    const d = periodDetail([credit(1_000_000, { call: 'VK0/AT3WWA/MM', multiplierLabel: 'January: Friday at five' })], many);
    expect(JSON.stringify(d).length).toBeLessThan(2048);
  });
});

describe('detailFor', () => {
  const preset = (id: string) => JSON.parse(readFileSync(new URL(`../../../../contests/presets/${id}.json`, import.meta.url), 'utf8')) as Contest;
  const scrabble = preset('scrabble-2026');

  it('gives a period board of a points contest its multipliers', () => {
    const d = detailFor(scrabble, 'jan')!;
    expect(d.segmentId).toBe('jan');
    expect(d.multipliers).toHaveLength(25);
    expect(d.stack).toBe(false);
  });

  it('gives none to a whole-contest board, an unknown board or a count of entities (FR-010)', () => {
    expect(detailFor(scrabble, 'year')).toBeNull();
    expect(detailFor(scrabble, 'nope')).toBeNull();
    const counted = { ...scrabble, aggregate: { kind: 'count', of: 'entity' } } as Contest;
    expect(detailFor(counted, 'jan')).toBeNull();
  });
});
