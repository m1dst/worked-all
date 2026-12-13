/**
 * 031 (research R5–R7; data-model.md "Facts"): gathering an issue's figures, one section at a time,
 * from what the site already records. Nothing here reads `contacts` (FR-004), and only what the
 * public pages already show is kept (FR-007): callsigns of active entries of players who aren't
 * deleted, counts and credit labels. Each section is left out when it has nothing to say and lists
 * at most `LIST_MAX` members, then "and N more" (FR-006).
 */
import { FUN_KINDS, revealAt, type Contest } from '@worked-all/rules-engine';
import { nearlyThere } from '../activity/scheme.js';
import { rankScores, scoreRows } from '../public/boards.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { LIST_MAX, type IssueFacts } from './facts.js';
import { weekOf } from './week.js';

export const SECTIONS = ['numbers', 'wrapped', 'moves', 'newOnBoard', 'catch', 'welcome', 'complete', 'nearly', 'comingUp', 'results', 'leaderboards'] as const;
export type SectionName = (typeof SECTIONS)[number];

export interface GatherContext {
  db: D1Database;
  store: RefStore;
  /** Monday 00:00 UTC of the issue's week. */
  monday: number;
  now: number;
}

const DAY = 86_400;
/** How far ahead Coming up looks. */
export const COMING_UP_DAYS = 14;
/**
 * Catch of the week: at most this many different credits from the week's keyed activity lines are
 * considered. Research R7 said 10; D1 counts about 3 rows read per primary-key probe, so 300 entrants
 * × 10 keys read ~9,000 rows, against SC-003's 10,000 for the whole issue. 5 keeps it near 4,500.
 */
export const CATCH_CANDIDATES = 5;
/** Lines read to find those candidates (a member's upload can add several lines with the same key). */
const CATCH_LINES = 40;

interface SchemeRow {
  id: string;
  title: string;
  status: string;
  rules_json: string;
  uploads_close_at: number;
}

/** A visible entrant: an active entry of a player who isn't deleted (as the public boards show). */
const SHOWN = "e.status = 'active' AND p.status <> 'deleted'";

/** Schemes the home page lists as running: open, or closed while uploads are still taken. */
async function openSchemes(ctx: GatherContext, withPublished = false): Promise<(SchemeRow & { contest: Contest })[]> {
  const rows = (
    await ctx.db
      .prepare(
        `SELECT id, title, status, rules_json, uploads_close_at FROM contests
          WHERE status = 'open' OR (status = 'closed' AND ?1 < uploads_close_at) ${withPublished ? "OR status = 'published'" : ''}
          ORDER BY starts_at, id`,
      )
      .bind(ctx.now)
      .all<SchemeRow>()
  ).results;
  return rows.map((r) => ({ ...r, contest: JSON.parse(r.rules_json) as Contest }));
}

const mainBoardOf = (c: Contest) => c.leaderboards.find((b) => !b.hidden);
const range = (ctx: GatherContext) => [ctx.monday, ctx.monday + 7 * DAY] as const;
const titleCase = (s: string) => s.toLowerCase().replace(/\b\p{L}/gu, (m) => m.toUpperCase());

type Gatherer = (ctx: GatherContext, facts: IssueFacts) => Promise<void>;

/** The week in numbers: the `'*'` row of `activity_weeks` for this week and last (030). */
const numbers: Gatherer = async (ctx, facts) => {
  const week = weekOf(ctx.monday);
  const last = weekOf(ctx.monday - 7 * DAY);
  const rows = (
    await ctx.db
      .prepare("SELECT week, uploads, uploaders, accepted FROM activity_weeks WHERE contest_id = '*' AND week IN (?1, ?2)")
      .bind(week, last)
      .all<{ week: string; uploads: number; uploaders: number; accepted: number }>()
  ).results;
  const now = rows.find((r) => r.week === week);
  const before = rows.find((r) => r.week === last) ?? { uploads: 0, uploaders: 0, accepted: 0 };
  facts.quiet = !now || now.uploads === 0;
  if (facts.quiet || !now) {
    delete facts.numbers;
    return;
  }
  facts.numbers = {
    contacts: { now: now.accepted, before: before.accepted },
    uploaders: { now: now.uploaders, before: before.uploaders },
    uploads: { now: now.uploads, before: before.uploads },
  };
};

