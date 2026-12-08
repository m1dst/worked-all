/**
 * Judges' adjustments at read time (007 research R5; constitution V): `scores` keeps exactly the
 * engine's output, and every ranking applies the active points and disqualifications on top, with
 * this one pure function. Disallowed contacts are handled by exclusions and re-scoring instead
 * (research R4), so they never appear here.
 */

export interface AdjustmentRow {
  id: number;
  player_id: number;
  kind: 'disallow' | 'points' | 'disqualify';
  board: string | null;
  amount: number | null;
  phase: 'judging' | 'correction';
  published_in: number | null;
  undone_at: number | null;
}

/** In force: not undone, and made during judging or published in a correction. */
export function isActive(a: Pick<AdjustmentRow, 'undone_at' | 'phase' | 'published_in'>): boolean {
  return a.undone_at === null && (a.phase === 'judging' || a.published_in !== null);
}

/**
 * The board's rows with each entrant's points adjustments added (`adjustment`, and a total never
 * below zero) and entrants disqualified from this board or the whole contest removed.
 */
export function adjust<T extends { player_id: number; total: number }>(
  board: string,
  rows: readonly T[],
  adjustments: readonly AdjustmentRow[],
): (T & { adjustment: number })[] {
  const points = new Map<number, number>();
  const out = new Set<number>();
  for (const a of adjustments) {
    if (!isActive(a)) continue;
    if (a.kind === 'disqualify' && (a.board === null || a.board === board)) out.add(a.player_id);
    else if (a.kind === 'points' && a.board === board) points.set(a.player_id, (points.get(a.player_id) ?? 0) + (a.amount ?? 0));
  }
  return rows
    .filter((r) => !out.has(r.player_id))
    .map((r) => {
      const p = points.get(r.player_id) ?? 0;
      return { ...r, total: Math.max(0, r.total + p), adjustment: p };
    });
}

export const ADJUSTMENT_COLUMNS = 'id, player_id, kind, board, amount, phase, published_in, undone_at';

/** The statement reading a contest's points and disqualifications (≤ 100 rows; filtered by `isActive`). */
export function adjustmentsStmt(db: D1Database, contestId: string): D1PreparedStatement {
  return db.prepare(`SELECT ${ADJUSTMENT_COLUMNS} FROM adjustments WHERE contest_id = ?1 AND kind <> 'disallow' AND undone_at IS NULL`).bind(contestId);
}
