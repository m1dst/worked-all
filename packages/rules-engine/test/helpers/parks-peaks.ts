/** 016: small Parks & Peaks documents for the `firstOf` and `eachValue` tests (contracts/engine.md). */
import {
  compileContest,
  enrichQso,
  mapQso,
  reduceBoard,
  validateContest,
  winnersOf,
  type CandidateCredit,
  type CompiledContest,
  type Contest,
  type EngineQso,
} from '../../src/index.js';
import { entrant, loadRef } from './fixtures.js';

export const UK = ['G', 'GM', 'GW', 'GI', 'GD', 'GU', 'GJ'];

/** The collection: the first of park, WWFF area and summit, each counted once. */
export const COLLECTION: Contest = {
  schema: 'worked-all/contest@1',
  id: 'pp-test',
  title: 'Parks & Peaks test',
  period: { start: '2028-01-01T00:00:00Z', end: '2029-01-01T00:00:00Z', uploadsCloseAt: '2029-01-05T00:00:00Z' },
  entry: { entrants: 'anyone' },
  contacts: { bands: 'all', modes: 'all', station: { operatorCredit: true }, where: { country: { in: UK } } },
  dimensions: { ref: { firstOf: ['potaRef', 'wwffRef', 'sotaRef'] } },
  entity: { of: 'ref', label: 'reference' },
  countOncePer: ['entity'],
  points: { value: 1 },
  aggregate: { kind: 'sum' },
  leaderboards: [{ id: 'overall', title: 'Overall' }],
};

/** The collection plus 5 points for each place activated. */
export const ACTIVATION: Contest = {
  ...COLLECTION,
  dimensions: { ...COLLECTION.dimensions, activated: { firstOf: ['myPotaRef', 'myWwffRef', 'mySotaRef'] } },
  bonuses: [{ kind: 'eachValue', of: 'activated', points: 5, label: 'Places activated' }],
};

export function compiled(doc: unknown): CompiledContest {
  const v = validateContest(doc);
  if (!v.ok) throw new Error(JSON.stringify(v.errors));
  return compileContest(v.contest as Contest, loadRef());
}

/** Every candidate credit of a log, mapped in order. */
export function candidates(cc: CompiledContest, log: EngineQso[], who = entrant('G0TST')): CandidateCredit[] {
  return log.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), who));
}

/** The board's winners and score for one entrant's log. */
export function scoreLog(cc: CompiledContest, log: EngineQso[], who = entrant('G0TST'), board = 'overall') {
  const winners = winnersOf(candidates(cc, log, who));
  return {
    winners,
    score: reduceBoard(
      cc,
      board,
      [...winners.values()].filter((c) => c.board === board),
      who,
    ),
  };
}
