/**
 * Daily rows-written ledger (005 T014; research R9). D1's Free plan allows 100,000 rows written a
 * day; uploads stop at 70,000 so scoring (stopping at 90,000) and sign-ins always have room.
 * Counts come from D1's own `meta.rows_written`, so they include index writes.
 */
import { SCORING_ROWS_PER_DAY, UPLOAD_ROWS_PER_DAY } from './limits.js';

const DAY = 86_400;

export const dayOf = (now: number) => new Date(now * 1000).toISOString().slice(0, 10);
/** The next 00:00 UTC. */
export const nextMidnight = (now: number) => (Math.floor(now / DAY) + 1) * DAY;

export function rowsWrittenBy(results: readonly { meta?: { rows_written?: number } }[]): number {
  return results.reduce((n, r) => n + (r.meta?.rows_written ?? 0), 0);
}

/** Statement adding `rows` (and `uploads`) to today's ledger. Its own write is counted too. */
export function recordWritesStmt(db: D1Database, rows: number, now: number, uploads = 0): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, ?2, ?3)
       ON CONFLICT (day) DO UPDATE SET rows_written = rows_written + excluded.rows_written, uploads = uploads + excluded.uploads`,
    )
    .bind(dayOf(now), rows + 1, uploads);
}

export async function recordWrites(db: D1Database, results: readonly { meta?: { rows_written?: number } }[], now: number, uploads = 0): Promise<void> {
  await recordWritesStmt(db, rowsWrittenBy(results), now, uploads).run();
}

export async function rowsWrittenToday(db: D1Database, now: number): Promise<number> {
  return (await db.prepare('SELECT rows_written FROM usage_daily WHERE day = ?1').bind(dayOf(now)).first<{ rows_written: number }>())?.rows_written ?? 0;
}

export async function uploadsOpen(db: D1Database, now: number): Promise<{ open: true } | { open: false; resumesAt: number }> {
  return (await rowsWrittenToday(db, now)) < UPLOAD_ROWS_PER_DAY ? { open: true } : { open: false, resumesAt: nextMidnight(now) };
}

export async function scoringMayRun(db: D1Database, now: number): Promise<boolean> {
  return (await rowsWrittenToday(db, now)) < SCORING_ROWS_PER_DAY;
}

/** Drops ledger rows older than 30 days (called by the weekly prune). */
export function pruneUsageStmt(db: D1Database, now: number): D1PreparedStatement {
  return db.prepare('DELETE FROM usage_daily WHERE day < ?1').bind(dayOf(now - 30 * DAY));
}
