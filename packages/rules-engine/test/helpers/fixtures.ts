/**
 * Test helpers (002 T008): build reference data and engine QSOs with the real radio-kit, load
 * fixture directories, and score a whole fixture end to end.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { baseCallsign, normalizeQso, qsoFingerprint, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import { allocateAwards, compileContest, enrichQso, isOnBoard, mapQso, rankBoard, reduceBoard, winnersOf } from '../../src/index.js';
import type { CandidateCredit, Contest, EngineQso, EntrantContext, ListSnapshot, RefData, Score, Standing } from '../../src/index.js';

export const REPO = new URL('../../../../', import.meta.url);
export const FIXTURES = new URL('contests/presets/__fixtures__/', REPO);
const SHARED_CTY = new URL('_shared/cty-test.dat', FIXTURES);

export function loadRef(lists: ListSnapshot[] = [], ctyUrl: URL = SHARED_CTY): RefData {
  const table = parseCountryFile(readFileSync(ctyUrl, 'utf8'), { source: ctyUrl.pathname });
  return { countryTable: table, countryVersion: table.version?.date ?? 'unknown', lists: Object.fromEntries(lists.map((l) => [l.name, l])) };
}

export function entrant(callsign: string, extra: Partial<EntrantContext> = {}): EntrantContext {
  return { entrantId: callsign, callsign, aliases: [], swl: false, group: null, declarations: {}, lists: [], firstUploadAt: null, ...extra };
}

/** Builds an EngineQso from loose fields. `at` is "YYYY-MM-DD HH:MM[:SS]". */
export function q(call: string, at: string, band: string, mode: string, extra: Partial<QsoInput> & { custom?: Record<string, string> } = {}, station = 'G0TST'): EngineQso {
  const [d, t] = at.split(' ');
  const { custom, ...rest } = extra;
  const input: QsoInput = { call, date: d!.replaceAll('-', ''), time: t!.replaceAll(':', ''), band, mode, station, ...rest };
  return toEngineQso(input, { callsign: baseCallsign(station) ?? station, aliases: [] }, custom);
}

export function toEngineQso(input: QsoInput, player: { callsign: string; aliases: string[] }, custom?: Record<string, string>): EngineQso {
  const n = normalizeQso(input);
  if (!n.ok) throw new Error(`fixture QSO rejected by radio-kit: ${n.reason} ${JSON.stringify(input)}`);
  const s = resolveStation(n.qso, player);
  if (!s.ok) throw new Error(`fixture QSO station mismatch: ${JSON.stringify(input)}`);
  return { qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase), ...(custom ? { custom } : {}) };
}

export interface Fixture {
  dir: URL;
  contest: Contest;
  entrants: EntrantContext[];
  logs: Map<string, EngineQso[]>;
  ref: RefData;
}

/** Loads `<dir>/contest.json` (or a preset by id), `entrants.json`, `log-<CALL>.adi`, `lists/*.json`. */
export function loadFixture(name: string, contestFile?: URL): Fixture {
  const dir = new URL(`${name}/`, FIXTURES);
  const contest = JSON.parse(readFileSync(contestFile ?? new URL('contest.json', dir), 'utf8')) as Contest;
  const entrants = (JSON.parse(readFileSync(new URL('entrants.json', dir), 'utf8')) as Array<Partial<EntrantContext> & { callsign: string }>).map((e) =>
    entrant(e.callsign, e),
  );
  const listsDir = new URL('lists/', dir);
  const lists = existsSync(listsDir) ? readdirSync(listsDir).map((f) => JSON.parse(readFileSync(new URL(f, listsDir), 'utf8')) as ListSnapshot) : [];
  const ref = loadRef(lists);
  const logs = new Map<string, EngineQso[]>();
  for (const e of entrants) {
    const file = new URL(`log-${e.callsign}.adi`, dir);
    if (!existsSync(file)) {
      logs.set(e.entrantId, []);
      continue;
    }
    const parsed = parseAdif(readFileSync(file, 'utf8'));
    if (parsed.errors.length) throw new Error(`${join(name, `log-${e.callsign}.adi`)}: ${parsed.errors[0]!.message}`);
    logs.set(
      e.entrantId,
      parsed.records.map((r) => toEngineQso(recordToQsoInput(r, { extended: true }), { callsign: e.callsign, aliases: e.aliases }, customOf(r))),
    );
  }
  return { dir, contest, entrants, logs, ref };
}

/** Custom field values travel in fixture logs as APP_WA_<ID> fields. */
function customOf(r: Record<string, string>): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith('APP_WA_')) out[k.slice(7).toLowerCase()] = v;
  return Object.keys(out).length ? out : undefined;
}

export interface ScoredFixture {
  scores: Record<string, Record<string, Score>>; // board → entrant → score
  winners: Map<string, Map<string, CandidateCredit>>; // entrant → (board|key → credit)
}

/** Scores every entrant on every board they belong on, from scratch (the reference "full rebuild"). */
export function scoreFixture(f: Pick<Fixture, 'contest' | 'entrants' | 'logs' | 'ref'>): ScoredFixture {
  const cc = compileContest(f.contest, f.ref);
  const scores: ScoredFixture['scores'] = {};
  const winners: ScoredFixture['winners'] = new Map();
  for (const b of cc.boards) scores[b.id] = {};
  for (const e of f.entrants) {
    const candidates = (f.logs.get(e.entrantId) ?? []).flatMap((eq) => mapQso(cc, enrichQso(cc, eq), e));
    const w = winnersOf(candidates);
    winners.set(e.entrantId, w);
    for (const b of cc.boards) {
      if (isOnBoard(cc, b.id, e)) scores[b.id]![e.entrantId] = reduceBoard(cc, b.id, [...w.values()].filter((c) => c.board === b.id), e);
    }
  }
  return { scores, winners };
}

/** The whole pipeline: scores, standings per board, and awards, in a compact comparable form. */
export function fullResults(f: Fixture) {
  const cc = compileContest(f.contest, f.ref);
  const { scores } = scoreFixture(f);
  const standings: Record<string, Standing[]> = {};
  for (const b of cc.boards) standings[b.id] = rankBoard(cc, b.id, Object.values(scores[b.id]!));
  const awards = allocateAwards(cc, standings);
  const pick = (s: Score) => ({ total: s.total, credits: s.credits, entities: s.entities, breakdown: s.breakdown, reachedAt: s.reachedAt });
  return {
    boards: Object.fromEntries(Object.entries(scores).map(([b, byEntrant]) => [b, Object.fromEntries(Object.entries(byEntrant).map(([e, s]) => [e, pick(s)]))])),
    standings: Object.fromEntries(Object.entries(standings).map(([b, st]) => [b, st.map((x) => [x.entrantId, x.rank])])),
    awards: awards.map((a) => [a.awardId, a.place, a.entrantId]),
  };
}
