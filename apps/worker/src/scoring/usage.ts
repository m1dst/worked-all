/**
 * Daily rows-written ledger (005 T014; research R9). D1's Free plan allows 100,000 rows written a
 * day; uploads stop at 70,000 so scoring (stopping at 90,000) and sign-ins always have room.
 * Counts come from D1's own `meta.rows_written`, so they include index writes.
 */
import { SCORING_READS_PER_DAY, SCORING_ROWS_PER_DAY, UPLOAD_ROWS_PER_DAY } from './limits.js';

const DAY = 86_400;

export const dayOf = (now: number) => new Date(now * 1000).toISOString().slice(0, 10);
/** The next 00:00 UTC. */
export const nextMidnight = (now: number) => (Math.floor(now / DAY) + 1) * DAY;

export function rowsWrittenBy(results: readonly { meta?: { rows_written?: number } }[]): number {
  return results.reduce((n, r) => n + (r.meta?.rows_written ?? 0), 0);
}

/**
 * 039: what a scoring step adds besides its writes: the rows it read (FR-006), and, once a round,
 * the runner's mirror for `doctor` (`runner_rounds`, `runner_last_at`; research R5).
 */
export interface LedgerExtra {
  rowsRead?: number;
  round?: boolean;
}

/** Statement adding `rows` (and `uploads`, rows read, a runner round) to today's ledger. Its own write is counted too. */
export function recordWritesStmt(db: D1Database, rows: number, now: number, uploads = 0, extra: LedgerExtra = {}): D1PreparedStatement {
  const round = extra.round ? 1 : 0;
  return db
    .prepare(
      `INSERT INTO usage_daily (day, rows_written, uploads, scoring_rows_read, runner_rounds, runner_last_at) VALUES (?1, ?2, ?3, ?4, ?5, CASE WHEN ?5 = 1 THEN ?6 END)
       ON CONFLICT (day) DO UPDATE SET rows_written = rows_written + excluded.rows_written, uploads = uploads + excluded.uploads,
         scoring_rows_read = scoring_rows_read + excluded.scoring_rows_read, runner_rounds = runner_rounds + excluded.runner_rounds,
         runner_last_at = CASE WHEN excluded.runner_last_at IS NULL THEN runner_last_at ELSE MAX(COALESCE(runner_last_at, 0), excluded.runner_last_at) END`,
    )
    .bind(dayOf(now), rows + 1, uploads, extra.rowsRead ?? 0, round, now);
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

/** 039: the `scoring.runner` switch (data-model.md): missing means on. */
export type RunnerSwitch = 'on' | 'off';
export const RUNNER_SWITCH_KEY = 'scoring.runner';
export const runnerSwitchOf = (valueJson: string | null | undefined): RunnerSwitch => (valueJson === '"off"' ? 'off' : 'on');

export type ScoringGuard = { ok: true; runner: RunnerSwitch } | { ok: false; reason: 'writes' | 'reads'; resumesAt: number; runner: RunnerSwitch };

/**
 * Whether scoring may step today, in one query: rows written under 90,000 (005 research R9) and,
 * since 039, rows read by scoring under 2,500,000 (FR-006). It also reads the runner switch, so the
 * runner's round needs no other query to decide.
 */
export async function scoringMayRun(db: D1Database, now: number): Promise<ScoringGuard> {
  const r = await db
    .prepare(
      `SELECT (SELECT rows_written FROM usage_daily WHERE day = ?1) AS written, (SELECT scoring_rows_read FROM usage_daily WHERE day = ?1) AS read,
              (SELECT value_json FROM settings WHERE key = ?2) AS runner`,
    )
    .bind(dayOf(now), RUNNER_SWITCH_KEY)
    .first<{ written: number | null; read: number | null; runner: string | null }>();
  const runner = runnerSwitchOf(r?.runner);
  if ((r?.written ?? 0) >= SCORING_ROWS_PER_DAY) return { ok: false, reason: 'writes', resumesAt: nextMidnight(now), runner };
  if ((r?.read ?? 0) >= SCORING_READS_PER_DAY) return { ok: false, reason: 'reads', resumesAt: nextMidnight(now), runner };
  return { ok: true, runner };
}

/** Drops ledger rows older than 30 days (called by the weekly prune). */
export function pruneUsageStmt(db: D1Database, now: number): D1PreparedStatement {
  return db.prepare('DELETE FROM usage_daily WHERE day < ?1').bind(dayOf(now - 30 * DAY));
}
