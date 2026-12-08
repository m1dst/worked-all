/** 002 T040, T041: ranking with tie-breaks, and award allocation (spec US6, FR-051, FR-052). */
import { describe, expect, it } from 'vitest';
import { allocateAwards, compileContest, rankBoard } from '../../src/index.js';
import type { Contest, Score, Standing } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const s = (entrantId: string, total: number, reachedAt: number | null, entities = total, board = 'overall'): Score => ({
  entrantId,
  board,
  total,
  breakdown: {},
  entities,
  bonuses: [],
  reachedAt,
  credits: total,
});
const ranks = (st: Standing[]) => st.map((x) => [x.entrantId, x.rank]);

describe('rankBoard', () => {
  const cc = compileContest(wae, ref);
  it('orders by score, then by reaching the final score first (spec US6 AS1)', () => {
    const st = rankBoard(cc, 'overall', [s('B', 10, 200), s('A', 10, 100), s('C', 12, 300), s('D', 5, 50)]);
    expect(ranks(st)).toEqual([
      ['C', 1],
      ['A', 2],
      ['B', 3],
      ['D', 4],
    ]);
  });
  it('entrants equal on every key share a rank: competition ranking 1, 1, 3', () => {
    const st = rankBoard(cc, 'overall', [s('B', 10, 100), s('A', 10, 100), s('C', 4, 10)]);
    expect(ranks(st)).toEqual([
      ['A', 1],
      ['B', 1],
      ['C', 3],
    ]);
  });
  it('zero scores (no reachedAt) are equal to each other and last', () => {
    expect(ranks(rankBoard(cc, 'overall', [s('Z', 0, null), s('Y', 0, null), s('X', 1, 5)]))).toEqual([
      ['X', 1],
      ['Y', 2],
      ['Z', 2],
    ]);
  });
  it('uses the document tie-breaks: entities, first upload', () => {
    const c = compileContest({ ...wae, ranking: { tieBreak: ['score:desc', 'entities:desc', 'firstUploadAt:asc'] } }, ref);
    const st = rankBoard(c, 'overall', [s('A', 10, 100, 4), s('B', 10, 100, 6), s('C', 10, 100, 6)], { firstUploadAt: { B: 900, C: 800 } });
    expect(ranks(st)).toEqual([
      ['C', 1],
      ['B', 2],
      ['A', 3],
    ]);
  });
  it('is independent of input order', () => {
    const input = [s('A', 3, 30), s('B', 5, 10), s('C', 3, 20), s('D', 3, 30)];
    expect(rankBoard(cc, 'overall', input)).toEqual(rankBoard(cc, 'overall', [...input].reverse()));
  });
});

describe('allocateAwards', () => {
  const doc: Contest = {
    ...wae,
    leaderboards: [
      { id: 'overall', title: 'Overall' },
      { id: 'cw', title: 'CW', contacts: { modes: ['CW'] } },
    ],
    awards: [
      { id: 'winner', title: 'Overall Winner', leaderboard: 'overall', places: 1 },
      { id: 'cw-top', title: 'CW Top Two', leaderboard: 'cw', places: 2 },
    ],
  };
  const standings = (cc: ReturnType<typeof compileContest>) => ({
    overall: rankBoard(cc, 'overall', [s('A', 20, 100), s('B', 15, 100), s('C', 10, 100)]),
    cw: rankBoard(cc, 'cw', [s('A', 9, 100, 9, 'cw'), s('B', 8, 100, 8, 'cw'), s('C', 7, 100, 7, 'cw')]),
  });
  const pick = (r: ReturnType<typeof allocateAwards>) => r.map((a) => [a.awardId, a.place, a.entrantId]);

  it('awards the top places of each board', () => {
    const cc = compileContest(doc, ref);
    expect(pick(allocateAwards(cc, standings(cc)))).toEqual([
      ['winner', 1, 'A'],
      ['cw-top', 1, 'A'],
      ['cw-top', 2, 'B'],
    ]);
  });
  it('with oneAwardPerEntrant, a skipped award passes to the next eligible entrant (invariant 7)', () => {
    const cc = compileContest({ ...doc, awardPolicy: { oneAwardPerEntrant: true } }, ref);
    const r = allocateAwards(cc, standings(cc));
    expect(pick(r)).toEqual([
      ['winner', 1, 'A'],
      ['cw-top', 1, 'B'],
      ['cw-top', 2, 'C'],
    ]);
    const winners = r.map((a) => a.entrantId).filter(Boolean);
    expect(new Set(winners).size).toBe(winners.length);
  });
  it('an award nobody reaches the minimum for is "not awarded" (spec US6 AS3)', () => {
    const cc = compileContest(doc, ref);
    const r = allocateAwards(cc, { overall: rankBoard(cc, 'overall', [s('A', 0, null)]), cw: [] });
    expect(pick(r)).toEqual([
      ['winner', 1, null],
      ['cw-top', 1, null],
      ['cw-top', 2, null],
    ]);
  });
  it('entrants tied at the cut-off share the award', () => {
    const cc = compileContest(doc, ref);
    const r = allocateAwards(cc, { overall: rankBoard(cc, 'overall', [s('A', 10, 100), s('B', 10, 100), s('C', 5, 100)]), cw: [] });
    expect(pick(r).filter(([id]) => id === 'winner')).toEqual([
      ['winner', 1, 'A'],
      ['winner', 1, 'B'],
    ]);
  });
});
