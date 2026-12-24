/**
 * Shared helpers for the Worker tests (003). Windows note: run the Workers projects from a path
 * with an upper-case drive letter (`L:\...`); with `l:\...` the Workers pool fails to find the
 * Vitest runner (affects the 002 rules-engine-workers project too).
 */
import { env } from 'cloudflare:test';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { clearPublicMemo } from '../src/public/cache.js';

const TABLES = [
  // 040
  'account_notices',
  'player_identity',
  // 035
  'contact_downloads',
  // 032
  'qrz_records',
  'qrz_links',
  // 031
  'newsletter_issues',
  // 030
  'import_scheme_counts',
  'activity_weeks',
  'member_activity',
  // 029
  'wrapped_club',
  'wrapped_members',
  'wrapped_years',
  // 027
  'avatar_notices',
  'avatars',
  // 026
  'fun_award_results',
  'fun_award_settings',
  // 025
  'rerun_entrants',
  'contest_reruns',
  // 023
  'contest_secrets',
  // 024
  'organiser_notices',
  'organisers',
  // 011
  'bingo_cards',
  'contest_seeds',
  // 008
  'contest_amendments',
  // 007 (children first)
  'certificates',
  'award_results',
  'result_rows',
  'result_revisions',
  // 006 (children first)
  'archive_rows',
  'archive_tables',
  'archive_schemes',
  'activity',
  'rank_snapshots',
  'public_cache',
  'site_versions',
  'contest_versions',
  // 005 (children first)
  'rescore_scans',
  'import_finishes',
  'scoring_jobs',
  'scores',
  'credits',
  'contact_exclusions',
  'adjustments',
  'contacts',
  'import_batches',
  'imports',
  'usage_daily',
  // 033
  'soundtrack_chunks',
  // 004 (children first)
  'entries',
  'alias_requests',
  'sessions',
  'credentials',
  'player_aliases',
  'players',
  'registration_allowlist',
  'rate_limits',
  'settings',
  'contests',
  // 003
  'rescore_requests',
  'changelog_entries',
  'contest_refdata_applied',
  'contest_refdata',
  'sync_runs',
  'list_overrides',
  'list_periods',
  'lists',
  'country_file_refusals',
  'country_file_staging',
  'country_file_versions',
  'job_state',
  'scheduler_heartbeat',
];

/** Empties every table and restores the migration's seed rows. */
export async function resetDb(db: D1Database = env.DB): Promise<void> {
  // Per-isolate caches are keyed by version ids, which a reset database reuses with other contents.
  clearContestCache();
  clearCountryTableCache();
  clearListSnapshotCache();
  clearPublicMemo();
  await db.batch([
    ...TABLES.map((t) => db.prepare(`DELETE FROM ${t}`)),
    // audit_log is append-only in production; tests lift the guard only to reset it.
    db.prepare('DROP TRIGGER IF EXISTS audit_log_no_delete'),
    db.prepare('DELETE FROM audit_log'),
    db.prepare("CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END"),
    db.prepare('DROP TRIGGER IF EXISTS declaration_changes_no_delete'),
    db.prepare('DELETE FROM declaration_changes'),
    db.prepare(
      "CREATE TRIGGER declaration_changes_no_delete BEFORE DELETE ON declaration_changes BEGIN SELECT RAISE(ABORT, 'declaration_changes is append-only'); END",
    ),
    db.prepare("INSERT INTO lists (name, kind, revision, updated_at) VALUES ('members', 'synced', 0, 0), ('invited', 'managed', 0, 0)"),
    db.prepare(
      "INSERT INTO job_state (job) VALUES ('country-check'), ('country-stage'), ('members-sync'), ('invited-sync'), ('freeze'), ('prune'), ('scoring')",
    ),
    // 006's weekly snapshot isn't due in tests unless a test makes it so (it would otherwise run first).
    db.prepare("INSERT INTO job_state (job, next_run_at) VALUES ('snapshot', 4102444800)"),
    // 024: nor is the daily organiser digest.
    db.prepare("INSERT INTO job_state (job, next_run_at) VALUES ('organiser-digest', 4102444800)"),
    // 031: nor is the weekly newsletter.
    db.prepare("INSERT INTO job_state (job, next_run_at) VALUES ('newsletter', 4102444800)"),
    // 032: nor are QRZ pulls.
    db.prepare("INSERT INTO job_state (job, next_run_at) VALUES ('qrz', 4102444800)"),
    // 040: the one-off "lists count aliases" re-score is done, as in production after the deploy;
    // otherwise every scheduled run in a test would queue a re-score of each open contest.
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.alias-lists-040', '{}', 0)"),
  ]);
}

