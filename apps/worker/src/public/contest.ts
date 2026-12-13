/**
 * Home and contest pages' data (006 US2): what's on, each contest's overview, rules, changelog
 * and activity. Public data only; responses are cached by version (`cache.ts`).
 */
import { publicSecrets, type PublicSecretScope } from '../contests/secrets.js';
import { describeEntrantPredicate, renderRules, type Contest, type RulesView } from '@worked-all/rules-engine';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { ruleSentence } from '../entries/service.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { amendmentChangelog } from '../contests/amend.js';
import { recentActivity, type ActivityLine } from './activity.js';
import { awardsInShowingOrder } from './award-order.js';
import { boardView, cachedStandings, type BoardView } from './boards.js';
import { cachedJson } from './cache.js';
import { countriesList, homeFlag, type CountryItem } from './countries.js';
import { boardVersionStmt } from './versions.js';
import { rulesBingo } from './bingo.js';
import { SHOWING_SQL } from '../wrapped/view.js';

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
  /** 007 (FR-024): contests whose results were published in the last 30 days, with their winners. */
  winners: { id: string; title: string; publishedAt: string; awards: { title: string; callsigns: string[]; flags: (string | null)[]; whole: boolean }[] }[];
  /** 029: the newest Year on the Air edition showing, for the banner; null when none is. */
  wrapped: { year: number } | null;
}

const WINNERS_DAYS = 30;

async function recentWinners(db: D1Database, now: number): Promise<HomeView['winners']> {
  const rows = (
    await db
      .prepare(
        `SELECT c.id, c.title, c.rules_json, f.published_at, a.award_id, a.title AS award, a.segment, a.callsign, he.home_entity AS home
           FROM contests c JOIN result_revisions f ON f.contest_id = c.id AND f.revision = 1
           JOIN award_results a ON a.contest_id = c.id AND a.place = 1 AND a.player_id IS NOT NULL
                AND a.revision = (SELECT MAX(revision) FROM result_revisions r WHERE r.contest_id = c.id)
           LEFT JOIN entries he ON he.contest_id = a.contest_id AND he.player_id = a.player_id
          WHERE c.status = 'final' AND f.published_at >= ?1
          ORDER BY f.published_at DESC, c.id, a.award_id, a.seq`,
      )
      .bind(now - WINNERS_DAYS * 86_400)
      .all<{
        id: string;
        title: string;
        rules_json: string;
        published_at: number;
        award_id: string;
        award: string;
        segment: string | null;
        callsign: string;
        home: string | null;
      }>()
  ).results;
  type Won = { id: string; segment: string | null; title: string; callsigns: string[]; flags: (string | null)[] };
  const out = new Map<string, Omit<HomeView['winners'][number], 'awards'> & { order: string[]; byAward: Map<string, Won> }>();
  for (const r of rows) {
    const c =
      out.get(r.id) ??
      out
        .set(r.id, {
          id: r.id,
          title: r.title,
          publishedAt: new Date(r.published_at * 1000).toISOString(),
          order: ((JSON.parse(r.rules_json) as Contest).awards ?? []).map((a) => a.id),
          byAward: new Map(),
        })
        .get(r.id)!;
    const a =
      c.byAward.get(r.award_id) ?? c.byAward.set(r.award_id, { id: r.award_id, segment: r.segment, title: r.award, callsigns: [], flags: [] }).get(r.award_id)!;
    a.callsigns.push(r.callsign);
    a.flags.push(homeFlag(r.home).flag ?? null);
  }
  // Period awards first, in the rules' order; whole-contest awards (the overall winner) last.
  return [...out.values()].map(({ byAward, order, ...c }) => ({
    ...c,
    awards: awardsInShowingOrder([...byAward.values()], order).map((a) => ({
      title: a.title,
      callsigns: a.callsigns,
      flags: a.flags,
      whole: a.segment === null,
    })),
  }));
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
        boardVersionStmt(db, contestId, now),
        async () => (await boardView(db, contestId, boardId, now)) ?? Promise.reject(new NoBoard()),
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
  const showing = await db.prepare(SHOWING_SQL).first<{ year: number }>();
  return {
    contests,
    activity: await recentActivity(db, { limit: 10 }),
    winners: await recentWinners(db, now),
    wrapped: showing ? { year: showing.year } : null,
  };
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
  /** 011: the period in progress for a contest with periods (its board and what it counts), else null. */
  currentSegment: { id: string; title: string; counts: string; board: string | null } | null;
  /** 025 (FR-018): present for a contest re-run from members' logs; its note is shown on Overview and Results. */
  rerun?: { note: string };
}

