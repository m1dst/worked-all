/**
 * Recent activity (006 research R5): when an upload is finished for a contest, up to 10 lines for
 * the credits on the entrant's main board that this upload's contacts newly hold, as the engine's
 * credit label ("Andorra · 6m · Voice"). Never a worked callsign or a contact time. Rebuilds and
 * jobs write none; the last 200 lines per contest are kept.
 */
import { creditLabel, type CompiledContest, type Scalar } from '@worked-all/rules-engine';

const PER_UPLOAD = 10;
const KEEP = 200;

/** Statements recording an upload's new main-board credits. */
export async function activityStmts(
  db: D1Database,
  cc: CompiledContest,
  contestId: string,
  board: string,
  playerId: number,
  importId: string,
  now: number,
): Promise<D1PreparedStatement[]> {
  const credits = (
    await db
      .prepare(
        `SELECT c.dims_json FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint
          WHERE c.contest_id = ?1 AND c.board = ?2 AND c.player_id = ?3 AND k.first_import_id = ?4 AND c.key NOT LIKE '#%'
          ORDER BY c.qso_at DESC, c.key LIMIT ?5`,
      )
      .bind(contestId, board, playerId, importId, PER_UPLOAD)
      .all<{ dims_json: string }>()
  ).results;
  if (!credits.length) return [];
  const labels = credits.map((c) => creditLabel(cc, board, JSON.parse(c.dims_json) as Record<string, Scalar>).slice(0, 120));
  return [
    db
      .prepare('INSERT INTO activity (contest_id, player_id, at, label) SELECT ?1, ?2, ?3, value FROM json_each(?4)')
      .bind(contestId, playerId, now, JSON.stringify(labels.reverse())),
    db
      .prepare('DELETE FROM activity WHERE contest_id = ?1 AND id NOT IN (SELECT id FROM activity WHERE contest_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2)')
      .bind(contestId, KEEP),
  ];
}

export interface ActivityLine {
  contest: string;
  callsign: string;
  label: string;
  on: string;
}

/** The latest lines, for active entries of non-deleted players on a draft-free contest. */
export async function recentActivity(db: D1Database, opts: { contestId?: string; limit: number }): Promise<ActivityLine[]> {
  // CROSS JOIN keeps activity as the outer loop, walked newest first by its index, so the query
  // stops after `limit` shown lines instead of scanning every entry (SQLite won't reorder it).
  const join = `CROSS JOIN entries e ON e.contest_id = a.contest_id AND e.player_id = a.player_id AND e.status = 'active'
           CROSS JOIN players p ON p.id = a.player_id AND p.status <> 'deleted'
           CROSS JOIN contests c ON c.id = a.contest_id AND c.status <> 'draft'`;
  const stmt = opts.contestId
    ? db
        .prepare(`SELECT a.contest_id, p.callsign, a.label, a.at FROM activity a ${join} WHERE a.contest_id = ?1 ORDER BY a.at DESC, a.id DESC LIMIT ?2`)
        .bind(opts.contestId, opts.limit)
    : db.prepare(`SELECT a.contest_id, p.callsign, a.label, a.at FROM activity a ${join} ORDER BY a.at DESC, a.id DESC LIMIT ?1`).bind(opts.limit);
  const rows = (await stmt.all<{ contest_id: string; callsign: string; label: string; at: number }>()).results;
  return rows.map((r) => ({ contest: r.contest_id, callsign: r.callsign, label: r.label, on: new Date(r.at * 1000).toISOString().slice(0, 10) }));
}
