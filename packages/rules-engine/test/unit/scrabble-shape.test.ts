/**
 * 023 T012 (research R3, ADR-0023): the 2026 Scrabble game needs no new aggregate. Month segments,
 * the best single credit per month, a year board summing the months, joint places, and a counting
 * slot narrow enough that the engine's earliest-wins rule can't hide a bonus.
 */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, mapQso, rankBoard, winnersOf, type Contest, type EngineQso } from '../../src/index.js';
import { entrant, loadRef, q, scoreFixture } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';

const SLOT = ['entity', 'date', 'hour', 'minute', 'band', 'mode'];
const lv = { fn: 'letterValues' as const, of: 'call' as const, values: SCRABBLE };
const tripleAt5pm = [{ when: { hour: { eq: 17 } }, times: 3, label: 'Five o’clock' }];

function game(countOncePer: string[] = SLOT): Contest {
  return {
    schema: 'worked-all/contest@1',
    id: 'scrabble-shape',
    title: 'Scrabble shape',
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-03-01T00:00:00Z',
      uploadsCloseAt: '2027-03-05T00:00:00Z',
      segments: [
        { id: 'jan', title: 'January', start: '2027-01-01T00:00:00Z', end: '2027-02-01T00:00:00Z', rules: { points: { value: lv, multipliers: tripleAt5pm } } },
        { id: 'feb', title: 'February', start: '2027-02-01T00:00:00Z', end: '2027-03-01T00:00:00Z', rules: { points: { value: lv } } },
      ],
    },
    entry: { entrants: 'anyone' },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer,
    points: { value: lv },
    aggregate: { kind: 'best', per: ['segment'], take: 1 },
    leaderboards: [
      { id: 'year', title: 'The year', aggregate: { kind: 'segments', combine: 'sum' } },
      { id: 'jan', title: 'January', segment: 'jan' },
      { id: 'feb', title: 'February', segment: 'feb' },
    ],
    ranking: { tieBreak: ['score:desc'] },
  };
}

const ref = loadRef();
const A = entrant('G0TST');
const B = entrant('G4AND');
const log = (station: string, ...qsos: [string, string][]) => qsos.map(([call, at]) => q(call, at, '20m', 'CW', {}, station));

function totals(contest: Contest, logs: Record<string, EngineQso[]>) {
  const f = { contest, ref, entrants: [A, B].filter((e) => logs[e.entrantId]), logs: new Map(Object.entries(logs)) };
  const { scores } = scoreFixture(f);
  return Object.fromEntries(Object.entries(scores).map(([b, s]) => [b, Object.fromEntries(Object.entries(s).map(([e, x]) => [e, x.total]))]));
}

describe('Scrabble shape (research R3)', () => {
  it('a month scores its single best contact; the year sums the months', () => {
    // K1ABC = 13, QZ1X = 29, G4ABC = 13 (G2 4 A1 B3 C3).
    const t = totals(game(), { [A.entrantId]: log('G0TST', ['K1ABC', '2027-01-04 12:00'], ['QZ1X', '2027-01-05 12:00'], ['G4ABC', '2027-02-02 12:00']) });
    expect(t.jan![A.entrantId]).toBe(29);
    expect(t.feb![A.entrantId]).toBe(13);
    expect(t.year![A.entrantId]).toBe(42);
  });

  it('the narrow slot keeps a later bonused contact with the same call; a month slot would not', () => {
    const contacts = log('G0TST', ['K1ABC', '2027-01-04 12:00'], ['K1ABC', '2027-01-04 17:10']);
    expect(totals(game(), { [A.entrantId]: contacts }).jan![A.entrantId]).toBe(39);
    // The trap: with one slot per callsign per month, the earlier, unbonused contact wins.
    expect(totals(game(['entity', 'segment']), { [A.entrantId]: contacts }).jan![A.entrantId]).toBe(13);
  });

  it('equal scores share a place', () => {
    const cc = compileContest(game(), ref);
    const f = {
      contest: game(),
      ref,
      entrants: [A, B],
      logs: new Map([
        [A.entrantId, log('G0TST', ['K1ABC', '2027-01-04 12:00'])],
        [B.entrantId, log('G4AND', ['K1ACB', '2027-01-06 12:00'])],
      ]),
    };
    const { scores } = scoreFixture(f);
    const ranks = rankBoard(cc, 'jan', Object.values(scores.jan!)).map((s) => s.rank);
    expect(ranks).toEqual([1, 1]);
  });

  it('a tied month best keeps the earlier contact, whatever the upload order', () => {
    const cc = compileContest(game(), ref);
    const early = q('K1ABC', '2027-01-04 12:00', '20m', 'CW');
    const late = q('K1ACB', '2027-01-09 12:00', '20m', 'CW');
    for (const order of [
      [early, late],
      [late, early],
    ]) {
      const w = winnersOf(order.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), A)));
      const { scores } = scoreFixture({ contest: game(), ref, entrants: [A], logs: new Map([[A.entrantId, order]]) });
      expect(scores.jan![A.entrantId]!.total).toBe(13);
      const kept = [...w.values()].filter((c) => c.board === 'jan').sort((a, b) => b.points - a.points || a.qsoAt - b.qsoAt)[0]!;
      expect(kept.call).toBe('K1ABC');
      expect(scores.jan![A.entrantId]!.reachedAt).toBe(early.qso.qsoAt);
    }
  });
});
