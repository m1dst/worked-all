/**
 * A contest's results rebuilt from scratch (005 T036; constitution IV/V, SC-008): every entrant's
 * winning credits and scores from the stored contacts, the rules and the versions in force. The
 * organiser's CLI runs this in Node over D1 and the tests run it in workerd: the same code. Results
 * compare by canonical JSON, so "identical" means byte for byte.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { winnerKey, type CandidateCredit, type EngineQso, type Score } from '@worked-all/rules-engine';
import { getContest } from '../contests/store.js';
import { entrantContextFor } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom, type ScoringContest } from './contest-cache.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from './contacts.js';
import { reduceAll, writeScoresStmts } from './finish.js';
import { mapForContest } from './map-batch.js';
import { scores as scoresEntry } from './store.js';
import { applyDiffStmts, creditFromRow, diffWinners, mergeWinners, storedWinners, type Winners } from './winners.js';

export interface CanonicalScore {
  board: string;
  total: number;
  entities: number;
  credits: number;
  reachedAt: number | null;
  completedAt: number | null;
  breakdown: string;
  bonuses: string;
  versions: string;
  engineVersion: string;
  rulesHash: string;
}

export interface EntrantResult {
  playerId: number;
  callsign: string;
  status: string;
  /** Sorted by `board|key`. */
  credits: CandidateCredit[];
  /** Sorted by board. */
  scores: CanonicalScore[];
}

export interface ContestResults {
  contestId: string;
  entrants: EntrantResult[];
}

const byKey = (a: CandidateCredit, b: CandidateCredit) => (winnerKey(a) < winnerKey(b) ? -1 : winnerKey(a) > winnerKey(b) ? 1 : 0);
const byBoard = (a: { board: string }, b: { board: string }) => (a.board < b.board ? -1 : a.board > b.board ? 1 : 0);

function canonicalScore(sc: ScoringContest, s: Score): CanonicalScore {
  return {
    board: s.board,
    total: s.total,
    entities: s.entities,
    credits: s.credits,
    reachedAt: s.reachedAt,
    completedAt: s.completedAt ?? null,
    breakdown: canonicalJson(s.breakdown),
    bonuses: canonicalJson(s.bonuses),
    versions: canonicalJson(sc.versions),
    engineVersion: sc.engineVersion,
    rulesHash: sc.rulesHash,
  };
}

export interface EntryLite {
  player_id: number;
  callsign: string;
  status: string;
  player_status: string;
}

export async function entriesOf(db: D1Database, contestId: string): Promise<EntryLite[]> {
  return (
    await db
      .prepare(
        'SELECT e.player_id, p.callsign, e.status, p.status AS player_status FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 ORDER BY e.player_id',
      )
      .bind(contestId)
      .all<EntryLite>()
  ).results;
}

/** An entrant's stored contacts in the contest window, without the contest's exclusions (disallowed contacts). */
export async function contestContacts(db: D1Database, sc: ScoringContest, playerId: number): Promise<EngineQso[]> {
  const rows = (
    await db
      .prepare(
        `SELECT ${CONTACT_COLUMNS} FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
           AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint)`,
      )
      .bind(playerId, sc.cc.period.start, sc.cc.period.end, sc.row.id)
      .all<ContactRow>()
  ).results;
  return rows.map((r) => engineQsoOf(r, sc.row.id));
}

/** One entrant's rebuilt winners and reduced scores. */
export async function rebuildEntrant(
  db: D1Database,
  sc: ScoringContest,
  e: EntryLite,
  now: number,
): Promise<{ winners: Winners; result: EntrantResult; reduced: ReturnType<typeof reduceAll> }> {
  const winners: Winners = new Map();
  let reduced: ReturnType<typeof reduceAll> = { score: {}, scores: [] };
  if (scoresEntry(e.status) && e.player_status !== 'deleted') {
    const entrant = (await entrantContextFor(db, sc.row.id, e.player_id, now))!;
    mergeWinners(winners, mapForContest(sc.cc, await contestContacts(db, sc, e.player_id), entrant));
    reduced = reduceAll(sc, winners, entrant);
  }
  return {
    winners,
    reduced,
    result: {
      playerId: e.player_id,
      callsign: e.callsign,
      status: e.status,
      credits: [...winners.values()].sort(byKey),
      scores: reduced.scores.map((s) => canonicalScore(sc, s)).sort(byBoard),
    },
  };
}

