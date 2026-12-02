/**
 * Public leaderboards (006 US1; research R3, R4, R12). Stored scores of active, non-deleted
 * entrants ranked at read time with the engine's `rankBoard`. Ranking reads only the rules
 * (tie-breaks, bonuses), so no reference data is loaded. Responses are cached by the contest's
 * score version (`cache.ts`).
 */
import { cachedJson } from './cache.js';
import { contestVersionStmt } from './versions.js';
import { rankBoard, type BonusAward, type CompiledContest, type Contest, type Score, type Standing } from '@worked-all/rules-engine';

export interface ScoreRow {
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
}

/** The board's scores for active entries of non-deleted players. */
export async function scoreRows(db: D1Database, contestId: string, boardId: string): Promise<ScoreRow[]> {
  return (
    await db
      .prepare(
        `SELECT s.player_id, p.callsign, e.grp, e.first_upload_at, s.total, s.entities, s.credits, s.reached_at, s.completed_at, s.breakdown_json, s.bonuses_json
           FROM scores s JOIN entries e ON e.contest_id = s.contest_id AND e.player_id = s.player_id JOIN players p ON p.id = s.player_id
          WHERE s.contest_id = ?1 AND s.board = ?2 AND e.status = 'active' AND p.status <> 'deleted'`,
      )
      .bind(contestId, boardId)
      .all<ScoreRow>()
  ).results;
}

/**
 * Every board's scores for active entries of non-deleted players, by board: the contest's scores
 * and its active entrants read once each (two queries), so a page that ranks many boards (an
 * entrant on 17 boards, the weekly snapshot) doesn't re-read entries and players per board.
 */
export async function scoreRowsByBoard(db: D1Database, contestId: string): Promise<Map<string, ScoreRow[]>> {
  const [scores, people] = await db.batch([
    db
      .prepare(`SELECT board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json FROM scores WHERE contest_id = ?1`)
      .bind(contestId),
    db
      .prepare(
        `SELECT p.id, p.callsign, e.grp, e.first_upload_at FROM entries e JOIN players p ON p.id = e.player_id
          WHERE e.contest_id = ?1 AND e.status = 'active' AND p.status <> 'deleted'`,
      )
      .bind(contestId),
  ]);
  const who = new Map((people!.results as { id: number; callsign: string; grp: string | null; first_upload_at: number | null }[]).map((p) => [p.id, p]));
  const out = new Map<string, ScoreRow[]>();
  for (const s of scores!.results as (Omit<ScoreRow, 'callsign' | 'grp' | 'first_upload_at'> & { board: string })[]) {
    const p = who.get(s.player_id);
    if (!p) continue;
    const { board, ...rest } = s;
    const row: ScoreRow = { ...rest, callsign: p.callsign, grp: p.grp, first_upload_at: p.first_upload_at };
    const list = out.get(board);
    if (list) list.push(row);
    else out.set(board, [row]);
  }
  return out;
}

/** Each visible board's entrant count and each entrant's rank and total, by player id. */
export interface Standings {
  boards: Record<string, { entrants: number; rows: Record<string, [rank: number, total: number]> }>;
}

export async function standingsView(db: D1Database, contest: Contest, contestId: string): Promise<Standings> {
  const byBoard = await scoreRowsByBoard(db, contestId);
  const boards: Standings['boards'] = {};
  for (const b of contest.leaderboards.filter((x) => !x.hidden)) {
    const ranked = rankScores(contest, b.id, byBoard.get(b.id) ?? [], { breakdowns: false });
    boards[b.id] = { entrants: ranked.length, rows: Object.fromEntries(ranked.map((r) => [String(r.playerId), [r.rank, r.score.total]])) };
  }
  return { boards };
}

/**
 * The contest's standings from the versioned cache: rebuilt once per score write and shared by
 * every entrant page and the contest's overview.
 */
export async function cachedStandings(db: D1Database, contest: Contest, contestId: string, now: number): Promise<Standings> {
  return JSON.parse(
    await cachedJson(db, `standings:${contestId}`, contestVersionStmt(db, contestId), () => standingsView(db, contest, contestId), now),
  ) as Standings;
}

