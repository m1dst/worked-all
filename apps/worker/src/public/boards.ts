/**
 * Public leaderboards (006 US1; research R3, R4, R12). Stored scores of active, non-deleted
 * entrants ranked at read time with the engine's `rankBoard`. Ranking reads only the rules
 * (tie-breaks, bonuses), so no reference data is loaded. Responses are cached by the contest's
 * score version (`cache.ts`).
 */
import { adjust, adjustmentsStmt, type AdjustmentRow } from '../results/apply.js';
import { cachedJson } from './cache.js';
import { contestVersionStmt } from './versions.js';
import type { Contest } from '@worked-all/rules-engine';
import { rankScores } from './rank.js';
import { HOME_JOIN, homeFlag } from './countries.js';
import { publicSecrets } from '../contests/secrets.js';
import { addBestFlags, periodView, rowDetail, type BoardBonuses, type PeriodView, type RowDetail } from './period-detail.js';
import type { RefStore } from '../refdata/d1-store.js';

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
  /** Judges' points on this board (007), already included in `total`. */
  adjustment: number;
  /** 027: the approved photo's version (its id), for an active entrant; only `scoreRows` reads it. */
  avatar?: number | null;
  /** 028: the entry's home country, for the flag; only `scoreRows` reads it. */
  home?: string | null;
  /** 034: the period's stored detail (JSON); only `scoreRows` reads it. */
  detail?: string | null;
}

/** 027: joins an entrant's approved photo (null for a suspended entrant), aliased `av`, to `players p`. */
export const AVATAR_JOIN = "LEFT JOIN avatars av ON av.player_id = p.id AND av.state = 'approved' AND p.status = 'active'";

type StoredRow = Omit<ScoreRow, 'adjustment'>;

/**
 * The board's scores for active entries of non-deleted players, with the judges' points and
 * disqualifications applied (007 research R5).
 */
export async function scoreRows(db: D1Database, contestId: string, boardId: string): Promise<ScoreRow[]> {
  const [rows, adjs] = await db.batch([
    db
      .prepare(
        `SELECT s.player_id, p.callsign, e.grp, e.first_upload_at, s.total, s.entities, s.credits, s.reached_at, s.completed_at, s.breakdown_json, s.bonuses_json,
                av.id AS avatar, e.home_entity AS home, s.detail_json AS detail
           FROM scores s JOIN entries e ON e.contest_id = s.contest_id AND e.player_id = s.player_id JOIN players p ON p.id = s.player_id ${AVATAR_JOIN}
          WHERE s.contest_id = ?1 AND s.board = ?2 AND e.status = 'active' AND p.status <> 'deleted'`,
      )
      .bind(contestId, boardId),
    adjustmentsStmt(db, contestId),
  ]);
  return adjust(boardId, rows!.results as StoredRow[], adjs!.results as AdjustmentRow[]);
}

/**
 * Every board's scores for active entries of non-deleted players, by board: the contest's scores
 * and its active entrants read once each (two queries), so a page that ranks many boards (an
 * entrant on 17 boards, the weekly snapshot) doesn't re-read entries and players per board.
 */
export async function scoreRowsByBoard(
  db: D1Database,
  contestId: string,
  opts: { adjustments?: readonly AdjustmentRow[] } = {},
): Promise<Map<string, ScoreRow[]>> {
  const [scores, people, adjs] = await db.batch([
    db
      .prepare(`SELECT board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json FROM scores WHERE contest_id = ?1`)
      .bind(contestId),
    db
      .prepare(
        `SELECT p.id, p.callsign, e.grp, e.first_upload_at FROM entries e JOIN players p ON p.id = e.player_id
          WHERE e.contest_id = ?1 AND e.status = 'active' AND p.status <> 'deleted'`,
      )
      .bind(contestId),
    adjustmentsStmt(db, contestId),
  ]);
  const who = new Map((people!.results as { id: number; callsign: string; grp: string | null; first_upload_at: number | null }[]).map((p) => [p.id, p]));
  const stored = new Map<string, StoredRow[]>();
  for (const s of scores!.results as (Omit<StoredRow, 'callsign' | 'grp' | 'first_upload_at'> & { board: string })[]) {
    const p = who.get(s.player_id);
    if (!p) continue;
    const { board, ...rest } = s;
    const row: StoredRow = { ...rest, callsign: p.callsign, grp: p.grp, first_upload_at: p.first_upload_at };
    const list = stored.get(board);
    if (list) list.push(row);
    else stored.set(board, [row]);
  }
  // A correction passes its own list (pending adjustments included); otherwise those in force.
  const list = opts.adjustments ?? (adjs!.results as AdjustmentRow[]);
  return new Map([...stored].map(([board, rows]) => [board, adjust(board, rows, list)]));
}

