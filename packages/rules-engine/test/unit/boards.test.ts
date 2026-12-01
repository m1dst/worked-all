/** 002 T039: leaderboards narrow entrants and contacts, and may override scoring (spec US6, FR-050). */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, evaluateQso, mapQso, reduceBoard, renderRules, winnersOf } from '../../src/index.js';
import type { Contest, EngineQso, EntrantContext } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef([
  {
    name: 'members',
    version: '1',
    entries: [
      { value: 'G0TST', group: 'SWINDON' },
      { value: 'M0KYB', group: 'ANDOVER' },
    ],
  },
]);

const contest: Contest = {
  ...wae,
  entry: { ...wae.entry, declarations: [{ id: 'power', label: 'Power category', options: ['10W', '100W'], lock: 'on-first-upload' }] },
  leaderboards: [
    { id: 'overall', title: 'Overall', breakdown: ['modeGroup'] },
    { id: 'andover', title: 'Andover', entrants: { group: { eq: 'ANDOVER' } } },
    { id: 'members', title: 'Members', entrants: { callsign: { inList: 'members' } } },
    { id: 'swl', title: 'Listeners', entrants: { swl: { eq: true } } },
    { id: 'qrp', title: '10 W', entrants: { 'declaration.power': { eq: '10W' } } },
    { id: 'cw', title: 'CW only', contacts: { modes: ['CW'] } },
    { id: 'hf-cw', title: 'HF CW', contacts: { where: { bandGroup: { eq: 'HF' } }, modes: ['CW'] } },
    { id: 'squares', title: 'Countries (once each)', countOncePer: ['entity'] },
    { id: 'band-mode', title: 'By band and mode', breakdown: ['band', 'modeGroup'] },
    { id: 'secret', title: 'Judges only', hidden: true },
  ],
};
const cc = compileContest(contest, ref);

const g0tst: EntrantContext = entrant('G0TST', { group: 'SWINDON', declarations: { power: '100W' } });
const m0kyb: EntrantContext = entrant('M0KYB', { group: 'ANDOVER', declarations: { power: '10W' } });
const swl: EntrantContext = entrant('BRS1234', { swl: true });

const log: EngineQso[] = [
  q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'),
  q('DL1ABC', '2027-03-01 11:00', '20m', 'SSB'),
  q('DL1ABC', '2027-03-01 12:00', '2m', 'CW'),
  q('F5ABC', '2027-03-02 10:00', '40m', 'FT8'),
];
const score = (e: EntrantContext, board: string) => {
  const w = winnersOf(log.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), e)));
  return reduceBoard(cc, board, w.values(), e);
};

describe('leaderboard entrant filters', () => {
  it('group (spec US6 AS2: only Andover entrants appear on the Andover board)', () => {
    expect(score(m0kyb, 'andover').total).toBe(4);
    const r = evaluateQso(cc, enrichQso(cc, log[0]!), g0tst).find((x) => x.board === 'andover')!;
    expect(r).toMatchObject({ ok: false, code: 'ENTRANT_NOT_ELIGIBLE' });
  });
  it('list membership (now), SWL flag and declarations', () => {
    expect(score(g0tst, 'members').total).toBe(4);
    expect(score(swl, 'members').total).toBe(0);
    expect(score(swl, 'swl').total).toBe(4);
    expect(score(g0tst, 'swl').total).toBe(0);
    expect(score(m0kyb, 'qrp').total).toBe(4);
    expect(score(g0tst, 'qrp').total).toBe(0);
  });
});

describe('leaderboard contact overrides narrow the top-level filter', () => {
  it('modes and where are ANDed with the contest filter', () => {
    expect(score(g0tst, 'cw').total).toBe(2); // DL 20m CW, DL 2m CW
    expect(score(g0tst, 'hf-cw').total).toBe(1); // DL 20m CW only
  });
  it('a board can override countOncePer', () => {
    expect(score(g0tst, 'squares')).toMatchObject({ total: 2, entities: 2 });
  });
  it('breakdown by up to two dimensions', () => {
    expect(score(g0tst, 'overall').breakdown).toEqual({ CW: 2, DATA: 1, VOICE: 1 });
    expect(score(g0tst, 'band-mode').breakdown).toEqual({ '20m · CW': 1, '20m · VOICE': 1, '2m · CW': 1, '40m · DATA': 1 });
  });
});

describe('hidden boards', () => {
  it('are scored but left out of the public rules page', () => {
    expect(cc.boards.find((b) => b.id === 'secret')!.hidden).toBe(true);
    expect(score(g0tst, 'secret').total).toBe(4);
    expect(JSON.stringify(renderRules(cc))).not.toContain('Judges only');
  });
});
