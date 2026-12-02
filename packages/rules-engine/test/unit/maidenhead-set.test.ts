/**
 * 003 T060 (FR-022, US4 scenario 3): a valid set defined as Maidenhead squares within named fields
 * is computed from the definition (no shipped list), and the rules page states its size.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, validateContest, type Contest } from '../../src/index.js';
import { loadRef, REPO } from '../helpers/fixtures.js';

const ukei = JSON.parse(readFileSync(new URL('contests/presets/ukei-2018.json', REPO), 'utf8')) as Contest;
const contest: Contest = { ...ukei, id: 'squares-io-jo', entity: { ...ukei.entity, validSet: { maidenhead: { fields: ['IO', 'JO'], level: 4 } } } };

describe('Maidenhead valid sets', () => {
  const members = { name: 'members', version: 'members@1', entries: [{ value: 'G0TST' }] };

  it('validate and compile without any squares list', () => {
    const v = validateContest(contest);
    expect(v.ok ? v.warnings : v.errors).toEqual([]);
    const cc = compileContest(contest, loadRef([members]));
    expect(cc.validSet?.size).toBe(200);
  });

  it('state the size of the set on the rules page', () => {
    const md = rulesViewToMarkdown(renderRules(compileContest(contest, loadRef([members]))));
    expect(md).toContain('squares in Maidenhead fields IO and JO (200 in all)');
  });

  it('count one field per level-2 set and 57,600 subsquares per field at level 6', () => {
    const fields = (level: 2 | 6) =>
      compileContest({ ...contest, entity: { ...contest.entity, validSet: { maidenhead: { fields: ['IO'], level } } } }, loadRef([members])).validSet?.size;
    expect(fields(2)).toBe(1);
    expect(fields(6)).toBe(57_600);
  });
});
