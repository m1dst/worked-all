/**
 * Node test helpers (002 T008): read fixtures from disk and hand their contents to the
 * runtime-neutral pipeline in ./pipeline.ts. Also builds ad-hoc engine QSOs for unit tests.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { baseCallsign, type QsoInput } from '@sdarc/radio-kit/ham';
import type { Contest, EngineQso, ListSnapshot, RefData } from '../../src/index.js';
import { fixtureFrom, refFrom, toEngineQso, type Fixture } from './pipeline.js';

export { entrant, fullResults, scoreFixture, toEngineQso, type Fixture, type ScoredFixture } from './pipeline.js';

export const REPO = new URL('../../../../', import.meta.url);
export const FIXTURES = new URL('contests/presets/__fixtures__/', REPO);
const SHARED_CTY = new URL('_shared/cty-test.dat', FIXTURES);

export function loadRef(lists: ListSnapshot[] = [], ctyUrl: URL = SHARED_CTY): RefData {
  return refFrom(readFileSync(ctyUrl, 'utf8'), lists, ctyUrl.pathname);
}

/** Builds an EngineQso from loose fields. `at` is "YYYY-MM-DD HH:MM[:SS]". */
export function q(
  call: string,
  at: string,
  band: string,
  mode: string,
  extra: Partial<QsoInput> & { custom?: Record<string, string> } = {},
  station = 'G0TST',
): EngineQso {
  const [d, t] = at.split(' ');
  const { custom, ...rest } = extra;
  const input: QsoInput = { call, date: d!.replaceAll('-', ''), time: t!.replaceAll(':', ''), band, mode, station, ...rest };
  return toEngineQso(input, { callsign: baseCallsign(station) ?? station, aliases: [] }, custom);
}

/** The full lists shipped in contests/lists/ (003): every fixture scores against them, not subsets (002 T081). */
export function shippedLists(): string[] {
  const dir = new URL('contests/lists/', REPO);
  return readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8'));
}

/** Loads `<name>/contest.json` (or the given preset), entrants, lists and logs from disk. */
export function loadFixture(name: string, contestFile?: URL): Fixture & { dir: URL } {
  const dir = new URL(`${name}/`, FIXTURES);
  const contest = JSON.parse(readFileSync(contestFile ?? new URL('contest.json', dir), 'utf8')) as Contest;
  const entrantsText = readFileSync(new URL('entrants.json', dir), 'utf8');
  const listsDir = new URL('lists/', dir);
  const lists = [...(existsSync(listsDir) ? readdirSync(listsDir).map((f) => readFileSync(new URL(f, listsDir), 'utf8')) : []), ...shippedLists()];
  const logs: Record<string, string> = {};
  for (const e of JSON.parse(entrantsText) as Array<{ callsign: string }>) {
    const file = new URL(`log-${e.callsign}.adi`, dir);
    if (existsSync(file)) logs[e.callsign] = readFileSync(file, 'utf8');
  }
  const seedFile = new URL('seed.txt', dir);
  const seed = existsSync(seedFile) ? readFileSync(seedFile, 'utf8') : undefined;
  return { dir, ...fixtureFrom(contest, { entrants: entrantsText, lists, logs, cty: readFileSync(SHARED_CTY, 'utf8'), ...(seed ? { seed } : {}) }) };
}