export async function rebuildContest(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  now: number,
): Promise<ContestResults & { sc: ScoringContest; winners: Map<number, Winners>; reduced: Map<number, ReturnType<typeof reduceAll>> }> {
  const loaded = await getContest(db, contestId);
  if (!loaded) throw new Error(`No contest ${contestId}.`);
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const entrants: EntrantResult[] = [];
  const winners = new Map<number, Winners>();
  const reduced = new Map<number, ReturnType<typeof reduceAll>>();
  for (const e of await entriesOf(db, contestId)) {
    const r = await rebuildEntrant(db, sc, e, now);
    entrants.push(r.result);
    winners.set(e.player_id, r.winners);
    reduced.set(e.player_id, r.reduced);
  }
  return { contestId, entrants, sc, winners, reduced };
}

interface ScoreRow {
  player_id: number;
  board: string;
  total: number;
  entities: number;
  credits: number;
  reached_at: number | null;
  completed_at: number | null;
  breakdown_json: string;
  bonuses_json: string;
  versions_json: string;
  engine_version: string;
  rules_hash: string;
}

/** What is stored now, in the same canonical shape. */
export async function storedContest(db: D1Database, contestId: string): Promise<ContestResults> {
  const credits = (
    await db
      .prepare('SELECT player_id, board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE contest_id = ?1')
      .bind(contestId)
      .all<Parameters<typeof creditFromRow>[0] & { player_id: number }>()
  ).results;
  const scores = (
    await db
      .prepare(
        'SELECT player_id, board, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash FROM scores WHERE contest_id = ?1',
      )
      .bind(contestId)
      .all<ScoreRow>()
  ).results;
  const entrants: EntrantResult[] = [];
  const players = new Set([...credits.map((c) => c.player_id), ...scores.map((s) => s.player_id)]);
  for (const e of await entriesOf(db, contestId)) players.add(e.player_id);
  const meta = new Map((await entriesOf(db, contestId)).map((e) => [e.player_id, e]));
  for (const p of [...players].sort((a, b) => a - b)) {
    entrants.push({
      playerId: p,
      callsign: meta.get(p)?.callsign ?? `#${p}`,
      status: meta.get(p)?.status ?? 'none',
      credits: credits
        .filter((c) => c.player_id === p)
        .map(creditFromRow)
        .sort(byKey),
      scores: scores
        .filter((s) => s.player_id === p)
        .map((s) => ({
          board: s.board,
          total: s.total,
          entities: s.entities,
          credits: s.credits,
          reachedAt: s.reached_at,
          completedAt: s.completed_at,
          breakdown: s.breakdown_json,
          bonuses: s.bonuses_json,
          versions: s.versions_json,
          engineVersion: s.engine_version,
          rulesHash: s.rules_hash,
        }))
        .sort(byBoard),
    });
  }
  return { contestId, entrants };
}

export interface Difference {
  callsign: string;
  what: 'credit' | 'score';
  board: string;
  key?: string;
  stored: unknown;
  rebuilt: unknown;
}

/** Differences between two canonical results; empty means byte-identical. */
export function compareResults(stored: ContestResults, rebuilt: ContestResults): Difference[] {
  const out: Difference[] = [];
  const s = new Map(stored.entrants.map((e) => [e.playerId, e]));
  const r = new Map(rebuilt.entrants.map((e) => [e.playerId, e]));
  for (const p of [...new Set([...s.keys(), ...r.keys()])].sort((a, b) => a - b)) {
    const a = s.get(p);
    const b = r.get(p);
    const callsign = (b ?? a)!.callsign;
    const ac = new Map((a?.credits ?? []).map((c) => [winnerKey(c), canonicalJson(c)]));
    const bc = new Map((b?.credits ?? []).map((c) => [winnerKey(c), canonicalJson(c)]));
    for (const k of [...new Set([...ac.keys(), ...bc.keys()])].sort())
      if (ac.get(k) !== bc.get(k))
        out.push({
          callsign,
          what: 'credit',
          board: k.slice(0, k.indexOf('|')),
          key: k.slice(k.indexOf('|') + 1),
          stored: ac.get(k) ?? null,
          rebuilt: bc.get(k) ?? null,
        });
    const as = new Map((a?.scores ?? []).map((x) => [x.board, canonicalJson(x)]));
    const bs = new Map((b?.scores ?? []).map((x) => [x.board, canonicalJson(x)]));
    for (const k of [...new Set([...as.keys(), ...bs.keys()])].sort())
      if (as.get(k) !== bs.get(k)) out.push({ callsign, what: 'score', board: k, stored: as.get(k) ?? null, rebuilt: bs.get(k) ?? null });
  }
  return out;
}

