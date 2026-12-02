/**
 * Standings for a leaderboard (005 T037; read by 006): the active entries' stored scores ranked at
 * read time with the engine's `rankBoard` (competition ranking, tie-breaks, firstToComplete).
 * Withdrawn entrants keep their credits but don't appear.
 */
import { rankBoard, type BonusAward, type Score, type Standing } from '@worked-all/rules-engine';
import { getContest } from '../contests/store.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFrom } from './contest-cache.js';

export interface StandingRow extends Standing {
  callsign: string;
}

interface Row {
  player_id: number;
  callsign: string;
  first_upload_at: number | null;
  total: number;
  entities: number;
  credits: number;
  reached_at: number | null;
  completed_at: number | null;
  breakdown_json: string;
  bonuses_json: string;
}

export async function standings(db: D1Database, refStore: RefStore, contestId: string, boardId: string, now: number): Promise<StandingRow[]> {
  const loaded = await getContest(db, contestId);
  if (!loaded) return [];
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const rows = (
    await db
      .prepare(
        `SELECT s.player_id, p.callsign, e.first_upload_at, s.total, s.entities, s.credits, s.reached_at, s.completed_at, s.breakdown_json, s.bonuses_json
           FROM scores s JOIN entries e ON e.contest_id = s.contest_id AND e.player_id = s.player_id JOIN players p ON p.id = s.player_id
          WHERE s.contest_id = ?1 AND s.board = ?2 AND e.status = 'active' AND p.status <> 'deleted'`,
      )
      .bind(contestId, boardId)
      .all<Row>()
  ).results;
  const callsigns = new Map(rows.map((r) => [String(r.player_id), r.callsign]));
  const scores: Score[] = rows.map((r) => ({
    entrantId: String(r.player_id),
    board: boardId,
    total: r.total,
    breakdown: JSON.parse(r.breakdown_json) as Record<string, number>,
    entities: r.entities,
    bonuses: JSON.parse(r.bonuses_json) as BonusAward[],
    reachedAt: r.reached_at,
    credits: r.credits,
    ...(r.completed_at !== null ? { completedAt: r.completed_at } : {}),
  }));
  const firstUploadAt = Object.fromEntries(rows.map((r) => [String(r.player_id), r.first_upload_at]));
  return rankBoard(sc.cc, boardId, scores, { firstUploadAt }).map((s) => ({ ...s, callsign: callsigns.get(s.entrantId)! }));
}