/** Each visible board's entrant count and each entrant's rank and total, by player id. */
export interface Standings {
  boards: Record<string, { entrants: number; rows: Record<string, [rank: number, total: number, adjustment: number]> }>;
}

export async function standingsView(db: D1Database, contest: Contest, contestId: string): Promise<Standings> {
  const final = await finalRecord(db, contestId);
  if (final) {
    const boards: Standings['boards'] = {};
    for (const b of contest.leaderboards.filter((x) => !x.hidden)) {
      // A period counts only those who took part in it, as its table does (owner, 2026-12-13).
      const rows = (final.get(b.id) ?? []).filter((r) => tookPart(b, r.total, JSON.parse(r.breakdown_json) as Record<string, number>));
      boards[b.id] = { entrants: rows.length, rows: Object.fromEntries(rows.map((r) => [String(r.player_id), [r.rank, r.total, r.adjustment]])) };
    }
    return { boards };
  }
  const byBoard = await scoreRowsByBoard(db, contestId);
  const boards: Standings['boards'] = {};
  for (const b of contest.leaderboards.filter((x) => !x.hidden)) {
    const ranked = rankScores(contest, b.id, byBoard.get(b.id) ?? [], { breakdowns: !!b.segment }).filter((r) => tookPart(b, r.score.total, r.score.breakdown));
    boards[b.id] = { entrants: ranked.length, rows: Object.fromEntries(ranked.map((r) => [String(r.playerId), [r.rank, r.score.total, r.adjustment]])) };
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

export { rankScores, type RankedRow } from './rank.js';

/** "VOICE · HF" → "Voice · HF": long all-caps group names in title case, short ones (bands, HF) kept. */
export function columnLabel(key: string): string {
  return key
    .split(' · ')
    .map((w) => (/^[A-Z]{4,}$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w))
    .join(' · ');
}

/** A table's breakdown columns with their headings: a period's id starts with a capital ("Jan"; owner, 2026-12-14). */
export function breakdownColumns(contest: Pick<Contest, 'period'>, keys: readonly string[]): { key: string; label: string }[] {
  const periods = new Set((contest.period.segments ?? []).map((s) => s.id));
  return keys.map((key) => ({ key, label: periods.has(key) ? key.charAt(0).toUpperCase() + key.slice(1) : columnLabel(key) }));
}

export interface BoardView {
  board: {
    id: string;
    title: string;
    breakdown: { key: string; label: string }[];
    tiles?: { values: Record<string, number>; digits: 'face' | 'table' };
    /** 034: a period table's bonuses, for its introduction; absent on other tables. */
    bonuses?: BoardBonuses;
  };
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
    /** Judges' points (007), included in `total`; 0 when none. */
    adjustment: number;
    movement?: { kind: 'up' | 'down' | 'same' | 'new'; by?: number };
    /** 027: the approved photo's version, or null for the badge. */
    avatar: number | null;
    /** 028: the entrant's flag; absent when they have no home country. */
    flag?: string;
    /** 034: a period table's contacts, bonus counts and best contact; absent when not stored. */
    detail?: RowDetail;
  }[];
}

export interface RecordRow {
  board: string;
  player_id: number;
  rank: number;
  callsign: string;
  grp: string | null;
  total: number;
  adjustment: number;
  breakdown_json: string;
  bonuses_json: string;
  /** 027: the approved photo's version, or null. */
  avatar: number | null;
  /** 028: the entry's home country, or null. */
  home: string | null;
  /** 034: the period's detail frozen with the revision (JSON), or null. */
  detail: string | null;
}

/**
 * A final contest's current results revision by board (007 research R8), or null when the contest
 * has no published results. Final contests read only this, never the live scores.
 */
export async function finalRecord(db: D1Database, contestId: string, board?: string): Promise<Map<string, RecordRow[]> | null> {
  const rows = (
    await db
      .prepare(
        `SELECT r.board, r.player_id, r.rank, r.callsign, r.grp, r.total, r.adjustment, r.breakdown_json, r.bonuses_json, av.id AS avatar, he.home_entity AS home, r.detail_json AS detail
           FROM result_rows r LEFT JOIN players p ON p.id = r.player_id ${AVATAR_JOIN} ${HOME_JOIN}
          WHERE r.contest_id = ?1 AND r.revision = (SELECT MAX(revision) FROM result_revisions WHERE contest_id = ?1) ${board ? 'AND r.board = ?2' : ''}
          ORDER BY r.board, r.rank, r.callsign`,
      )
      .bind(...(board ? [contestId, board] : [contestId]))
      .all<RecordRow>()
  ).results;
  const has = await db.prepare('SELECT 1 AS x FROM result_revisions WHERE contest_id = ?1 LIMIT 1').bind(contestId).first();
  if (!has) return null;
  const out = new Map<string, RecordRow[]>();
  for (const r of rows) (out.get(r.board) ?? out.set(r.board, []).get(r.board)!).push(r);
  return out;
}

/**
 * 023 (ADR-0023): a board showing callsigns as tiles carries the letter values it is scored by, so
 * the page needs no rules lookup.
 */
function tilesOf(contest: Contest, board: Contest['leaderboards'][number]): { tiles?: { values: Record<string, number>; digits: 'face' | 'table' } } {
  // Owner, 2026-12-14: tiles take too much room beside breakdown columns, so those tables show plain callsigns.
  if (!board.callsignTiles || board.breakdown?.length) return {};
  const seg = board.segment ? contest.period.segments?.find((s) => s.id === board.segment) : undefined;
  const v = (seg?.rules?.points ?? contest.points).value;
  return typeof v !== 'number' && v.fn === 'letterValues' ? { tiles: { values: v.values, digits: v.digits ?? 'face' } } : {};
}

/** The board as the public sees it, or null when the contest or board isn't public. */
/**
 * Owner, 2026-12-13: a period's table (a month) lists only entrants who took part in that period.
 * A row with nothing scored (a zero total and a zero breakdown) is left out; zeros rank last, so no
 * one else's place changes. The whole-contest tables still list every entrant.
 */
/**
 * A table's breakdown columns (owner, 2026-12-13): the contest's periods in their own order (a
 * year's January, February, …), then any other columns alphabetically.
 */
export function columnOrder(contest: Pick<Contest, 'period'>, keys: Iterable<string>): string[] {
  const periods = (contest.period.segments ?? []).map((s) => s.id);
  const at = (k: string) => {
    const i = periods.indexOf(k);
    return i < 0 ? periods.length : i;
  };
  return [...new Set(keys)].sort((a, b) => at(a) - at(b) || (a < b ? -1 : a > b ? 1 : 0));
}

export function tookPart(board: { segment?: string | undefined }, total: number, breakdown: Record<string, number>): boolean {
  return !board.segment || total !== 0 || Object.values(breakdown).some((v) => v !== 0);
}

/** 034: a period table's bonuses for the board, and a row's public detail (nothing on other tables). */
export function detailParts(view: PeriodView | null) {
  return {
    board: view ? { bonuses: view.bonuses } : {},
    row: (json: string | null | undefined): { detail?: RowDetail } => {
      const d = view ? rowDetail(json, view) : undefined;
      return d ? { detail: d } : {};
    },
  };
}

/** The board as the public sees it; with `refStore`, a period table's best contacts carry flags. */
export async function boardView(
  db: D1Database,
  contestId: string,
  boardId: string,
  now = Math.floor(Date.now() / 1000),
  refStore?: RefStore,
): Promise<BoardView | null> {
  const v = await boardRows(db, contestId, boardId, now);
  if (v) await addBestFlags(refStore, v.rows);
  return v;
}

async function boardRows(db: D1Database, contestId: string, boardId: string, now: number): Promise<BoardView | null> {
  const c = await db
    .prepare("SELECT id, title, status, rules_json FROM contests WHERE id = ?1 AND status <> 'draft'")
    .bind(contestId)
    .first<{ id: string; title: string; status: string; rules_json: string }>();
  if (!c) return null;
  const contest = JSON.parse(c.rules_json) as Contest;
  const visible = contest.leaderboards.filter((b) => !b.hidden);
  const board = visible.find((b) => b.id === boardId);
  if (!board) return null;
  // No statement unless the contest has secret bonuses (and then only for a period table).
  const pv = periodView(contest, boardId, c.status, board.segment ? await publicSecrets(db, contest, now) : null);
  const parts = detailParts(pv);
  if (c.status === 'final') {
    const rec = await finalRecord(db, contestId, boardId);
    if (rec) {
      const rows = rec.get(boardId) ?? [];
      const keys = columnOrder(
        contest,
        rows.flatMap((r) => Object.keys(JSON.parse(r.breakdown_json) as object)),
      );
      return {
        board: {
          id: board.id,
          title: board.title,
          breakdown: breakdownColumns(contest, keys),
          ...tilesOf(contest, board),
          ...parts.board,
        },
        contest: { id: c.id, title: c.title, status: c.status, groupLabel: contest.entry.groups?.label ?? null },
        boards: visible.map((b) => ({ id: b.id, title: b.title })),
        snapshotWeek: null,
        rows: rows
          .filter((r) => tookPart(board, r.total, JSON.parse(r.breakdown_json) as Record<string, number>))
          .map((r) => ({
            rank: r.rank,
            callsign: r.callsign,
            group: contest.entry.groups ? r.grp : null,
            total: r.total,
            breakdown: JSON.parse(r.breakdown_json) as Record<string, number>,
            bonuses: (JSON.parse(r.bonuses_json) as { label: string; points: number }[]).map((b) => ({ label: b.label, points: b.points })),
            adjustment: r.adjustment,
            avatar: r.avatar ?? null,
            ...homeFlag(r.home),
            ...parts.row(r.detail),
          })),
      };
    }
  }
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
  const ranked = rankScores(contest, boardId, rows).filter((r) => tookPart(board, r.score.total, r.score.breakdown));
  const avatars = new Map(rows.map((r) => [r.player_id, r.avatar ?? null]));
  const homes = new Map(rows.map((r) => [r.player_id, r.home]));
  const details = new Map(rows.map((r) => [r.player_id, r.detail]));
  const before = new Map(snap.results.map((s) => [s.player_id, s.rank]));
  const week = snap.results[0]?.week ?? null;
  const keys = columnOrder(
    contest,
    ranked.flatMap((r) => Object.keys(r.score.breakdown)),
  );
  return {
    board: {
      id: board.id,
      title: board.title,
      breakdown: breakdownColumns(contest, keys),
      ...tilesOf(contest, board),
      ...parts.board,
    },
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
        adjustment: r.adjustment,
        ...(movement ? { movement } : {}),
        avatar: avatars.get(r.playerId) ?? null,
        ...homeFlag(homes.get(r.playerId)),
        ...parts.row(details.get(r.playerId)),
      };
    }),
  };
}
