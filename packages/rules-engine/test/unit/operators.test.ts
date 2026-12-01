import { describe, expect, it } from 'vitest';
import { OPERATORS, makeOperatorEnv } from '../../src/registry/operators.js';
import { PATTERNS } from '../../src/registry/patterns.js';
import { loadRef } from '../helpers/fixtures.js';

const ref = loadRef([
  {
    name: 'members',
    version: '1',
    entries: [{ value: 'G4OED' }, { value: 'M0KYB', validFrom: Date.UTC(2027, 5, 1) / 1000 }, { value: 'G3OLD', validTo: Date.UTC(2027, 2, 1) / 1000 }],
  },
]);
const env = makeOperatorEnv(ref, 'qso');
const T_FEB = Date.UTC(2027, 1, 1) / 1000;
const T_JUL = Date.UTC(2027, 6, 1) / 1000;
const test = (op: string, operand: unknown, value: string | number | boolean | undefined, t = T_FEB) => OPERATORS[op]!.compile(operand, env)(value, t);

describe('operators (contract: Predicates)', () => {
  it('eq / ne', () => {
    expect(test('eq', 'EU', 'EU')).toBe(true);
    expect(test('eq', 'EU', 'AS')).toBe(false);
    expect(test('ne', 'EU', 'AS')).toBe(true);
    expect(test('eq', 14, 14)).toBe(true);
    expect(test('eq', true, true)).toBe(true);
  });
  it('in / notIn', () => {
    expect(test('in', ['20m', '40m'], '40m')).toBe(true);
    expect(test('in', ['20m', '40m'], '80m')).toBe(false);
    expect(test('notIn', ['20m', '40m'], '80m')).toBe(true);
  });
  it('inList / notInList evaluate membership at QSO time', () => {
    expect(test('inList', 'members', 'G4OED')).toBe(true);
    expect(test('inList', 'members', 'M0KYB', T_FEB)).toBe(false); // joined in June
    expect(test('inList', 'members', 'M0KYB', T_JUL)).toBe(true);
    expect(test('inList', 'members', 'G3OLD', T_FEB)).toBe(true);
    expect(test('inList', 'members', 'G3OLD', T_JUL)).toBe(false); // left in March
    expect(test('notInList', 'members', 'DL1ABC')).toBe(true);
  });
  it('inList uses current membership when membershipAt is "now"', () => {
    const nowEnv = makeOperatorEnv(ref, 'now');
    expect(OPERATORS.inList!.compile('members', nowEnv)('M0KYB', T_FEB)).toBe(true);
    expect(OPERATORS.inList!.compile('members', nowEnv)('G3OLD', T_FEB)).toBe(false);
  });
  it('gte / lte / between (inclusive) / mod', () => {
    expect(test('gte', 100, 100)).toBe(true);
    expect(test('lte', 100, 101)).toBe(false);
    expect(test('between', [9, 17], 17)).toBe(true);
    expect(test('between', [9, 17], 18)).toBe(false);
    expect(test('mod', [13, 0], 26)).toBe(true);
    expect(test('mod', [13, 0], 27)).toBe(false);
  });
  it('present / absent', () => {
    expect(test('present', true, 'IO91')).toBe(true);
    expect(test('present', true, undefined)).toBe(false);
    expect(test('absent', true, undefined)).toBe(true);
  });
  it('matches uses named patterns only', () => {
    expect(test('matches', 'specialEventCall', 'GB2RS')).toBe(true);
    expect(test('matches', 'specialEventCall', 'G4ABC')).toBe(false);
    expect(test('matches', 'portable', 'M1DST/P')).toBe(true);
    expect(test('matches', 'mobile', 'M1DST/M')).toBe(true);
    expect(test('matches', 'maritimeMobile', 'MM0X/MM')).toBe(true);
    expect(test('matches', 'regionalSecondaryLocator', 'MW0ABC')).toBe(true);
    expect(test('matches', 'regionalSecondaryLocator', 'M0ABC')).toBe(false);
    expect(Object.keys(PATTERNS).sort()).toEqual(['maritimeMobile', 'mobile', 'portable', 'regionalSecondaryLocator', 'specialEventCall']);
  });
  it('missing values: every operator is false except absent (true); ne/notIn/notInList are false', () => {
    for (const [op, operand] of [
      ['eq', 'x'],
      ['ne', 'x'],
      ['in', ['x']],
      ['notIn', ['x']],
      ['inList', 'members'],
      ['notInList', 'members'],
      ['gte', 1],
      ['lte', 1],
      ['between', [1, 2]],
      ['mod', [2, 0]],
      ['present', true],
      ['matches', 'portable'],
    ] as const)
      expect(test(op, operand, undefined), op).toBe(false);
    expect(test('absent', true, undefined)).toBe(true);
  });
  it('describes each operator in English', () => {
    expect(OPERATORS.in!.describe('the band', ['20m', '40m'])).toBe('the band is 20m or 40m');
    expect(OPERATORS.between!.describe('the hour (UTC)', [9, 17])).toBe('the hour (UTC) is between 9 and 17');
  });
});
