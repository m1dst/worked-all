/**
 * Scores from winning credits (005 T023; research R5). `reduceContest` reduces every board of one
 * entrant's contest with the engine's `reduceBoard` and writes `scores` with the versions that
 * produced them (constitution V). Ranks are computed at read time (006, `rankBoard`).
 * `finishContest` is the idempotent `POST /imports/:id/finish` step.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { importStatus } from '@sdarc/radio-kit/imports';
import { isOnBoard, reduceBoard, type EntrantContext, type Score } from '@worked-all/rules-engine';
import { getContest } from '../contests/store.js';
import { entrantContextFor } from '../entries/service.js';
import { getEntry } from '../entries/store.js';
import { codes } from '../http/errors.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom, type ScoringContest } from './contest-cache.js';
import { mainBoard, newCreditsOf, scores } from './store.js';
import { storedWinners, type Winners } from './winners.js';

export interface ReducedScores {
  /** Board id → total, for the boards the entrant is on. */
  score: Record<string, number>;
  scores: Score[];
}

/**
 * Scores for every board of the contest from `winners`. Boards the entrant isn't on are skipped,
 * and an entrant with no credits at all has no score rows (every path, incremental or rebuild,
 * applies this same rule).
 */
export function reduceAll(sc: ScoringContest, winners: Winners, entrant: EntrantContext): ReducedScores {
  const scores: Score[] = [];
  const score: Record<string, number> = {};
  if (winners.size === 0) return { score, scores };
  for (const b of sc.cc.contest.leaderboards) {
    if (!isOnBoard(sc.cc, b.id, entrant)) continue;
    const s = reduceBoard(sc.cc, b.id, winners.values(), entrant);
    scores.push(s);
    score[b.id] = s.total;
  }
  return { score, scores };
}

/** Statements replacing the entrant's `scores` rows for a contest. */
export function writeScoresStmts(db: D1Database, sc: ScoringContest, playerId: number, reduced: ReducedScores, now: number): D1PreparedStatement[] {
  const versions = canonicalJson(sc.versions);
  const rows = reduced.scores.map((s) => ({
    b: s.board,
    t: s.total,
    e: s.entities,
    c: s.credits,
    r: s.reachedAt,
    d: s.completedAt ?? null,
    k: canonicalJson(s.breakdown),
    n: canonicalJson(s.bonuses),
  }));
  return [
    db
      .prepare("DELETE FROM scores WHERE contest_id = ?1 AND player_id = ?2 AND board NOT IN (SELECT json_extract(value, '$.b') FROM json_each(?3))")
      .bind(sc.row.id, playerId, JSON.stringify(rows)),
    db
      .prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         SELECT ?1, json_extract(value, '$.b'), ?2, json_extract(value, '$.t'), json_extract(value, '$.e'), json_extract(value, '$.c'), json_extract(value, '$.r'),
                json_extract(value, '$.d'), json_extract(value, '$.k'), json_extract(value, '$.n'), ?4, ?5, ?6, ?7
           FROM json_each(?3) WHERE true
         ON CONFLICT (contest_id, board, player_id) DO UPDATE SET total = excluded.total, entities = excluded.entities, credits = excluded.credits,
           reached_at = excluded.reached_at, completed_at = excluded.completed_at, breakdown_json = excluded.breakdown_json, bonuses_json = excluded.bonuses_json,
           versions_json = excluded.versions_json, engine_version = excluded.engine_version, rules_hash = excluded.rules_hash, computed_at = excluded.computed_at`,
      )
      .bind(sc.row.id, playerId, JSON.stringify(rows), versions, sc.engineVersion, sc.rulesHash, now),
  ];
}

/** Re-reduces an entrant's contest from the stored credits. Returns null when there's no active entry. */
export async function reduceContest(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  playerId: number,
  now: number,
): Promise<(ReducedScores & { sc: ScoringContest }) | null> {
  const loaded = await getContest(db, contestId);
  const entry = await getEntry(db, contestId, playerId);
  if (!loaded || !scores(entry?.status)) return null;
  const entrant = await entrantContextFor(db, contestId, playerId, now);
  if (!entrant) return null;
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const reduced = reduceAll(sc, await storedWinners(db, contestId, playerId), entrant);
  await db.batch(writeScoresStmts(db, sc, playerId, reduced, now));
  return { ...reduced, sc };
}

export interface FinishResult {
  contest: { id: string; score: Record<string, number>; newCredits: number; held?: string; job?: { id: number } } | null;
  pending: string[];
}

/**
 * Finishes one contest of a completed import (the given one, else the next pending). Pending =
 * contests the import touched whose scores weren't computed since it completed. Idempotent.
 */
export async function finishContest(
  db: D1Database,
  refStore: RefStore,
  importId: string,
  playerId: number,
  contestId: string | undefined,
  now: number,
): Promise<FinishResult> {
  const imp = await importStatus(db, importId, playerId);
  if (!imp) throw codes.fail('NOT_FOUND', 'No such upload.');
  if (imp.status !== 'completed')
    throw codes.fail('IMPORT_NOT_COMPLETE', 'This upload is still being received. Send the remaining batches first.', { batchesReceived: imp.batchesReceived });
  const completedAt = Date.parse(imp.completedAt!) / 1000;
  const pendingOf = async () => {
    if (!imp.affectedScopes.length) return [];
    const r = await db
      .prepare(
        `SELECT j.value AS id FROM json_each(?3) j
          WHERE EXISTS (SELECT 1 FROM entries e WHERE e.contest_id = j.value AND e.player_id = ?1 AND e.status IN ('active', 'withdrawn'))
            AND NOT EXISTS (SELECT 1 FROM scores s WHERE s.contest_id = j.value AND s.player_id = ?1 AND s.computed_at >= ?2)
          ORDER BY j.value`,
      )
      .bind(playerId, completedAt, JSON.stringify(imp.affectedScopes))
      .all<{ id: string }>();
    return r.results.map((x) => x.id);
  };
  const id = contestId ?? (await pendingOf())[0];
  if (!id) return { contest: null, pending: [] };
  if (!imp.affectedScopes.includes(id)) throw codes.fail('NOT_FOUND', 'This upload has no contacts for that contest.');

  const job = await db
    .prepare("SELECT id FROM scoring_jobs WHERE contest_id = ?1 AND player_id = ?2 AND status IN ('pending', 'running')")
    .bind(id, playerId)
    .first<{ id: number }>();
  if (job) return { contest: { id, score: {}, newCredits: 0, job }, pending: (await pendingOf()).filter((p) => p !== id) };

  const reduced = await reduceContest(db, refStore, id, playerId, now);
  if (!reduced) {
    const entry = await getEntry(db, id, playerId);
    return { contest: { id, score: {}, newCredits: 0, held: entry?.status ?? 'not-entered' }, pending: (await pendingOf()).filter((p) => p !== id) };
  }
  const newCredits = await newCreditsOf(db, id, mainBoard(reduced.sc.cc.contest), playerId, importId);
  return { contest: { id, score: reduced.score, newCredits }, pending: (await pendingOf()).filter((p) => p !== id) };
}
