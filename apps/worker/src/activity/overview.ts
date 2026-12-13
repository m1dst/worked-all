/**
 * 030 `GET /organiser/activity` (contracts/http.md; research R7, R8, R11): the season, the headline
 * figures, the weekly chart and the scheme rows, in one D1 batch over the summary tables, `entries`
 * and `players`. Nothing here reads `imports` or scores anything.
 */
import { isoWeek } from '../public/snapshot.js';
import { UPLOAD_ROWS_PER_DAY } from '../scoring/limits.js';
import { dayOf, nextMidnight } from '../scoring/usage.js';
import { weekStart } from './fold.js';
import { quietDaysOf, quietDaysStmt } from './settings.js';

const DAY = 86_400;
const FINISHED = "('closed', 'judging', 'final')";

/** The season's schemes: the open ones or, with none open, those that ended last (research R7). */
export const SEASON = `season AS (
  SELECT id FROM contests WHERE status = 'open'
  UNION ALL
  SELECT id FROM contests WHERE status IN ${FINISHED} AND NOT EXISTS (SELECT 1 FROM contests WHERE status = 'open')
    AND ends_at = (SELECT MAX(ends_at) FROM contests WHERE status IN ${FINISHED}))`;

/** Members taking part: an active entry by an active player. */
const TAKING_PART = "FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active' WHERE e.status = 'active'";