/** Year on the Air: an edition published (and showing) this week leads the issue. */
const wrapped: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const row = await ctx.db
    .prepare('SELECT year FROM wrapped_years WHERE published_at >= ?1 AND published_at < ?2 AND showing = 1 ORDER BY year DESC LIMIT 1')
    .bind(from, to)
    .first<{ year: number }>();
  if (row) facts.wrapped = { year: row.year, path: `/wrapped/${row.year}` };
  else delete facts.wrapped;
};

/**
 * On the move (research R6): each open scheme's main board now, against its snapshot taken at the
 * start of the issue's week. A climber's rank improved without their score falling; a new leader is
 * named. A scheme without that snapshot is left out.
 */
const moves: Gatherer = async (ctx, facts) => {
  const week = weekOf(ctx.monday);
  const out: NonNullable<IssueFacts['moves']> = [];
  for (const s of await openSchemes(ctx)) {
    const board = mainBoardOf(s.contest);
    if (!board) continue;
    const snap = (
      await ctx.db
        .prepare('SELECT player_id, rank, total FROM rank_snapshots WHERE contest_id = ?1 AND board = ?2 AND week = ?3')
        .bind(s.id, board.id, week)
        .all<{ player_id: number; rank: number; total: number }>()
    ).results;
    if (!snap.length) continue;
    const before = new Map(snap.map((r) => [r.player_id, r]));
    const ranked = rankScores(s.contest, board.id, await scoreRows(ctx.db, s.id, board.id), { breakdowns: false });
    const climbers = ranked
      .map((r) => ({ r, b: before.get(r.playerId) }))
      .filter(({ r, b }) => b !== undefined && r.rank < b.rank && r.score.total >= b.total)
      .map(({ r, b }) => ({ callsign: r.callsign, from: b!.rank, to: r.rank }))
      .sort((a, b) => b.from - b.to - (a.from - a.to) || a.to - b.to || a.callsign.localeCompare(b.callsign));
    const top = ranked.filter((r) => r.rank === 1);
    const leader = top.length === 1 && before.get(top[0]!.playerId)?.rank !== 1 ? top[0]!.callsign : undefined;
    if (!leader && !climbers.length) continue;
    out.push({
      scheme: s.id,
      title: s.title,
      path: `/contests/${s.id}/leaderboards/${board.id}`,
      ...(leader ? { leader } : {}),
      climbers: climbers.slice(0, LIST_MAX),
      more: Math.max(0, climbers.length - LIST_MAX),
    });
  }
  if (out.length) facts.moves = out;
  else delete facts.moves;
};

const ACTIVITY_JOIN = `JOIN entries e ON e.contest_id = a.contest_id AND e.player_id = a.player_id
  JOIN players p ON p.id = a.player_id
  JOIN contests c ON c.id = a.contest_id AND c.status <> 'draft'`;

/** New on the board: this week's activity lines (006), newest first. */
const newOnBoard: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const rows = (
    await ctx.db
      .prepare(
        `SELECT a.contest_id, p.callsign, a.label, COUNT(*) OVER () AS n FROM activity a ${ACTIVITY_JOIN}
          WHERE a.at >= ?1 AND a.at < ?2 AND ${SHOWN} ORDER BY a.at DESC, a.id DESC LIMIT ?3`,
      )
      .bind(from, to, LIST_MAX)
      .all<{ contest_id: string; callsign: string; label: string; n: number }>()
  ).results;
  if (!rows.length) {
    delete facts.newOnBoard;
    return;
  }
  const schemes = new Set(rows.map((r) => r.contest_id));
  facts.newOnBoard = {
    items: rows.map((r) => ({ callsign: r.callsign, label: r.label, scheme: r.contest_id })),
    more: Math.max(0, rows[0]!.n - rows.length),
    path: schemes.size === 1 ? `/contests/${rows[0]!.contest_id}/activity` : '/',
  };
};

