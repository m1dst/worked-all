/**
 * Scores from winning credits (005 T023; research R5). `reduceContest` reduces every board of one
 * entrant's contest with the engine's `reduceBoard` and writes `scores` with the versions that
 * produced them (constitution V). Ranks are computed at read time (006, `rankBoard`).
 * `finishContest` is the idempotent `POST /imports/:id/finish` step.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { importStatus } from '@sdarc/radio-kit/imports';
import { reduceAll, type ReducedScores } from './reduce-all.js';
import { getContest } from '../contests/store.js';
import { entrantContextFor } from '../entries/service.js';
import { getEntry } from '../entries/store.js';
import { codes } from '../http/errors.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom, type ScoringContest } from './contest-cache.js';
import { mainBoard, newCreditsOf, scores } from './store.js';
import { storedWinners } from './winners.js';
import { createJob } from './jobs.js';
import { bumpScoresStmt } from '../public/versions.js';
import { activityStmts } from '../public/activity.js';
import { improvedStmt } from '../activity/fold.js';
import { lookup } from '@sdarc/radio-kit/dxcc';

export { reduceAll, type ReducedScores } from './reduce-all.js';

/**
 * Statements replacing the entrant's `scores` rows for a contest, and keeping their entry's home
 * country (028: the entity of their registered `callsign` by the contest's country file, for the
 * flag beside it; NULL when the callsign has none). The last statement changes no row when the
 * home country is already right.
 */
export function writeScoresStmts(
  db: D1Database,
  sc: ScoringContest,
  playerId: number,
  reduced: ReducedScores,
  now: number,
  callsign: string | null,
): D1PreparedStatement[] {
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
    x: reduced.detail?.[s.board] ? JSON.stringify(reduced.detail[s.board]) : null,
  }));
  return [
    bumpScoresStmt(db, sc.row.id, now),
    db
      .prepare("DELETE FROM scores WHERE contest_id = ?1 AND player_id = ?2 AND board NOT IN (SELECT json_extract(value, '$.b') FROM json_each(?3))")
      .bind(sc.row.id, playerId, JSON.stringify(rows)),
    db
      .prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, detail_json, versions_json, engine_version, rules_hash, computed_at)
         SELECT ?1, json_extract(value, '$.b'), ?2, json_extract(value, '$.t'), json_extract(value, '$.e'), json_extract(value, '$.c'), json_extract(value, '$.r'),
                json_extract(value, '$.d'), json_extract(value, '$.k'), json_extract(value, '$.n'), json_extract(value, '$.x'), ?4, ?5, ?6, ?7
           FROM json_each(?3) WHERE true
         ON CONFLICT (contest_id, board, player_id) DO UPDATE SET total = excluded.total, entities = excluded.entities, credits = excluded.credits,
           reached_at = excluded.reached_at, completed_at = excluded.completed_at, breakdown_json = excluded.breakdown_json, bonuses_json = excluded.bonuses_json, detail_json = excluded.detail_json,
           versions_json = excluded.versions_json, engine_version = excluded.engine_version, rules_hash = excluded.rules_hash, computed_at = excluded.computed_at`,
      )
      .bind(sc.row.id, playerId, JSON.stringify(rows), versions, sc.engineVersion, sc.rulesHash, now),
    db
      .prepare('UPDATE entries SET home_entity = ?3 WHERE contest_id = ?1 AND player_id = ?2 AND home_entity IS NOT ?3')
      .bind(sc.row.id, playerId, homeEntity(sc, callsign)),
  ];
}

/** The callsign's DXCC entity (its primary prefix) by the contest's country file, or null. */
function homeEntity(sc: ScoringContest, callsign: string | null): string | null {
  if (!callsign) return null;
  const r = lookup(sc.cc.ref.countryTable, callsign);
  return r.kind === 'entity' ? r.entity.primaryPrefix : null;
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
  await db.batch(writeScoresStmts(db, sc, playerId, reduced, now, entrant.callsign));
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
  // Contests this upload touched, plus (replace) the contests it replaces.
  const touched = [...new Set([...imp.affectedScopes, ...(imp.mode === 'replace' ? imp.scopes : [])])].sort();
  const finished = async () =>
    new Map(
      (
        await db
          .prepare('SELECT contest_id, job_id FROM import_finishes WHERE import_id = ?1')
          .bind(importId)
          .all<{ contest_id: string; job_id: number | null }>()
      ).results.map((r) => [r.contest_id, r.job_id]),
    );
  const done = await finished();
  const pending = () => touched.filter((t) => !done.has(t));
  const id = contestId ?? pending()[0];
  if (!id) return { contest: null, pending: [] };
  if (!touched.includes(id)) throw codes.fail('NOT_FOUND', 'This upload has no contacts for that contest.');
  const rest = () => pending().filter((p) => p !== id);
  const mark = (jobId: number | null) =>
    db.prepare('INSERT OR IGNORE INTO import_finishes (import_id, contest_id, job_id, finished_at) VALUES (?1, ?2, ?3, ?4)').bind(importId, id, jobId, now);

  const job = await db
    .prepare("SELECT id FROM scoring_jobs WHERE contest_id = ?1 AND player_id = ?2 AND status IN ('pending', 'running')")
    .bind(id, playerId)
    .first<{ id: number }>();

  // Replace: rebuild the contest once for this upload (its exclusions were written at completion).
  if (imp.mode === 'replace' && imp.scopes.includes(id) && !done.has(id)) {
    const created = await createJob(db, { contestId: id, playerId, cause: 'replace', now });
    await mark(created.id).run();
    done.set(id, created.id);
    return { contest: { id, score: {}, newCredits: 0, job: { id: created.id } }, pending: rest() };
  }
  if (job) {
    await mark(job.id).run();
    done.set(id, job.id);
    return { contest: { id, score: {}, newCredits: 0, job }, pending: rest() };
  }

  const reduced = await reduceContest(db, refStore, id, playerId, now);
  const first = ((await mark(null).run()).meta.changes ?? 0) === 1;
  done.set(id, null);
  if (!reduced) {
    const entry = await getEntry(db, id, playerId);
    return { contest: { id, score: {}, newCredits: 0, held: entry?.status ?? 'not-entered' }, pending: rest() };
  }
  const board = reduced.scores[0]?.board ?? mainBoard(reduced.sc.cc.contest);
  const newCredits = await newCreditsOf(db, id, board, playerId, importId);
  // 006: the first finish of this upload for this contest records its new credits as activity.
  if (first && newCredits > 0) {
    // 030: counted before this finish's activity rows are written, so the member counts once a week.
    const stmts = [improvedStmt(db, id, playerId, now), ...(await activityStmts(db, reduced.sc.cc, id, board, playerId, importId, now))];
    await db.batch(stmts);
  }
  return { contest: { id, score: reduced.score, newCredits }, pending: rest() };
}