export interface WeekRow {
  week: string;
  uploads: number;
  uploaders: number;
  accepted: number;
  removed: number;
  hand: number;
  improved: number;
}
interface StoredWeek extends WeekRow {
  contest_id: string;
}
interface SeasonRow {
  id: string;
  title: string;
  status: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export interface SchemeFigures {
  id: string;
  title: string;
  status: string;
  entrants: number;
  uploaded: number;
  neverUploaded: number;
  uploads30: number;
  accepted30: number;
  trend: number[];
}

export interface Overview {
  season: { kind: 'open' | 'recent'; endedAt?: string; schemes: { id: string; title: string; status: string }[] };
  quietDays: number;
  headline: {
    takingPart: number;
    uploaded7: number;
    uploaded30: number;
    enteredNeverUploaded: number;
    newMembersThisMonth: number;
    thisWeek: { week: string; uploads: number; accepted: number };
    lastWeek: { week: string; uploads: number; accepted: number };
  };
  weeks: Omit<WeekRow, 'improved'>[];
  schemes: SchemeFigures[];
  usage: {
    today: { rowsWritten: number; stopAt: number; resetsAt: string };
    days: { day: string; rowsWritten: number; paused: boolean }[];
  };
}

/** Every ISO week from the one holding `from` to the one holding `to`, in order. */
export function weeksBetween(from: number, to: number): string[] {
  const out: string[] = [];
  for (let t = weekStart(from); t <= to; t += 7 * DAY) out.push(isoWeek(t));
  return out;
}

const empty = (week: string): WeekRow => ({ week, uploads: 0, uploaders: 0, accepted: 0, removed: 0, hand: 0, improved: 0 });

/** One scheme's weeks, dense from its first week to now (or its uploads closing). */
export function schemeWeeks(rows: readonly StoredWeek[], c: Pick<SeasonRow, 'id' | 'starts_at' | 'uploads_close_at'>, now: number): WeekRow[] {
  const by = new Map(rows.filter((r) => r.contest_id === c.id).map((r) => [r.week, r]));
  return weeksBetween(c.starts_at, Math.min(now, c.uploads_close_at)).map((w) => {
    const r = by.get(w);
    return r ? { week: w, uploads: r.uploads, uploaders: r.uploaders, accepted: r.accepted, removed: r.removed, hand: r.hand, improved: r.improved } : empty(w);
  });
}

/** The scheme row of the overview (US2): entries and the last 30 days from its weeks. */
export function schemeFigures(
  c: SeasonRow,
  entries: { entrants: number; uploaded: number } | undefined,
  rows: readonly StoredWeek[],
  now: number,
): SchemeFigures {
  const weeks = schemeWeeks(rows, c, now);
  const from = isoWeek(now - 30 * DAY);
  const recent = weeks.filter((w) => w.week >= from);
  const entrants = entries?.entrants ?? 0;
  const uploaded = entries?.uploaded ?? 0;
  return {
    id: c.id,
    title: c.title,
    status: c.status,
    entrants,
    uploaded,
    neverUploaded: entrants - uploaded,
    uploads30: recent.reduce((s, w) => s + w.uploads, 0),
    accepted30: recent.reduce((s, w) => s + w.accepted, 0),
    trend: weeks.map((w) => w.uploads),
  };
}

export async function activityOverview(db: D1Database, now: number): Promise<Overview> {
  const d = new Date(now * 1000);
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
  const [season, quiet, headline, weeks, entries, usage] = await db.batch([
    db.prepare(
      `WITH ${SEASON} SELECT id, title, status, starts_at, ends_at, uploads_close_at FROM contests WHERE id IN (SELECT id FROM season) ORDER BY starts_at, id`,
    ),
    quietDaysStmt(db),
    db
      .prepare(
        `WITH ${SEASON}, t AS (SELECT e.player_id, MAX(e.first_upload_at) AS up ${TAKING_PART} AND e.contest_id IN (SELECT id FROM season) GROUP BY e.player_id)
         SELECT COUNT(*) AS takingPart,
                COALESCE(SUM(m.last_upload_at >= ?1), 0) AS uploaded7,
                COALESCE(SUM(m.last_upload_at >= ?2), 0) AS uploaded30,
                COALESCE(SUM(t.up IS NULL), 0) AS enteredNeverUploaded,
                (SELECT COUNT(*) FROM players WHERE status = 'active' AND created_at >= ?3) AS newMembersThisMonth
           FROM t LEFT JOIN member_activity m ON m.player_id = t.player_id`,
      )
      .bind(now - 7 * DAY, now - 30 * DAY, monthStart),
    db.prepare(
      `WITH ${SEASON} SELECT contest_id, week, uploads, uploaders, accepted, removed, hand, improved FROM activity_weeks WHERE contest_id = '*' OR contest_id IN (SELECT id FROM season)`,
    ),
    db.prepare(
      `WITH ${SEASON} SELECT e.contest_id AS id, COUNT(*) AS entrants, COUNT(e.first_upload_at) AS uploaded ${TAKING_PART} AND e.contest_id IN (SELECT id FROM season) GROUP BY e.contest_id`,
    ),
    // US4 (research R9): the ledger uploads and scoring read; every day is kept.
    db.prepare('SELECT day, rows_written FROM usage_daily WHERE day >= ?1 AND day <= ?2').bind(dayOf(now - 29 * DAY), dayOf(now)),
  ]);
  const schemes = season!.results as SeasonRow[];
  const written = new Map((usage!.results as { day: string; rows_written: number }[]).map((u) => [u.day, u.rows_written]));
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = dayOf(now - (29 - i) * DAY);
    const rowsWritten = written.get(day) ?? 0;
    return { day, rowsWritten, paused: rowsWritten >= UPLOAD_ROWS_PER_DAY };
  });
  const rows = weeks!.results as StoredWeek[];
  const h = headline!.results[0] as Omit<Overview['headline'], 'thisWeek' | 'lastWeek'>;
  const overall = new Map(rows.filter((r) => r.contest_id === '*').map((r) => [r.week, r]));
  const weekOf = (week: string) => ({ week, uploads: overall.get(week)?.uploads ?? 0, accepted: overall.get(week)?.accepted ?? 0 });
  const open = schemes.some((s) => s.status === 'open');
  const endedAt = schemes.length && !open ? Math.max(...schemes.map((s) => s.ends_at)) : null;
  const shown = schemes.length
    ? weeksBetween(Math.min(...schemes.map((s) => s.starts_at)), Math.min(now, Math.max(...schemes.map((s) => s.uploads_close_at))))
    : [];
  const byEntries = new Map((entries!.results as { id: string; entrants: number; uploaded: number }[]).map((e) => [e.id, e]));
  return {
    season: {
      kind: open || !schemes.length ? 'open' : 'recent',
      ...(endedAt !== null ? { endedAt: new Date(endedAt * 1000).toISOString() } : {}),
      schemes: schemes.map((s) => ({ id: s.id, title: s.title, status: s.status })),
    },
    quietDays: quietDaysOf((quiet!.results[0] as { value_json?: string } | undefined)?.value_json),
    headline: {
      takingPart: h.takingPart,
      uploaded7: h.uploaded7,
      uploaded30: h.uploaded30,
      enteredNeverUploaded: h.enteredNeverUploaded,
      newMembersThisMonth: h.newMembersThisMonth,
      thisWeek: weekOf(isoWeek(now)),
      lastWeek: weekOf(isoWeek(now - 7 * DAY)),
    },
    weeks: shown.map((w) => {
      const r = overall.get(w);
      return { week: w, uploads: r?.uploads ?? 0, uploaders: r?.uploaders ?? 0, accepted: r?.accepted ?? 0, removed: r?.removed ?? 0, hand: r?.hand ?? 0 };
    }),
    schemes: schemes.map((s) => schemeFigures(s, byEntries.get(s.id), rows, now)),
    usage: {
      today: { rowsWritten: written.get(dayOf(now)) ?? 0, stopAt: UPLOAD_ROWS_PER_DAY, resetsAt: new Date(nextMidnight(now) * 1000).toISOString() },
      days,
    },
  };
}