export interface RankedRow extends Standing {
  callsign: string;
  group: string | null;
  playerId: number;
}

/**
 * Ranks rows with the engine's `rankBoard`, given only the rules document. Ranking never reads the
 * breakdowns, so `{ breakdowns: false }` skips parsing them (the standings of a 17-board contest).
 */
export function rankScores(contest: Contest, boardId: string, rows: readonly ScoreRow[], opts: { breakdowns?: boolean } = {}): RankedRow[] {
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
  // rankBoard reads only `contest` (ranking rules and bonuses); see research R3.
  const rulesOnly = { contest } as unknown as CompiledContest;
  return rankBoard(rulesOnly, boardId, scores, { firstUploadAt }).map((s) => {
    const r = byId.get(s.entrantId)!;
    return { ...s, callsign: r.callsign, group: r.grp, playerId: r.player_id };
  });
}

/** "VOICE · HF" → "Voice · HF": long all-caps group names in title case, short ones (bands, HF) kept. */
export function columnLabel(key: string): string {
  return key
    .split(' · ')
    .map((w) => (/^[A-Z]{4,}$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w))
    .join(' · ');
}

export interface BoardView {
  board: { id: string; title: string; breakdown: { key: string; label: string }[] };
  contest: { id: string; title: string; status: string; groupLabel: string | null };
  boards: { id: string; title: string }[];
  snapshotWeek: string | null;
  rows: {
    rank: number;
    callsign: string;
    group: string | null;
    total: number;
    breakdown: Record<string, number>;
    bonuses: { label: string; points: number }[];
    movement?: { kind: 'up' | 'down' | 'same' | 'new'; by?: number };
  }[];
}

/** The board as the public sees it, or null when the contest or board isn't public. */
export async function boardView(db: D1Database, contestId: string, boardId: string): Promise<BoardView | null> {
  const c = await db
    .prepare("SELECT id, title, status, rules_json FROM contests WHERE id = ?1 AND status <> 'draft'")
    .bind(contestId)
    .first<{ id: string; title: string; status: string; rules_json: string }>();
  if (!c) return null;
  const contest = JSON.parse(c.rules_json) as Contest;
  const visible = contest.leaderboards.filter((b) => !b.hidden);
  const board = visible.find((b) => b.id === boardId);
  if (!board) return null;
  const [rows, snap] = await Promise.all([
    scoreRows(db, contestId, boardId),
    db
      .prepare(
        `SELECT week, player_id, rank FROM rank_snapshots WHERE contest_id = ?1 AND board = ?2
           AND week = (SELECT MAX(week) FROM rank_snapshots WHERE contest_id = ?1 AND board = ?2)`,
      )
      .bind(contestId, boardId)
      .all<{ week: string; player_id: number; rank: number }>(),
  ]);
  const ranked = rankScores(contest, boardId, rows);
  const before = new Map(snap.results.map((s) => [s.player_id, s.rank]));
  const week = snap.results[0]?.week ?? null;
  const keys = [...new Set(ranked.flatMap((r) => Object.keys(r.score.breakdown)))].sort();
  return {
    board: { id: board.id, title: board.title, breakdown: keys.map((key) => ({ key, label: columnLabel(key) })) },
    contest: { id: c.id, title: c.title, status: c.status, groupLabel: contest.entry.groups?.label ?? null },
    boards: visible.map((b) => ({ id: b.id, title: b.title })),
    snapshotWeek: week,
    rows: ranked.map((r) => {
      const was = before.get(r.playerId);
      const movement =
        week === null
          ? undefined
          : was === undefined
            ? { kind: 'new' as const }
            : was > r.rank
              ? { kind: 'up' as const, by: was - r.rank }
              : was < r.rank
                ? { kind: 'down' as const, by: r.rank - was }
                : { kind: 'same' as const };
      return {
        rank: r.rank,
        callsign: r.callsign,
        group: contest.entry.groups ? r.group : null,
        total: r.score.total,
        breakdown: r.score.breakdown,
        bonuses: r.score.bonuses.map((b) => ({ label: b.label, points: b.points })),
        ...(movement ? { movement } : {}),
      };
    }),
  };
}
