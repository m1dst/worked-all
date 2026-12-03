/**
 * The fixture pipeline with no file-system access, so it runs unchanged in Node, the Workers
 * runtime (workerd) and a browser environment (002 T002, FR-041). Callers supply file contents.
 */
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import { allocateAwards, bingoCard, bingoMembers, compileContest, enrichQso, isOnBoard, mapQso, rankBoard, reduceBoard, winnersOf } from '../../src/index.js';
import type { CandidateCredit, Contest, EngineQso, EntrantContext, ListSnapshot, RefData, Score, Standing } from '../../src/index.js';

export function entrant(callsign: string, extra: Partial<EntrantContext> = {}): EntrantContext {
  return { entrantId: callsign, callsign, aliases: [], group: null, declarations: {}, lists: [], firstUploadAt: null, ...extra };
}

export function refFrom(ctyText: string, lists: ListSnapshot[] = [], source = 'cty-test.dat'): RefData {
  const table = parseCountryFile(ctyText, { source });
  return { countryTable: table, countryVersion: table.version?.date ?? 'unknown', lists: Object.fromEntries(lists.map((l) => [l.name, l])) };
}

export function toEngineQso(input: QsoInput, player: { callsign: string; aliases: string[] }, custom?: Record<string, string>): EngineQso {
  const n = normalizeQso(input);
  if (!n.ok) throw new Error(`fixture QSO rejected by radio-kit: ${n.reason} ${JSON.stringify(input)}`);
  const s = resolveStation(n.qso, player);
  if (!s.ok) throw new Error(`fixture QSO station mismatch: ${JSON.stringify(input)}`);
  return {
    qso: n.qso,
    stationCall: s.stationCallsign,
    stationSource: s.source,
    fingerprint: qsoFingerprint(n.qso, s.stationBase),
    ...(custom ? { custom } : {}),
  };
}

/** Custom field values travel in fixture logs as APP_WA_<ID> fields. */
function customOf(r: Record<string, string>): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith('APP_WA_')) out[k.slice(7).toLowerCase()] = v;
  return Object.keys(out).length ? out : undefined;
}

export function logFromAdif(text: string, who: EntrantContext): EngineQso[] {
  const parsed = parseAdif(text);
  if (parsed.errors.length) throw new Error(`fixture log for ${who.callsign}: ${parsed.errors[0]!.message}`);
  return parsed.records.map((r) => toEngineQso(recordToQsoInput(r, { extended: true }), { callsign: who.callsign, aliases: who.aliases }, customOf(r)));
}

export interface Fixture {
  contest: Contest;
  entrants: EntrantContext[];
  logs: Map<string, EngineQso[]>;
  ref: RefData;
}

/** A shipped list file (`contests/lists/*.json`, worked-all/list@1), current version only. */
interface ShippedListFile {
  schema: 'worked-all/list@1';
  name: string;
  version: number;
  entries: { value: string; group?: string }[];
}

/** Fixture lists are engine snapshots; shipped list files (003) are converted to one (`<name>@<version>`). */
function toSnapshot(l: ListSnapshot | ShippedListFile): ListSnapshot {
  if ('schema' in l && l.schema === 'worked-all/list@1')
    return {
      name: l.name,
      version: `${l.name}@${l.version}`,
      entries: l.entries.map((e) => (e.group ? { value: e.value, group: e.group } : { value: e.value })),
    };
  return l as ListSnapshot;
}

/**
 * Builds a fixture from file contents: entrants.json, lists/*.json (fixture and shipped), log-<CALL>.adi,
 * the country file and, for a Bingo contest, seed.txt (011 T019: each entrant's card is drawn from it).
 */
export function fixtureFrom(contest: Contest, files: { entrants: string; lists: string[]; logs: Record<string, string>; cty: string; seed?: string }): Fixture {
  let entrants = (JSON.parse(files.entrants) as Array<Partial<EntrantContext> & { callsign: string }>).map((e) => entrant(e.callsign, e));
  const ref = refFrom(
    files.cty,
    files.lists.map((l) => toSnapshot(JSON.parse(l) as ListSnapshot | ShippedListFile)),
  );
  const seed = files.seed?.trim();
  if (contest.bingo && seed) {
    const cc = compileContest(contest, ref);
    const members = bingoMembers(cc);
    entrants = entrants.map((e) => ({ ...e, card: bingoCard(members, cc, seed, e.callsign) }));
  }
  const logs = new Map(entrants.map((e) => [e.entrantId, files.logs[e.callsign] ? logFromAdif(files.logs[e.callsign]!, e) : []]));
  return { contest, entrants, logs, ref };
}

export interface ScoredFixture {
  scores: Record<string, Record<string, Score>>; // board → entrant → score
  winners: Map<string, Map<string, CandidateCredit>>; // entrant → (board|key → credit)
}

/** Scores every entrant on every board they belong on, from scratch (the reference "full rebuild"). */
export function scoreFixture(f: Fixture): ScoredFixture {
  const cc = compileContest(f.contest, f.ref);
  const scores: ScoredFixture['scores'] = {};
  const winners: ScoredFixture['winners'] = new Map();
  for (const b of cc.boards) scores[b.id] = {};
  for (const e of f.entrants) {
    const w = winnersOf((f.logs.get(e.entrantId) ?? []).flatMap((eq) => mapQso(cc, enrichQso(cc, eq), e)));
    winners.set(e.entrantId, w);
    for (const b of cc.boards)
      if (isOnBoard(cc, b.id, e))
        scores[b.id]![e.entrantId] = reduceBoard(
          cc,
          b.id,
          [...w.values()].filter((c) => c.board === b.id),
          e,
        );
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
    boards: Object.fromEntries(
      Object.entries(scores).map(([b, byEntrant]) => [b, Object.fromEntries(Object.entries(byEntrant).map(([e, s]) => [e, pick(s)]))]),
    ),
    standings: Object.fromEntries(Object.entries(standings).map(([b, st]) => [b, st.map((x) => [x.entrantId, x.rank])])),
    awards: awards.map((a) => [a.awardId, a.place, a.entrantId]),
  };
}
