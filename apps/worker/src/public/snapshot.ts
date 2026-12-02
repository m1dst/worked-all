/**
 * Weekly rank snapshots for movement arrows (006 research R4). The scheduled `snapshot` job runs on
 * Mondays at 00:00 UTC, one contest per invocation, for contests that can still change (open,
 * closed, judging); final contests keep their last snapshot. Each contest's snapshot bumps its
 * score version so cached boards show the new movement.
 */
import type { Contest } from '@worked-all/rules-engine';
import type { JobResult } from '../refdata/jobs.js';
import { rankScores, scoreRowsByBoard } from './boards.js';
import { bumpScoresStmt } from './versions.js';

/** ISO week, e.g. "2027-W09". */
export function isoWeek(now: number): string {
  const d = new Date(now * 1000);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum); // the Thursday of this week decides its year
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Stores this week's ranks for every visible board of one contest. Returns rows written. */
export async function snapshotContest(db: D1Database, contestId: string, now: number): Promise<number> {
  const c = await db.prepare('SELECT rules_json FROM contests WHERE id = ?1').bind(contestId).first<{ rules_json: string }>();
  if (!c) return 0;
  const contest = JSON.parse(c.rules_json) as Contest;
  const week = isoWeek(now);
  const stmts: D1PreparedStatement[] = [];
  let n = 0;
  const byBoard = await scoreRowsByBoard(db, contestId);
  for (const b of contest.leaderboards.filter((x) => !x.hidden)) {
    const ranked = rankScores(contest, b.id, byBoard.get(b.id) ?? []);
    n += ranked.length;
    stmts.push(db.prepare('DELETE FROM rank_snapshots WHERE contest_id = ?1 AND board = ?2 AND week = ?3').bind(contestId, b.id, week));
    if (ranked.length)
      stmts.push(
        db
          .prepare(
            `INSERT INTO rank_snapshots (contest_id, board, week, player_id, rank, total)
             SELECT ?1, ?2, ?3, json_extract(value, '$.p'), json_extract(value, '$.r'), json_extract(value, '$.t') FROM json_each(?4)`,
          )
          .bind(contestId, b.id, week, JSON.stringify(ranked.map((r) => ({ p: r.playerId, r: r.rank, t: r.score.total })))),
      );
  }
  stmts.push(bumpScoresStmt(db, contestId, now));
  await db.batch(stmts);
  return n;
}

/** The scheduled step: one contest per invocation, cursor = the next contest id. */
export async function snapshotStep(db: D1Database, now: number, cursor: string | null, only?: string): Promise<JobResult> {
  const ids = (
    await db
      .prepare(`SELECT id FROM contests WHERE status IN ('open', 'closed', 'judging') ${only ? 'AND id = ?2' : ''} AND id > ?1 ORDER BY id`)
      .bind(cursor ?? '', ...(only ? [only] : []))
      .all<{ id: string }>()
  ).results.map((r) => r.id);
  const id = ids[0];
  if (!id) return { outcome: 'done', counts: {}, cursor: null };
  const rows = await snapshotContest(db, id, now);
  return { outcome: 'snapshot', counts: { rows }, cursor: ids.length > 1 ? id : null, again: ids.length > 1 };
}
