/**
 * Entrant pages (006 US3; research R6–R8). The public view is what credits imply: a score card per
 * board, a progress grid of entities × the main board's other key dimensions, and map points.
 * Never a contact, a worked callsign or a contact time (FR-014, SC-005). The entrant's own
 * "what you need next" ranks unworked entities by how many entrants hold them.
 */
import type { Scalar } from '@worked-all/rules-engine';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { effectText } from '../results/adjust.js';
import { AVATAR_JOIN, cachedStandings } from './boards.js';
import { cachedJson } from './cache.js';
import { entityLabel, flagOf, homeFlag, LISTABLE_UP_TO } from './countries.js';
import { contestRow } from './contest.js';
import { cardView, type CardView, type PublicMark } from './bingo.js';

/** Bounded valid sets up to this size are listed in full (worked and needed). */
const GRID_FIELDS = new Set(['grid2', 'grid4', 'grid6']);
/**
 * The most columns a progress grid shows. Above it (a board counted once per contact, such as by
 * date and time) the grid keeps one "worked" column: a column per contact is thousands wide, and no
 * browser can draw it. Shipped presets need at most 52 (a weekly segment) or 42 (band × mode group).
 */
export const GRID_MAX_COLUMNS = 60;

export interface EntrantView {
  callsign: string;
  /** 027: the approved photo's version, or null for the badge. */
  avatar: number | null;
  /** 028: the entrant's flag; absent when they have no home country. */
  flag?: string;
  group: string | null;
  contest: { id: string; title: string };
  boards: { id: string; title: string; rank: number; total: number; breakdown: Record<string, number>; entrants: number; adjustment: number }[];
  /** Judges' adjustments in force for this entrant (007): the effect and the public reason only. */
  adjustments: { board: string | null; effect: string; reason: string }[];
  grid: {
    board: string;
    columns: string[];
    entities: { id: string; label: string; flag?: string; done: boolean; worked: string[] }[];
    validSetSize: number | null;
    workedCount: number;
    listable: boolean;
  } | null;
  map: { kind: 'country' | 'grid2' | 'grid4' | 'grid6'; points: { id: string; label: string; lat?: number; lon?: number; worked: boolean }[] } | null;
  /** 011: a Bingo contest's card: targets and, when marked, only the band (never a call or a time). */
  card?: CardView<PublicMark> | null;
  /** 011: per-period scores and ranks, for a contest with a board per period. */
  segments?: { id: string; title: string; score: number; rank: number | null; board: string }[];
}

interface Located {
  contest: NonNullable<Awaited<ReturnType<typeof contestRow>>>;
  playerId: number;
  callsign: string;
  group: string | null;
  avatar: number | null;
  home: string | null;
}

/** The contest and the entrant, when the entrant has an active entry and a live account. */
async function locate(db: D1Database, contestId: string, callsign: string): Promise<Located | null> {
  const contest = await contestRow(db, contestId);
  if (!contest) return null;
  const p = await db
    .prepare(
      `SELECT p.id, p.callsign, e.grp, av.id AS avatar, e.home_entity AS home FROM players p JOIN entries e ON e.player_id = p.id AND e.contest_id = ?1 ${AVATAR_JOIN}
        WHERE p.callsign = ?2 AND p.status <> 'deleted' AND e.status = 'active'`,
    )
    .bind(contestId, callsign.toUpperCase())
    .first<{ id: number; callsign: string; grp: string | null; avatar: number | null; home: string | null }>();
  return p ? { contest, playerId: p.id, callsign: p.callsign, group: contest.contest.entry.groups ? p.grp : null, avatar: p.avatar, home: p.home } : null;
}

/**
 * The version of one entrant's progress on a board: the rules, the reference data applied, and the
 * entrant's own stored score there (rewritten with every change to their credits).
 */
export function progressVersionStmt(db: D1Database, contestId: string, board: string, playerId: number): D1PreparedStatement {
  return db
    .prepare(
      `SELECT c.rules_hash || ':' || c.updated_at || ':' || COALESCE((SELECT group_concat(version, ',') FROM (SELECT version FROM contest_refdata_applied WHERE contest_id = c.id ORDER BY id)), '')
              || ':' || COALESCE((SELECT computed_at || ':' || credits || ':' || total FROM scores WHERE contest_id = c.id AND board = ?2 AND player_id = ?3), '') AS v
         FROM contests c WHERE c.id = ?1`,
    )
    .bind(contestId, board, playerId);
}

/** One entrant's own part of their page: their breakdown on each board, and their grid and map. */
export interface Progress {
  breakdowns: Record<string, Record<string, number>>;
  grid: EntrantView['grid'];
  map: EntrantView['map'];
}