/**
 * Catch of the week (research R7): of the credits on this week's first keyed activity lines (at most
 * `CATCH_CANDIDATES` different ones), the one fewest active entrants hold on the scheme's main board,
 * counted by point lookups on the credits primary key. Ties go to the earliest line.
 */
const catchOfWeek: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const read = (
    await ctx.db
      .prepare(
        `SELECT a.contest_id, a.key, a.label, p.callsign FROM activity a ${ACTIVITY_JOIN}
          WHERE a.at >= ?1 AND a.at < ?2 AND a.key IS NOT NULL AND ${SHOWN} ORDER BY a.at, a.id LIMIT ?3`,
      )
      .bind(from, to, CATCH_LINES)
      .all<{ contest_id: string; key: string; label: string; callsign: string }>()
  ).results;
  const seen = new Set<string>();
  const lines = read.filter((l) => !seen.has(`${l.contest_id}|${l.key}`) && !!seen.add(`${l.contest_id}|${l.key}`)).slice(0, CATCH_CANDIDATES);
  if (!lines.length) {
    delete facts.catch;
    return;
  }
  const ids = [...new Set(lines.map((l) => l.contest_id))];
  const [contests, ...people] = await ctx.db.batch([
    ctx.db.prepare('SELECT id, rules_json FROM contests WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids)),
    ...ids.map((id) =>
      ctx.db.prepare(`SELECT e.player_id AS id FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 AND ${SHOWN}`).bind(id),
    ),
  ]);
  const boards = new Map((contests!.results as { id: string; rules_json: string }[]).map((c) => [c.id, mainBoardOf(JSON.parse(c.rules_json) as Contest)?.id]));
  const entrants = new Map(ids.map((id, i) => [id, JSON.stringify((people[i]!.results as { id: number }[]).map((r) => r.id))]));
  const asked = lines.filter((l) => boards.get(l.contest_id));
  if (!asked.length) {
    delete facts.catch;
    return;
  }
  // One query per scheme: its entrants × the candidate keys, each pair a primary-key point lookup.
  const byScheme = [...new Set(asked.map((l) => l.contest_id))];
  const counted = await ctx.db.batch(
    byScheme.map((id) =>
      ctx.db
        .prepare(
          `SELECT c.key, COUNT(*) AS n FROM json_each(?3) j
             CROSS JOIN credits c ON c.contest_id = ?1 AND c.player_id = j.value AND c.board = ?4 AND c.key IN (SELECT value FROM json_each(?2))
            GROUP BY c.key`,
        )
        .bind(id, JSON.stringify([...new Set(asked.filter((l) => l.contest_id === id).map((l) => l.key))]), entrants.get(id), boards.get(id)),
    ),
  );
  const holders = new Map<string, number>();
  byScheme.forEach((id, i) => {
    for (const r of counted[i]!.results as { key: string; n: number }[]) holders.set(`${id}|${r.key}`, r.n);
  });
  let best: { line: (typeof asked)[number]; n: number } | null = null;
  asked.forEach((line) => {
    const n = holders.get(`${line.contest_id}|${line.key}`) ?? 0;
    if (n >= 1 && (!best || n < best.n)) best = { line, n };
  });
  const won = best as { line: (typeof asked)[number]; n: number } | null;
  if (!won) {
    delete facts.catch;
    return;
  }
  facts.catch = { callsign: won.line.callsign, label: won.line.label, scheme: won.line.contest_id, holders: won.n };
};

/** Welcome: members whose first upload to any scheme was this week. */
const welcome: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const rows = (
    await ctx.db
      .prepare(
        `SELECT p.callsign, COUNT(*) OVER () AS n FROM entries e JOIN players p ON p.id = e.player_id AND p.status <> 'deleted'
          JOIN contests c ON c.id = e.contest_id AND c.status <> 'draft'
          WHERE e.first_upload_at IS NOT NULL
          GROUP BY e.player_id
         HAVING MIN(e.first_upload_at) >= ?1 AND MIN(e.first_upload_at) < ?2 AND SUM(e.status = 'active') > 0
          ORDER BY MIN(e.first_upload_at), p.callsign LIMIT ?3`,
      )
      .bind(from, to, LIST_MAX)
      .all<{ callsign: string; n: number }>()
  ).results;
  if (rows.length) facts.welcome = { callsigns: rows.map((r) => r.callsign), more: Math.max(0, rows[0]!.n - rows.length) };
  else delete facts.welcome;
};