/** 2027-01-15T12:00:00Z. */
export const JAN_15 = Date.UTC(2027, 0, 15, 12) / 1000;
export const DAY = 86_400;
export const HOUR = 3_600;

/**
 * Wraps a D1 database to count what D1 bills per invocation: each `first`/`all`/`run`/`raw` on a
 * statement and each `batch` is one query (a batch counts once, docs/FREE_TIER_BUDGET.md), and
 * the rows written (`meta.changes` of every write).
 */
export function countingDb(db: D1Database): {
  db: D1Database;
  queries: () => number;
  rowsWritten: () => number;
  rowsRead: () => number;
  heaviest: (n?: number) => { sql: string; rowsRead: number }[];
  ioMs: () => number;
  reset: () => void;
} {
  let queries = 0;
  // Rows read per statement, so a bench can name the heavy ones.
  let perSql: { sql: string; rowsRead: number }[] = [];
  let written = 0;
  let read = 0;
  // Time spent waiting for D1 (I/O, not billed as Worker CPU), so benches can subtract it.
  let io = 0;
  // D1 bills rows written including index updates (meta.rows_written); fall back to changed rows.
  const addMeta = (r: unknown, sql = '(batch)') => {
    const meta = (r as { meta?: { changes?: number; rows_written?: number; rows_read?: number } } | null)?.meta;
    const n = meta?.rows_written ?? meta?.changes;
    if (typeof n === 'number') written += n;
    if (typeof meta?.rows_read === 'number') {
      read += meta.rows_read;
      perSql.push({ sql, rowsRead: meta.rows_read });
    }
  };
  const counted =
    (target: D1PreparedStatement, fn: (...a: unknown[]) => Promise<unknown>, sql: string) =>
    async (...args: unknown[]) => {
      queries++;
      const t0 = performance.now();
      const r = await fn.apply(target, args);
      io += performance.now() - t0;
      addMeta(r, sql);
      return r;
    };
  const wrapStmt = (s: D1PreparedStatement, sql: string): D1PreparedStatement =>
    new Proxy(s, {
      get(target, prop, recv) {
        if (prop === '__target') return target;
        const v = Reflect.get(target, prop, recv);
        if (prop === 'bind') return (...args: unknown[]) => wrapStmt((v as (...a: unknown[]) => D1PreparedStatement).apply(target, args), sql);
        // first() runs the whole query as all() does; run it as all() so its rows read are counted.
        if (prop === 'first')
          return async (col?: string) => {
            const r = (await counted(target, target.all as (...a: unknown[]) => Promise<unknown>, sql)()) as { results: Record<string, unknown>[] };
            const row = r.results[0] ?? null;
            return col === undefined ? row : row === null ? null : (row[col] ?? null);
          };
        if (prop === 'all' || prop === 'raw' || prop === 'run') return counted(target, v as (...a: unknown[]) => Promise<unknown>, sql);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
  const unwrap = (s: D1PreparedStatement) => (s as unknown as { __target?: D1PreparedStatement }).__target ?? s;
  const wrapped = new Proxy(db, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === 'prepare') return (sql: string) => wrapStmt(target.prepare(sql), sql.replace(/\s+/g, ' ').trim());
      if (prop === 'batch') {
        return async (stmts: D1PreparedStatement[]) => {
          queries++;
          const t0 = performance.now();
          const res = await target.batch(stmts.map(unwrap));
          io += performance.now() - t0;
          for (const r of res) addMeta(r);
          return res;
        };
      }
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  return {
    db: wrapped,
    queries: () => queries,
    rowsWritten: () => written,
    rowsRead: () => read,
    heaviest: (n = 3) => [...perSql].sort((a, b) => b.rowsRead - a.rowsRead).slice(0, n),
    ioMs: () => io,
    reset: () => {
      queries = 0;
      written = 0;
      read = 0;
      perSql = [];
      io = 0;
    },
  };
}