/**
 * The progress grid and map for one entrant on their main board, and their breakdowns on the
 * contest's visible boards (all of an entrant's scores are written together).
 */
export async function progressView(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  boardIds: string[],
  main: string,
  playerId: number,
  now: number,
): Promise<Progress> {
  const breakdowns = Object.fromEntries(
    (
      await db
        .prepare('SELECT board, breakdown_json FROM scores WHERE contest_id = ?1 AND board IN (SELECT value FROM json_each(?2)) AND player_id = ?3')
        .bind(contestId, JSON.stringify(boardIds), playerId)
        .all<{ board: string; breakdown_json: string }>()
    ).results.map((r) => [r.board, JSON.parse(r.breakdown_json) as Record<string, number>]),
  );
  const none = { breakdowns, grid: null, map: null };
  const sc = await compiledFor(refStore, db, contestId, now);
  if (!sc) return none;
  let map: EntrantView['map'] = null;
  const cc = sc.cc;
  const board = cc.boards.find((b) => b.id === main);
  if (!board) return none;
  // Owner, 2026-12-15: an open set of callsigns has no "all" to work through, so a grid would only
  // list every station worked (6,972 ticks for one Scrabble entrant), read from credits. As in nextFor.
  if (cc.entityOf === 'call' && !cc.validSet) return none;
  const others = board.keyDims.filter((d) => d !== 'entity');
  const credits = (
    await db
      // 016 (research R5): bonus credits (keys starting "#") hold own references; never public.
      .prepare("SELECT dims_json FROM credits WHERE contest_id = ?1 AND board = ?2 AND player_id = ?3 AND key NOT LIKE '#%'")
      .bind(contestId, main, playerId)
      .all<{ dims_json: string }>()
  ).results.map((r) => JSON.parse(r.dims_json) as Record<string, Scalar>);
  const column = (d: Record<string, Scalar>) => others.map((k) => String(d[k] ?? '—')).join(' · ');
  const columns = others.length ? [...new Set(credits.map(column))].sort() : [];
  const wide = columns.length > GRID_MAX_COLUMNS;
  const worked = new Map<string, Set<string>>();
  for (const d of credits) {
    const e = String(d.entity);
    const set = worked.get(e) ?? worked.set(e, new Set()).get(e)!;
    if (others.length && !wide) set.add(column(d));
  }
  const members = cc.validSet?.members ?? null;
  const listable = !!members && members.size <= LISTABLE_UP_TO;
  const ids = listable ? [...members!].map(String) : [...worked.keys()];
  const entities = ids
    .map((id) => ({ id, label: entityLabel(cc, id), ...flagOf(cc, id), done: worked.has(id), worked: [...(worked.get(id) ?? [])].sort() }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en-GB'));
  const grid: EntrantView['grid'] = {
    board: main,
    columns: wide ? [] : columns,
    entities,
    validSetSize: cc.validSet?.size ?? null,
    workedCount: worked.size,
    listable,
  };
  if (cc.entityIsCountry && cc.entityOf === 'country') {
    const table = new Map(cc.ref.countryTable.entities.map((e) => [e.primaryPrefix, e]));
    map = {
      kind: 'country',
      points: entities.flatMap((e) => {
        const t = table.get(e.id);
        return t ? [{ id: e.id, label: e.label, lat: t.lat, lon: t.lon, worked: worked.has(e.id) }] : [];
      }),
    };
  } else if (GRID_FIELDS.has(cc.entityOf)) {
    map = { kind: cc.entityOf as 'grid2' | 'grid4' | 'grid6', points: entities.map((e) => ({ id: e.id, label: e.label, worked: worked.has(e.id) })) };
  }
  return { breakdowns, grid, map };
}

/**
 * An entrant's public page. Whole pages are cached by the contest's version (`routes/public.ts`);
 * when one is rebuilt, the ranks come from the contest's shared standings and the breakdowns, grid
 * and map from the entrant's own progress, each cached by its own version, so a score write
 * elsewhere in the contest costs each entrant page a few rows, not a re-ranking of every board.
 */
export async function entrantView(db: D1Database, refStore: RefStore, contestId: string, callsign: string, now: number): Promise<EntrantView | null> {
  const at = await locate(db, contestId, callsign);
  if (!at) return null;
  const visible = at.contest.contest.leaderboards.filter((b) => !b.hidden);
  const standings = await cachedStandings(db, at.contest.contest, contestId, now);
  const me = String(at.playerId);
  const held = visible.filter((b) => standings.boards[b.id]?.rows[me]);
  // A callsign is public only where it's on a public leaderboard (004 FR-035, constitution VII):
  // an entry without a score yet has no public page.
  if (held.length === 0) return null;
  const main = held[0]!.id;
  const progress = JSON.parse(
    await cachedJson(
      db,
      `progress:${contestId}:${main}:${at.playerId}`,
      progressVersionStmt(db, contestId, main, at.playerId),
      () =>
        progressView(
          db,
          refStore,
          contestId,
          visible.map((b) => b.id),
          main,
          at.playerId,
          now,
        ),
      now,
    ),
  ) as Progress;
  const boards = held.map((b) => {
    const s = standings.boards[b.id]!;
    const [rank, total, adjustment] = s.rows[me]!;
    return { id: b.id, title: b.title, rank, total, breakdown: progress.breakdowns[b.id] ?? {}, entrants: s.entrants, adjustment: adjustment ?? 0 };
  });
  const title = (id: string) => visible.find((b) => b.id === id)?.title ?? id;
  const adjustments = (
    await db
      .prepare(
        `SELECT kind, board, amount, public_reason FROM adjustments
          WHERE contest_id = ?1 AND player_id = ?2 AND undone_at IS NULL AND (phase = 'judging' OR published_in IS NOT NULL) ORDER BY id`,
      )
      .bind(contestId, at.playerId)
      .all<{ kind: 'disallow' | 'points' | 'disqualify'; board: string | null; amount: number | null; public_reason: string }>()
  ).results.map((a) => ({ board: a.board, effect: effectText(a, title), reason: a.public_reason }));
  const c = at.contest.contest;
  const segments = (c.period.segments ?? []).flatMap((seg) => {
    const b = visible.find((l) => l.segment === seg.id);
    if (!b) return [];
    const row = standings.boards[b.id]?.rows[me];
    return [{ id: seg.id, title: seg.title, score: row ? row[1] : 0, rank: row ? row[0] : null, board: b.id }];
  });
  return {
    callsign: at.callsign,
    avatar: at.avatar,
    ...homeFlag(at.home),
    group: at.group,
    contest: { id: at.contest.id, title: at.contest.title },
    boards,
    adjustments,
    grid: c.bingo ? null : progress.grid,
    map: c.bingo ? null : progress.map,
    ...(c.bingo ? { card: await cardView(db, c, { playerId: at.playerId, callsign: at.callsign }, false) } : {}),
    ...(segments.length ? { segments } : {}),
  };
}

/** The signed-in entrant's unworked entities, most held first (at most 20). */
export async function nextFor(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  playerId: number,
  now: number,
): Promise<{ items: { label: string; flag?: string; holders: number }[] } | null> {
  const sc = await compiledFor(refStore, db, contestId, now);
  if (!sc) return null;
  const entry = await db.prepare("SELECT 1 AS x FROM entries WHERE contest_id = ?1 AND player_id = ?2 AND status = 'active'").bind(contestId, playerId).first();
  if (!entry) return null;
  const board = sc.cc.contest.leaderboards.find((b) => !b.hidden)?.id;
  if (!board) return { items: [] };
  // 2026-12-14: the worked callsign with no list to choose from (Scrabble) has no sensible "next",
  // and counting every credit by callsign read 161,000 rows a view, which used up the day's reads.
  if (sc.cc.entityOf === 'call' && !sc.cc.validSet) return { items: [] };
  const rows = (
    await db
      .prepare(
        `SELECT json_extract(c.dims_json, '$.entity') AS e, COUNT(DISTINCT c.player_id) AS n, MAX(c.player_id = ?3) AS mine
           FROM credits c JOIN entries en ON en.contest_id = c.contest_id AND en.player_id = c.player_id AND en.status = 'active'
          WHERE c.contest_id = ?1 AND c.board = ?2 AND c.key NOT LIKE '#%' GROUP BY e`,
      )
      .bind(contestId, board, playerId)
      .all<{ e: string; n: number; mine: number }>()
  ).results;
  const mine = new Set(rows.filter((r) => r.mine).map((r) => String(r.e)));
  const holders = new Map(rows.map((r) => [String(r.e), r.n]));
  const members = sc.cc.validSet?.members;
  const candidates = members && members.size <= LISTABLE_UP_TO ? [...members].map(String) : [...holders.keys()];
  const items = candidates
    .filter((e) => !mine.has(e))
    .map((e) => ({ label: entityLabel(sc.cc, e), ...flagOf(sc.cc, e), holders: holders.get(e) ?? 0 }))
    .sort((a, b) => b.holders - a.holders || a.label.localeCompare(b.label, 'en-GB'))
    .slice(0, 20);
  return { items };
}