/** "Collect continents." / "Collect squares, 6m only." From the document alone (no reference data). */
export function segmentCounts(contest: Contest, segmentId: string): string {
  const seg = contest.period.segments?.find((s) => s.id === segmentId);
  if (!seg) return '';
  const entity = seg.rules?.entity ?? contest.entity;
  const plural = entity.labelPlural ?? `${entity.label}s`;
  const parts: string[] = [];
  const bands = seg.contacts?.bands;
  if (bands && bands !== 'all') parts.push(`${bands.join(', ')} only`);
  if (seg.contacts?.propagation?.only?.length) parts.push(`via ${seg.contacts.propagation.only.join(' or ')} only`);
  if (seg.contacts?.where) parts.push('with a condition (see the rules)');
  return `Collect ${plural}${parts.length ? `, ${parts.join(', ')}` : ''}.`;
}

/** The segment in progress at `now`, if any. */
export function currentSegmentOf(contest: Contest, now: number): ContestView['currentSegment'] {
  const seg = contest.period.segments?.find((s) => Date.parse(s.start) / 1000 <= now && now < Date.parse(s.end) / 1000);
  if (!seg) return null;
  const board = contest.leaderboards.find((l) => l.segment === seg.id && !l.hidden)?.id ?? null;
  return { id: seg.id, title: seg.title, counts: segmentCounts(contest, seg.id), board };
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
  const rerun = await db.prepare('SELECT note FROM contest_reruns WHERE contest_id = ?1').bind(id).first<{ note: string }>();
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
    currentSegment: currentSegmentOf(r.contest, now),
    ...(rerun ? { rerun: { note: rerun.note } } : {}),
  };
}

/**
 * The engine's rules page for the contest as published (identical to the organiser's preview). A
 * Bingo contest adds its seed block: the fingerprint, and the seed once uploads close (011).
 */
export async function rulesView(
  db: D1Database,
  refStore: RefStore,
  id: string,
  now: number,
): Promise<(RulesView & { bingo?: Awaited<ReturnType<typeof rulesBingo>>; secretBonuses?: PublicSecretScope[]; countries?: CountryItem[] }) | null> {
  const r = await contestRow(db, id);
  if (!r) return null;
  const sc = await compiledFor(refStore, db, id, now);
  if (!sc) return null;
  // 008: the contest's amendments, shown as the rules page's "Changes" section (constitution V).
  // 023 (ADR-0024): secret bonuses: fingerprints always, a scope's rules once it is revealed.
  const secrets = await publicSecrets(db, r.contest, now);
  const revealed = (secrets ?? []).flatMap((x) => (x.revealed ? [{ scope: x.scope, ...x.revealed }] : []));
  const view = renderRules(sc.cc, { changelog: await amendmentChangelog(db, id), revealed });
  const bingo = await rulesBingo(db, r.contest, r.uploads_close_at, now);
  // 028: the countries that count, each with its flag (a country contest only).
  const countries = countriesList(sc.cc);
  return { ...view, ...(bingo ? { bingo } : {}), ...(secrets ? { secretBonuses: secrets } : {}), ...(countries ? { countries } : {}) };
}

/** 023: the verifier's data: the contest and its secret scopes (404 for a contest without secret bonuses). */
export async function secretsView(
  db: D1Database,
  id: string,
  now: number,
): Promise<{ id: string; title: string; scopes: (PublicSecretScope & { title: string })[] } | null> {
  const r = await contestRow(db, id);
  if (!r) return null;
  const scopes = await publicSecrets(db, r.contest, now);
  const titleOf = (scope: string) => (scope === '*' ? 'The whole contest' : (r.contest.period.segments?.find((s) => s.id === scope)?.title ?? scope));
  return scopes ? { id: r.contest.id, title: r.contest.title, scopes: scopes.map((s) => ({ ...s, title: titleOf(s.scope) })) } : null;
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
