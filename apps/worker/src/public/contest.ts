/**
 * Home and contest pages' data (006 US2): what's on, each contest's overview, rules, changelog
 * and activity. Public data only; responses are cached by version (`cache.ts`).
 */
import { describeEntrantPredicate, renderRules, type Contest, type RulesView } from '@worked-all/rules-engine';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { ruleSentence } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { recentActivity, type ActivityLine } from './activity.js';
import { boardView, cachedStandings, type BoardView } from './boards.js';
import { cachedJson } from './cache.js';
import { contestVersionStmt } from './versions.js';

interface ContestRow {
  id: string;
  title: string;
  status: string;
  rules_json: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export interface HomeView {
  contests: {
    id: string;
    title: string;
    status: string;
    startsAt: string;
    uploadsCloseAt: string;
    takingUploads: boolean;
    entrants: number;
    board: { id: string; title: string } | null;
    top: { rank: number; callsign: string; total: number }[];
  }[];
  activity: ActivityLine[];
}

const visibleBoards = (c: Contest) => c.leaderboards.filter((b) => !b.hidden);
const entrantsOf = async (db: D1Database, id: string) =>
  (
    await db
      .prepare(
        "SELECT COUNT(*) AS n FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 AND e.status = 'active' AND p.status <> 'deleted'",
      )
      .bind(id)
      .first<{ n: number }>()
  )?.n ?? 0;

/**
 * A board's page from the cache the leaderboard itself uses, so the home teaser and the board share
 * one rebuild. Nothing is stored when the board isn't public (the board route then answers 404).
 */
async function cachedBoard(db: D1Database, contestId: string, boardId: string, now: number): Promise<BoardView | null> {
  try {
    return JSON.parse(
      await cachedJson(
        db,
        `board:${contestId}:${boardId}`,
        contestVersionStmt(db, contestId),
        async () => (await boardView(db, contestId, boardId)) ?? Promise.reject(new NoBoard()),
        now,
      ),
    ) as BoardView;
  } catch (e) {
    if (e instanceof NoBoard) return null;
    throw e;
  }
}
class NoBoard extends Error {}

/** Contests on the home page: published, open, or closed while uploads are still taken. */
export async function homeView(db: D1Database, now: number): Promise<HomeView> {
  const rows = (
    await db
      .prepare(
        `SELECT id, title, status, rules_json, starts_at, ends_at, uploads_close_at FROM contests
          WHERE status IN ('published', 'open') OR (status = 'closed' AND ?1 < uploads_close_at) ORDER BY starts_at, id`,
      )
      .bind(now)
      .all<ContestRow>()
  ).results;
  const contests: HomeView['contests'] = [];
  for (const r of rows) {
    const contest = JSON.parse(r.rules_json) as Contest;
    const main = visibleBoards(contest)[0] ?? null;
    const top = main && r.status !== 'published' ? ((await cachedBoard(db, r.id, main.id, now))?.rows ?? []).slice(0, 5) : [];
    contests.push({
      id: r.id,
      title: r.title,
      status: r.status,
      startsAt: isoUtc(r.starts_at),
      uploadsCloseAt: isoUtc(r.uploads_close_at),
      takingUploads: r.status !== 'published' && now < r.uploads_close_at,
      entrants: await entrantsOf(db, r.id),
      board: main ? { id: main.id, title: main.title } : null,
      top: top.map((t) => ({ rank: t.rank, callsign: t.callsign, total: t.total })),
    });
  }
  return { contests, activity: await recentActivity(db, { limit: 10 }) };
}

export interface ContestView {
  id: string;
  title: string;
  tagline: string | null;
  status: string;
  startsAt: string;
  endsAt: string;
  uploadsCloseAt: string;
  rule: string;
  entrants: number;
  boards: { id: string; title: string; entrants: number }[];
}

export async function contestRow(db: D1Database, id: string): Promise<(ContestRow & { contest: Contest }) | null> {
  const r = await db
    .prepare("SELECT id, title, status, rules_json, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1 AND status <> 'draft'")
    .bind(id)
    .first<ContestRow>();
  return r ? { ...r, contest: JSON.parse(r.rules_json) as Contest } : null;
}

export async function contestView(db: D1Database, id: string, now: number): Promise<ContestView | null> {
  const r = await contestRow(db, id);
  if (!r) return null;
  const standings = await cachedStandings(db, r.contest, id, now);
  const e = r.contest.entry.entrants;
  return {
    id: r.id,
    title: r.title,
    tagline: r.contest.tagline ?? null,
    status: r.status,
    startsAt: isoUtc(r.starts_at),
    endsAt: isoUtc(r.ends_at),
    uploadsCloseAt: isoUtc(r.uploads_close_at),
    rule: e === 'anyone' ? 'Anyone may enter.' : ruleSentence(describeEntrantPredicate(e, { contest: r.contest } as never)),
    entrants: await entrantsOf(db, id),
    boards: visibleBoards(r.contest).map((b) => ({ id: b.id, title: b.title, entrants: standings.boards[b.id]?.entrants ?? 0 })),
  };
}

/** The engine's rules page for the contest as published (identical to the organiser's preview). */
export async function rulesView(db: D1Database, refStore: RefStore, id: string, now: number): Promise<RulesView | null> {
  const r = await contestRow(db, id);
  if (!r) return null;
  const sc = await compiledFor(refStore, db, id, now);
  return sc ? renderRules(sc.cc) : null;
}

export async function changelogView(db: D1Database, id: string): Promise<{ at: string; kind: string; text: string }[] | null> {
  if (!(await contestRow(db, id))) return null;
  const rows = (
    await db
      .prepare('SELECT at, kind, text FROM changelog_entries WHERE contest_id = ?1 ORDER BY at DESC, id DESC LIMIT 100')
      .bind(id)
      .all<{ at: number; kind: string; text: string }>()
  ).results;
  return rows.map((x) => ({ at: isoUtc(x.at), kind: x.kind, text: x.text }));
}

export async function activityView(db: D1Database, id: string): Promise<ActivityLine[] | null> {
  if (!(await contestRow(db, id))) return null;
  return recentActivity(db, { contestId: id, limit: 50 });
}
