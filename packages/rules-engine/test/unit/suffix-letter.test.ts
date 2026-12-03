/** 012 T002 (FR-008, SC-005): `suffixLetter`, the last letter of the worked callsign's suffix (research R1). */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, renderRules, rulesViewToMarkdown, validateContest, type Contest } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const soup = {
  ...wae,
  entity: { of: 'suffixLetter', label: 'letter', validSet: { values: LETTERS } },
  countOncePer: ['entity', 'band'],
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  awards: [],
};
const v = validateContest(soup);
if (!v.ok) throw new Error(JSON.stringify(v.errors));
const cc = compileContest(v.contest as Contest, ref);
/** radio-kit refuses calls ending in a digit (GB1900) at upload; the engine still gives them no letter, so build the contact directly. */
const raw = (call: string) => {
  const eq = q('G4ABC', '2027-03-07 14:02', '20m', 'CW');
  return { ...eq, qso: { ...eq.qso, workedCallsign: call } };
};
const letterOf = (call: string) => enrichQso(cc, /\d$/.test(call) ? raw(call) : q(call, '2027-03-07 14:02', '20m', 'CW')).values.suffixLetter;

describe('suffixLetter', () => {
  it.each([
    ['G4ABC', 'C'],
    ['M0KYB', 'B'],
    ['M0KYB/P', 'B'],
    ['M0KYB/M', 'B'],
    ['F/G4ABC', 'C'],
    ['EA8/DL1ABC/P', 'C'],
    ['GB2RS', 'S'],
    ['GB60ATG', 'G'],
    ['2E0LMI', 'I'],
    ['9A1AA', 'A'],
    ['VK2IO/MM', 'O'],
    ['MM0ZET', 'T'],
    ['K1A', 'A'],
    ['W1AW/4', 'W'],
    ['G0TST', 'T'],
    ['DL1ABC', 'C'],
    ['PA0X', 'X'],
    ['JA1ABC/QRP', 'C'],
    ['IT9ABC', 'C'],
    ['UA9XYZ', 'Z'],
    ['GB1900', undefined],
    ['TM0100', undefined],
  ])('%s → %s', (call, letter) => {
    expect(letterOf(call)).toBe(letter);
  });

  it('validates as an entity with A–Z as values, with no warning', () => {
    expect(v.ok && v.warnings).toEqual([]);
  });

  it('the rules page explains it in words with an example', () => {
    const md = rulesViewToMarkdown(renderRules(cc));
    expect(md).toContain("Each contact counts for the last letter of the worked callsign's suffix: G4ABC counts as C, and M0KYB/P counts as B.");
  });

  it('a contact with no letter counts for nothing, and its explanation says why', () => {
    const ex = explainQso(cc, enrichQso(cc, raw('GB1900')), entrant('G0TST'))[0]!;
    expect(ex.code).not.toBe('COUNTED');
    expect(ex.message).toMatch(/suffix/);
  });
});
