/**
 * 007 T006 (FR-014, SC-003; research R6): the award decision log. `explainAwards` returns exactly
 * `allocateAwards`' allocation, plus, per award, its places, the entrants skipped and why, and the
 * places not awarded and why.
 */
import { describe, expect, it } from 'vitest';
import { allocateAwards, compileContest, explainAwards, rankBoard } from '../../src/index.js';
import type { Contest, Score } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const s = (entrantId: string, total: number, board = 'overall'): Score => ({
  entrantId,
  board,
  total,
  breakdown: {},
  entities: total,
  bonuses: [],
  reachedAt: 100,
  credits: total,
});

const doc: Contest = {
  ...wae,
  leaderboards: [
    { id: 'overall', title: 'Overall' },
    { id: 'cw', title: 'CW', contacts: { modes: ['CW'] } },
  ],
  awards: [
    { id: 'gold', title: 'Gold', leaderboard: 'overall', places: 1 },
    { id: 'silver', title: 'Silver', leaderboard: 'overall', places: 1 },
    { id: 'cw-top', title: 'CW Top Two', leaderboard: 'cw', places: 2, minimumScore: 5 },
  ],
  awardPolicy: { oneAwardPerEntrant: true },
};

describe('explainAwards', () => {
  const cc = compileContest(doc, ref);
  const standings = {
    overall: rankBoard(cc, 'overall', [s('A', 30), s('B', 20), s('C', 20), s('D', 3)]),
    cw: rankBoard(cc, 'cw', [s('A', 9, 'cw'), s('D', 4, 'cw')]),
  };

  it('allocates exactly as allocateAwards', () => {
    expect(explainAwards(cc, standings).results).toEqual(allocateAwards(cc, standings));
  });

  it('lists places with shared winners, skips with reasons, and places not awarded', () => {
    const { awards } = explainAwards(cc, standings);
    expect(awards.map((a) => a.awardId)).toEqual(['gold', 'silver', 'cw-top']);
    const [gold, silver, cw] = awards;
    expect(gold!.places).toEqual([{ place: 1, shared: false, winners: [{ entrantId: 'A', score: 30 }] }]);
    expect(gold!.skipped).toEqual([]);
    // A holds Gold; B and C tie and share Silver.
    expect(silver!.skipped).toEqual([{ entrantId: 'A', reason: 'holds-award', award: 'gold' }]);
    expect(silver!.places).toEqual([
      {
        place: 1,
        shared: true,
        winners: [
          { entrantId: 'B', score: 20 },
          { entrantId: 'C', score: 20 },
        ],
      },
    ]);
    // A holds Gold; D is below the minimum of 5; so neither place is awarded.
    expect(cw!.skipped).toEqual([
      { entrantId: 'A', reason: 'holds-award', award: 'gold' },
      { entrantId: 'D', reason: 'below-minimum', score: 4, minimum: 5 },
    ]);
    expect(cw!.places).toEqual([]);
    expect(cw!.notAwarded).toEqual([
      { place: 1, reason: 'no-eligible-entrant' },
      { place: 2, reason: 'no-eligible-entrant' },
    ]);
  });

  it('an empty board awards nothing, with the reason', () => {
    const r = explainAwards(cc, { overall: [], cw: [] });
    expect(r.awards[0]!.notAwarded).toEqual([{ place: 1, reason: 'no-eligible-entrant' }]);
    expect(r.results.every((x) => x.entrantId === null)).toBe(true);
  });
});