/** Canonical JSON of a contest's results (what "byte for byte" compares). */
export const canonicalResults = (r: ContestResults) => canonicalJson(r.entrants.map((e) => ({ player: e.playerId, credits: e.credits, scores: e.scores })));

/** Stored scores computed by another engine version or rules hash than the current ones. */
export async function staleScores(
  db: D1Database,
  contestId: string,
  engineVersion: string,
  rulesHash: string,
): Promise<{ callsign: string; board: string; engineVersion: string; rulesHash: string }[]> {
  return (
    await db
      .prepare(
        `SELECT p.callsign, s.board, s.engine_version AS engineVersion, s.rules_hash AS rulesHash FROM scores s JOIN players p ON p.id = s.player_id
          WHERE s.contest_id = ?1 AND (s.engine_version <> ?2 OR s.rules_hash <> ?3) ORDER BY p.callsign, s.board`,
      )
      .bind(contestId, engineVersion, rulesHash)
      .all<{ callsign: string; board: string; engineVersion: string; rulesHash: string }>()
  ).results;
}

/** Writes a rebuild over the stored results, in batches of at most 500 statements. Returns statements run. */
/**
 * Re-scores only the given entrants from their stored contacts and writes their credits and scores
 * (007 corrections, research R9: entrants with a newly disallowed contact; everyone else keeps
 * their scores). Runs in the organiser's command, never in a request. Returns statements run.
 */
export async function rescoreEntrants(db: D1Database, refStore: RefStore, contestId: string, playerIds: readonly number[], now: number): Promise<number> {
  const loaded = await getContest(db, contestId);
  if (!loaded || !playerIds.length) return 0;
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const want = new Set(playerIds);
  const stmts: D1PreparedStatement[] = [];
  for (const e of (await entriesOf(db, contestId)).filter((x) => want.has(x.player_id))) {
    const r = await rebuildEntrant(db, sc, e, now);
    const before = await storedWinners(db, contestId, e.player_id);
    stmts.push(
      ...applyDiffStmts(db, contestId, e.player_id, diffWinners(before, r.winners)),
      ...writeScoresStmts(db, sc, e.player_id, r.reduced, now, e.callsign),
    );
  }
  for (let i = 0; i < stmts.length; i += 500) await db.batch(stmts.slice(i, i + 500));
  return stmts.length;
}

export async function applyRebuild(db: D1Database, rebuilt: Awaited<ReturnType<typeof rebuildContest>>, now: number): Promise<number> {
  const stored = await storedContest(db, rebuilt.contestId);
  const stmts: D1PreparedStatement[] = [];
  for (const e of stored.entrants) {
    const before: Winners = new Map(e.credits.map((c) => [winnerKey(c), c]));
    const after = rebuilt.winners.get(e.playerId) ?? new Map();
    stmts.push(...applyDiffStmts(db, rebuilt.contestId, e.playerId, diffWinners(before, after)));
    stmts.push(...writeScoresStmts(db, rebuilt.sc, e.playerId, rebuilt.reduced.get(e.playerId) ?? { score: {}, scores: [] }, now, e.callsign));
  }
  stmts.push(
    db
      .prepare(
        "UPDATE scoring_jobs SET status = 'done', state_json = NULL, cursor = NULL, finished_at = ?2, updated_at = ?2 WHERE contest_id = ?1 AND status IN ('pending', 'running')",
      )
      .bind(rebuilt.contestId, now),
    db.prepare('UPDATE rescore_requests SET done_at = ?2 WHERE contest_id = ?1 AND done_at IS NULL').bind(rebuilt.contestId, now),
  );
  for (let i = 0; i < stmts.length; i += 500) await db.batch(stmts.slice(i, i + 500));
  return stmts.length;
}
