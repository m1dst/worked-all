/** 026: a compiled Scrabble-style contest and small synthetic logs for the fun award tests. */
import { readFileSync } from 'node:fs';
import { compileContest, type Contest, type EngineQso } from '../../../src/index.js';
import { entrant, loadRef, q, REPO } from '../../helpers/fixtures.js';
import type { FunEntrantInput } from '../../../src/fun/measure.js';

export const SCRABBLE_CONTEST = JSON.parse(readFileSync(new URL('contests/presets/scrabble-2026.json', REPO), 'utf8')) as Contest;

export const MEMBERS = ['G0TST', 'M0KYB', 'G4AND'];

export function refWith(members: string[] | null = MEMBERS) {
  return loadRef(members ? [{ name: 'members', version: '1', entries: members.map((value) => ({ value })) }] : []);
}

export const scrabble = (c: Contest = SCRABBLE_CONTEST, members: string[] | null = MEMBERS) => compileContest(c, refWith(members));

/** The Scrabble contest with plain points, no bonuses and no months. */
export const PLAIN: Contest = (() => {
  const c = structuredClone(SCRABBLE_CONTEST) as Contest & { period: { segments?: unknown } };
  c.points = { value: 1 };
  delete c.period.segments;
  c.leaderboards = c.leaderboards.filter((b) => !b.segment).map((b) => ({ ...b, callsignTiles: false }));
  if (c.awards) c.awards = c.awards.filter((a) => c.leaderboards.some((b) => b.id === a.leaderboard));
  return c;
})();

/** A contact by `station` at "YYYY-MM-DD HH:MM" (2026, inside the Scrabble window). */
export function c(call: string, at: string, extra: Parameters<typeof q>[4] = {}, station = 'G0TST', band = '20m', mode = 'SSB'): EngineQso {
  return q(call, at, band, mode, extra, station);
}

export function input(callsign: string, contacts: EngineQso[], playerId = callsign.length): FunEntrantInput {
  return { playerId, callsign, entrant: entrant(callsign, { lists: ['members'] }), contacts };
}
