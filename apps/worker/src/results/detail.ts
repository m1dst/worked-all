/**
 * 034 (research R9, contracts/cli.md): the detail-only backfill for contests scored before 034.
 * From the stored winning credits it works out each period board's detail with the engine's
 * `boardDetail` (the score writer's own path) and fills:
 * - `scores.detail_json` where it is missing or different;
 * - `result_rows.detail_json` of the current revision only where it is missing (a revision's
 *   stored detail is never replaced).
 * It never touches a total, rank, award, certificate or revision (constitution V, ADR-0033).
 */
import { boardDetail, detailFor, type CandidateCredit } from '@worked-all/rules-engine';
import { getContest } from '../contests/store.js';
import { bumpScoresStmt } from '../public/versions.js';
import { AdjustError } from './adjust.js';

export interface DetailFill {
  playerId: number;
  board: string;
  detail: string;
}

export interface DetailPlan {
  contest: string;
  /** The current results revision, or null before results. */
  revision: number | null;
  scores: DetailFill[];
  resultRows: DetailFill[];
}

interface CreditRow {
  player_id: number;
  board: string;
  key: string;
  fingerprint: string;
  qso_at: number;
  call: string;
  points: number;
  multiplier_label: string | null;
}

/** What the backfill would fill in one contest; null when the contest doesn't exist. */
export async function planDetail(db: D1Database, contestId: string): Promise<DetailPlan | null> {
  const loaded = await getContest(db, contestId);
  if (!loaded) return null;
  const busy = await db
    .prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE contest_id = ?1 AND status IN ('pending', 'running')")
    .bind(contestId)
    .first<{ n: number }>();
  if (busy!.n > 0) throw new AdjustError('SCORING_BUSY', 'Scoring is in progress; try again when it finishes.');
  const contest = loaded.contest;
  const boards = contest.leaderboards.filter((b) => detailFor(contest, b.id)).map((b) => b.id);
  const plan: DetailPlan = { contest: contestId, revision: null, scores: [], resultRows: [] };
  if (!boards.length) return plan;
  const inBoards = JSON.stringify(boards);
  const [credits, scores, revision] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        'SELECT player_id, board, key, fingerprint, qso_at, call, points, multiplier_label FROM credits WHERE contest_id = ?1 AND board IN (SELECT value FROM json_each(?2))',
      )
      .bind(contestId, inBoards),
    db
      .prepare('SELECT player_id, board, detail_json FROM scores WHERE contest_id = ?1 AND board IN (SELECT value FROM json_each(?2))')
      .bind(contestId, inBoards),
    db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(contestId),
  ]);
  const byKey = new Map<string, CandidateCredit[]>();
  for (const r of credits!.results as unknown as CreditRow[]) {
    const c: CandidateCredit = { board: r.board, key: r.key, qsoAt: r.qso_at, fingerprint: r.fingerprint, call: r.call, points: r.points, dims: {} };
    if (r.multiplier_label !== null) c.multiplierLabel = r.multiplier_label;
    const k = `${r.player_id}|${r.board}`;
    (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(c);
  }
  const detailOf = (playerId: number, board: string): string | null => {
    const d = boardDetail(contest, board, byKey.get(`${playerId}|${board}`) ?? []);
    return d ? JSON.stringify(d) : null;
  };
  for (const s of scores!.results as { player_id: number; board: string; detail_json: string | null }[]) {
    const d = detailOf(s.player_id, s.board);
    if (d !== null && d !== s.detail_json) plan.scores.push({ playerId: s.player_id, board: s.board, detail: d });
  }
  plan.revision = (revision!.results[0] as { r: number | null } | undefined)?.r ?? null;
  if (plan.revision !== null) {
    const rows = (
      await db
        .prepare(
          'SELECT player_id, board FROM result_rows WHERE contest_id = ?1 AND revision = ?2 AND detail_json IS NULL AND board IN (SELECT value FROM json_each(?3))',
        )
        .bind(contestId, plan.revision, inBoards)
        .all<{ player_id: number; board: string }>()
    ).results;
    for (const r of rows) {
      const d = detailOf(r.player_id, r.board);
      if (d !== null) plan.resultRows.push({ playerId: r.player_id, board: r.board, detail: d });
    }
  }
  return plan;
}

/** Statements applying a plan, each guarded as planned, then the contest's public version. Empty when there is nothing to fill. */
export function applyDetailStmts(db: D1Database, plan: DetailPlan, now: number): D1PreparedStatement[] {
  if (!plan.scores.length && !plan.resultRows.length) return [];
  return [
    ...plan.scores.map((f) =>
      db
        .prepare('UPDATE scores SET detail_json = ?4 WHERE contest_id = ?1 AND player_id = ?2 AND board = ?3')
        .bind(plan.contest, f.playerId, f.board, f.detail),
    ),
    ...plan.resultRows.map((f) =>
      db
        .prepare('UPDATE result_rows SET detail_json = ?5 WHERE contest_id = ?1 AND revision = ?2 AND player_id = ?3 AND board = ?4 AND detail_json IS NULL')
        .bind(plan.contest, plan.revision, f.playerId, f.board, f.detail),
    ),
    bumpScoresStmt(db, plan.contest, now),
  ];
}
