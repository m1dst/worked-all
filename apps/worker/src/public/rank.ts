/**
 * Ranking stored or computed scores with the engine's `rankBoard`, given only the rules document
 * (006 research R3). Pure, with no database or cache code, so the Worker, 008's preview and the
 * playground (010) share it.
 */
import { rankBoard, type BonusAward, type CompiledContest, type Contest, type Score, type Standing } from '@worked-all/rules-engine';

/** One entrant's stored score row (the `scores` table joined with the entrant). */
export interface RankInputRow {
  player_id: number;
  callsign: string;
  grp: string | null;
  first_upload_at: number | null;
  total: number;
  entities: number;
  credits: number;
  reached_at: number | null;
  completed_at: number | null;
  breakdown_json: string;
  bonuses_json: string;
  /** Judges' points (007), already included in `total`. */
  adjustment?: number;
}

export interface RankedRow extends Standing {
  callsign: string;
  group: string | null;
  playerId: number;
  adjustment: number;
}

/**
 * Ranks rows with the engine's `rankBoard`. Ranking never reads the breakdowns, so
 * `{ breakdowns: false }` skips parsing them (the standings of a 17-board contest).
 */
export function rankScores(contest: Contest, boardId: string, rows: readonly RankInputRow[], opts: { breakdowns?: boolean } = {}): RankedRow[] {
  const withBreakdowns = opts.breakdowns ?? true;
  const byId = new Map(rows.map((r) => [String(r.player_id), r]));
  const scores: Score[] = rows.map((r) => ({
    entrantId: String(r.player_id),
    board: boardId,
    total: r.total,
    breakdown: withBreakdowns ? (JSON.parse(r.breakdown_json) as Record<string, number>) : {},
    entities: r.entities,
    bonuses: JSON.parse(r.bonuses_json) as BonusAward[],
    reachedAt: r.reached_at,
    credits: r.credits,
    ...(r.completed_at !== null ? { completedAt: r.completed_at } : {}),
  }));
  const firstUploadAt = Object.fromEntries(rows.map((r) => [String(r.player_id), r.first_upload_at]));
  // rankBoard reads only `contest` (ranking rules and bonuses).
  const rulesOnly = { contest } as unknown as CompiledContest;
  return rankBoard(rulesOnly, boardId, scores, { firstUploadAt }).map((s) => {
    const r = byId.get(s.entrantId)!;
    return { ...s, callsign: r.callsign, group: r.grp, playerId: r.player_id, adjustment: r.adjustment ?? 0 };
  });
}