/** What completing the main board means: the set's label, a full Bingo card, or the board's title. */
function targetOf(c: Contest, boardTitle: string): string {
  if (c.bingo) return 'a full card';
  const set = c.bonuses?.find((b) => b.kind === 'completeSet' && !b.per) as { label?: string } | undefined;
  return set?.label ?? boardTitle;
}

/** Set complete!: `scores.completed_at` this week on each open scheme's main board. */
const complete: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const schemes = (await openSchemes(ctx)).map((s) => ({ s, board: mainBoardOf(s.contest) })).filter((x) => x.board);
  if (!schemes.length) {
    delete facts.complete;
    return;
  }
  const res = await ctx.db.batch(
    schemes.map(({ s, board }) =>
      ctx.db
        .prepare(
          `SELECT p.callsign FROM scores sc JOIN entries e ON e.contest_id = sc.contest_id AND e.player_id = sc.player_id JOIN players p ON p.id = sc.player_id
            WHERE sc.contest_id = ?1 AND sc.board = ?2 AND sc.completed_at >= ?3 AND sc.completed_at < ?4 AND ${SHOWN}
            ORDER BY sc.completed_at, p.callsign`,
        )
        .bind(s.id, board!.id, from, to),
    ),
  );
  const all = schemes.flatMap(({ s, board }, i) =>
    (res[i]!.results as { callsign: string }[]).map((r) => ({ callsign: r.callsign, what: targetOf(s.contest, board!.title), scheme: s.id })),
  );
  if (all.length) facts.complete = { items: all.slice(0, LIST_MAX), more: Math.max(0, all.length - LIST_MAX) };
  else delete facts.complete;
};

/** Nearly there: 030's `nearlyThere` for each open scheme, with how far along each member is. */
const nearly: Gatherer = async (ctx, facts) => {
  const all: NonNullable<IssueFacts['nearly']>['items'] = [];
  for (const s of await openSchemes(ctx)) {
    const n = await nearlyThere(ctx.db, ctx.store, s.id, ctx.now);
    if (!n?.items.length) continue;
    const sc = await compiledFor(ctx.store, ctx.db, s.id, ctx.now);
    const whole = s.contest.bingo ? s.contest.bingo.size ** 2 : (sc?.cc.validSet?.members?.size ?? 0);
    for (const i of n.items)
      all.push({
        callsign: i.callsign,
        target: i.target,
        needed: i.needed,
        missing: i.missing.map((m) => m.label),
        percent: whole > 0 ? Math.max(0, Math.min(99, Math.floor((100 * (whole - i.needed)) / whole))) : 0,
        scheme: s.id,
      });
  }
  all.sort((a, b) => a.needed - b.needed || a.callsign.localeCompare(b.callsign));
  if (all.length) facts.nearly = { items: all.slice(0, LIST_MAX), more: Math.max(0, all.length - LIST_MAX) };
  else delete facts.nearly;
};

/** Coming up: the rules' dates and secret reveal times in the next 14 days. */
const comingUp: Gatherer = async (ctx, facts) => {
  const until = ctx.now + COMING_UP_DAYS * DAY;
  const events: { t: number; text: string; path: string }[] = [];
  const add = (iso: string | undefined, text: string, path: string) => {
    if (!iso) return;
    const t = Date.parse(iso) / 1000;
    if (Number.isFinite(t) && t >= ctx.now && t < until) events.push({ t, text, path });
  };
  for (const s of await openSchemes(ctx, true)) {
    const c = s.contest;
    const home = `/contests/${s.id}`;
    if (s.status === 'published') add(c.period.start, `${s.title} starts`, home);
    add(c.period.end, `${s.title} ends`, home);
    add(c.period.uploadsCloseAt, `Uploads close for ${s.title}`, home);
    for (const seg of c.period.segments ?? []) {
      add(seg.end, `${s.title}: ${seg.title} ends`, home);
      if (seg.uploadsCloseAt) add(seg.uploadsCloseAt, `Uploads close for ${s.title}: ${seg.title}`, home);
    }
    for (const k of c.secretBonuses?.commitments ?? []) {
      const seg = c.period.segments?.find((x) => x.id === k.scope);
      add(revealAt(c, k.scope), `Secret bonuses revealed for ${s.title}${seg ? `: ${seg.title}` : ''}`, `${home}/secrets`);
    }
  }
  events.sort((a, b) => a.t - b.t || a.text.localeCompare(b.text));
  if (events.length) facts.comingUp = events.map((e) => ({ at: new Date(e.t * 1000).toISOString().slice(0, 10), text: e.text, path: e.path }));
  else delete facts.comingUp;
};

