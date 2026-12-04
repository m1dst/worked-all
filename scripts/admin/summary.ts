/**
 * `admin summary` (015 US3; FR-006; research R10): the week's counts for each active contest (open,
 * or uploads closed within the last 28 days) and one health line. Counts only, read only, in one D1
 * batch. Runtime-neutral. The season watch posts it every Monday.
 */
import { dayOf } from '../../apps/worker/src/scoring/usage.js';
import { DAILY_WRITES } from './status.js';

const DAY = 86_400;
const WEEK = 7 * DAY;
const RECENT = 28 * DAY;
/** A day that used this share of the write allowance is flagged. */
export const BUSY_SHARE = 0.8;

export interface SummaryContest {
  id: string;
  title: string;
  status: string;
  entrants: number;
  uploadsWeek: number;
  contactsWeek: number;
  contactsTotal: number;
  /** Whole days until uploads close; 0 once closed. */
  daysToClose: number;
}

export interface SummaryReport {
  contests: SummaryContest[];
  health: {
    countryVersion: string | null;
    countryAgeDays: number | null;
    backupAgeDays: number | null;
    busiestDay: { day: string; rowsWritten: number; share: number; high: boolean } | null;
  };
}

/** `lastBackup` comes from status (manifests on disk, or the audit log). */
export async function summaryReport(db: D1Database, now: number, lastBackup: { ageDays: number } | null): Promise<SummaryReport> {
  const weekAgo = now - WEEK;
  const [contests, country, usage] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT c.id, c.title, c.status, c.uploads_close_at,
           (SELECT COUNT(*) FROM entries e WHERE e.contest_id = c.id AND e.status = 'active') AS entrants,
           (SELECT COUNT(*) FROM import_finishes f WHERE f.contest_id = c.id AND f.finished_at > ?2) AS uploads_week,
           (SELECT COALESCE(SUM(i.records_accepted), 0) FROM import_finishes f JOIN imports i ON i.id = f.import_id
              WHERE f.contest_id = c.id AND f.finished_at > ?2) AS contacts_week,
           (SELECT COUNT(*) FROM contacts k JOIN entries e ON e.player_id = k.player_id AND e.contest_id = c.id AND e.status = 'active'
              WHERE k.qso_at BETWEEN c.starts_at AND c.ends_at) AS contacts_total
         FROM contests c
         WHERE c.status <> 'draft' AND c.starts_at <= ?1 AND c.uploads_close_at > ?1 - ${RECENT}
         ORDER BY c.starts_at, c.id`,
      )
      .bind(now, weekAgo),
    db.prepare('SELECT marker, retrieved_at FROM country_file_versions ORDER BY id DESC LIMIT 1'),
    db
      .prepare('SELECT day, rows_written FROM usage_daily WHERE day > ?1 AND day <= ?2 ORDER BY rows_written DESC, day DESC LIMIT 1')
      .bind(dayOf(weekAgo), dayOf(now)),
  ]);
  const cf = country!.results[0] as { marker: string; retrieved_at: number } | undefined;
  const busy = usage!.results[0] as { day: string; rows_written: number } | undefined;
  return {
    contests: (
      contests!.results as {
        id: string;
        title: string;
        status: string;
        uploads_close_at: number;
        entrants: number;
        uploads_week: number;
        contacts_week: number;
        contacts_total: number;
      }[]
    ).map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      entrants: c.entrants,
      uploadsWeek: c.uploads_week,
      contactsWeek: c.contacts_week,
      contactsTotal: c.contacts_total,
      daysToClose: Math.max(0, Math.ceil((c.uploads_close_at - now) / DAY)),
    })),
    health: {
      countryVersion: cf?.marker ?? null,
      countryAgeDays: cf ? Math.floor((now - cf.retrieved_at) / DAY) : null,
      backupAgeDays: lastBackup?.ageDays ?? null,
      busiestDay: busy
        ? { day: busy.day, rowsWritten: busy.rows_written, share: busy.rows_written / DAILY_WRITES, high: busy.rows_written >= BUSY_SHARE * DAILY_WRITES }
        : null,
    },
  };
}

const plural = (k: number, w: string) => `${k.toLocaleString('en-GB')} ${w}${k === 1 ? '' : 's'}`;

export function summaryText(r: SummaryReport): string {
  const lines = ['Worked All weekly summary', '', 'Contests:'];
  if (!r.contests.length) lines.push('  none open or recently closed');
  for (const c of r.contests)
    lines.push(
      `  ${c.id.padEnd(16)} ${c.status.padEnd(9)} ${plural(c.entrants, 'entrant')}; ${plural(c.uploadsWeek, 'upload')} and ${plural(c.contactsWeek, 'contact')} this week; ${plural(c.contactsTotal, 'contact')} in all; ${
        c.daysToClose > 0 ? `uploads close in ${plural(c.daysToClose, 'day')}` : 'uploads closed'
      }`,
    );
  const h = r.health;
  lines.push(
    '',
    `Country file: ${h.countryVersion ? `${h.countryVersion}, ${h.countryAgeDays} days old` : 'none'}`,
    `Last backup: ${h.backupAgeDays === null ? 'none recorded' : `${h.backupAgeDays} days ago`}`,
    `Busiest day this week: ${h.busiestDay ? `${h.busiestDay.day}, ${Math.round(h.busiestDay.share * 100)} % of the write allowance${h.busiestDay.high ? ' (close to the limit)' : ''}` : 'no writes recorded'}`,
  );
  return lines.join('\n');
}
