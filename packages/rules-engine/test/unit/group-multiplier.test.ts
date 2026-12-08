/** ADR-0006: a group of credits that reaches `minCredits` has its points multiplied (FR-023). */
import { describe, expect, it } from 'vitest';
import {
  compileContest,
  enrichQso,
  ENGINE_VERSION,
  mapQso,
  reduceBoard,
  renderRules,
  rulesViewToMarkdown,
  validateContest,
  winnersOf,
} from '../../src/index.js';
import type { Contest, EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST');
const doc: Contest = {
  ...wae,
  entity: { of: 'country', label: 'country', labelPlural: 'countries' },
  countOncePer: ['entity', 'baseCall', 'month'],
  aggregate: { kind: 'sum', groupMultiplier: { per: ['entity', 'month'], minCredits: 3, times: 10, label: 'Country multiplier' } },
};
const cc = compileContest(doc, ref);
const score = (log: EngineQso[], c = cc) => reduceBoard(c, c.boards[0]!.id, winnersOf(log.flatMap((eq) => mapQso(c, enrichQso(c, eq), me))).values(), me);

describe('groupMultiplier', () => {
  it('multiplies a group once it has minCredits credits, and only that group', () => {
    const log = [
      q('DL1AAA', '2027-03-01 10:00', '20m', 'CW'),
      q('DL1BBB', '2027-03-02 10:00', '20m', 'CW'),
      q('DL1CCC', '2027-03-03 10:00', '20m', 'CW'), // third German station in March: DL·March reaches 3
      q('DL1AAA', '2027-03-04 10:00', '40m', 'CW'), // same station, same country, same month: already credited
      q('DL1AAA', '2027-04-01 10:00', '20m', 'CW'), // April is a new group, with 1 credit
      q('F5AAA', '2027-03-05 10:00', '20m', 'CW'), // France·March: 1 credit
    ];
    expect(score(log)).toMatchObject({ total: 3 * 10 + 1 + 1, credits: 5, entities: 2 });
  });
  it('below the threshold nothing is multiplied', () => {
    expect(score([q('DL1AAA', '2027-03-01 10:00', '20m', 'CW'), q('DL1BBB', '2027-03-02 10:00', '20m', 'CW')]).total).toBe(2);
  });
  it('multiplies the group’s actual points, multipliers included', () => {
    const c = compileContest({ ...doc, points: { value: 1, multipliers: [{ when: { band: { eq: '6m' } }, times: 3, label: '6m' }] } }, ref);
    const log = [q('DL1AAA', '2027-03-01 10:00', '6m', 'CW'), q('DL1BBB', '2027-03-02 10:00', '20m', 'CW'), q('DL1CCC', '2027-03-03 10:00', '20m', 'CW')];
    expect(score(log, c).total).toBe((3 + 1 + 1) * 10);
  });
  it('is order-independent', () => {
    const log = [
      q('DL1AAA', '2027-03-01 10:00', '20m', 'CW'),
      q('DL1BBB', '2027-03-02 10:00', '20m', 'CW'),
      q('DL1CCC', '2027-03-03 10:00', '20m', 'CW'),
      q('F5AAA', '2027-03-05 10:00', '20m', 'CW'),
    ];
    expect(score([...log].reverse())).toEqual(score(log));
  });
  it('is validated: known dimensions, sensible numbers, not with count totals', () => {
    const issues = (aggregate: unknown) => {
      const r = validateContest({ ...doc, aggregate });
      return r.ok ? [] : r.errors.map((e) => [e.code, e.path]);
    };
    expect(issues({ kind: 'sum', groupMultiplier: { per: ['entity', 'colour'], minCredits: 3, times: 10, label: 'x' } })).toEqual([
      ['UNKNOWN_DIMENSION', '/aggregate/groupMultiplier/per/1'],
    ]);
    expect(issues({ kind: 'sum', groupMultiplier: { per: ['entity'], minCredits: 0, times: 1, label: 'x' } })).toEqual([
      ['OUT_OF_RANGE', '/aggregate/groupMultiplier/minCredits'],
      ['OUT_OF_RANGE', '/aggregate/groupMultiplier/times'],
    ]);
    expect(issues({ kind: 'count', of: 'entity', groupMultiplier: { per: ['entity'], minCredits: 3, times: 10, label: 'x' } })).toEqual([
      ['UNKNOWN_PROPERTY', '/aggregate/groupMultiplier'],
    ]);
  });
  it('is described on the rules page', () => {
    expect(rulesViewToMarkdown(renderRules(cc))).toContain(
      'Country multiplier: once you have 3 or more credits for the same country in the same month, their points are multiplied by 10.',
    );
  });
  it('the engine version reflects the new primitive (constitution III)', () => {
    expect(ENGINE_VERSION >= '0.2.0').toBe(true);
  });
});