/** Results: final results published this week, with their winners and fun awards. */
const results: Gatherer = async (ctx, facts) => {
  const [from, to] = range(ctx);
  const revs = (
    await ctx.db
      .prepare(
        `SELECT r.contest_id, r.revision, c.title, c.rules_json FROM result_revisions r JOIN contests c ON c.id = r.contest_id
          WHERE r.kind = 'final' AND r.published_at >= ?1 AND r.published_at < ?2 ORDER BY r.published_at, r.contest_id`,
      )
      .bind(from, to)
      .all<{ contest_id: string; revision: number; title: string; rules_json: string }>()
  ).results;
  if (!revs.length) {
    delete facts.results;
    return;
  }
  const res = await ctx.db.batch(
    revs.flatMap((r) => [
      ctx.db
        .prepare(
          'SELECT award_id, title, callsign FROM award_results WHERE contest_id = ?1 AND revision = ?2 AND place = 1 AND player_id IS NOT NULL ORDER BY award_id, seq',
        )
        .bind(r.contest_id, r.revision),
      ctx.db.prepare('SELECT kind, callsign FROM fun_award_results WHERE contest_id = ?1 AND revision = ?2 ORDER BY kind, seq').bind(r.contest_id, r.revision),
    ]),
  );
  facts.results = revs.map((r, i) => {
    const order = ((JSON.parse(r.rules_json) as Contest).awards ?? []).map((a) => a.id);
    const awards = res[2 * i]!.results as { award_id: string; title: string; callsign: string }[];
    const byAward = new Map<string, { title: string; callsigns: string[] }>();
    for (const a of awards) (byAward.get(a.award_id) ?? byAward.set(a.award_id, { title: a.title, callsigns: [] }).get(a.award_id)!).callsigns.push(a.callsign);
    const ids = [...byAward.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
    const fun = new Map<string, string[]>();
    for (const f of res[2 * i + 1]!.results as { kind: string; callsign: string }[]) (fun.get(f.kind) ?? fun.set(f.kind, []).get(f.kind)!).push(f.callsign);
    return {
      scheme: r.contest_id,
      title: r.title,
      path: `/contests/${r.contest_id}/results`,
      winners: ids.map((id) => ({ title: byAward.get(id)!.title, callsign: byAward.get(id)!.callsigns.join(', ') })),
      fun: [...fun].map(([kind, callsigns]) => ({ title: titleCase(FUN_KINDS.find((k) => k.id === kind)?.label ?? kind), callsigns })),
    };
  });
};

/** Leaderboards: a button per open scheme. */
const leaderboards: Gatherer = async (ctx, facts) => {
  facts.leaderboards = (await openSchemes(ctx)).map((s) => ({ title: s.title, path: `/contests/${s.id}/leaderboards` }));
};

const GATHERERS: Record<SectionName, Gatherer> = {
  numbers,
  wrapped,
  moves,
  newOnBoard,
  catch: catchOfWeek,
  welcome,
  complete,
  nearly,
  comingUp,
  results,
  leaderboards,
};

/** Gathers one section into `facts` (mutating it; deletes the key when the section is empty). */
export async function gatherSection(name: SectionName, ctx: GatherContext, facts: IssueFacts): Promise<void> {
  await GATHERERS[name](ctx, facts);
}
