/**
 * `admin status` (008 research R3; data-model "Status report"): what needs attention, read only,
 * in one D1 batch plus a list of backup manifests the caller found on disk. Runtime-neutral.
 */
import { nextTransition, utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { UPLOAD_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import { dayOf } from '../../apps/worker/src/scoring/usage.js';

export const DAILY_WRITES = 100_000;
const DAY = 86_400;
const BACKUP_STALE_DAYS = 30;

/** A backup manifest found in the backups folder (only the fields status needs). */
export interface BackupSeen {
  file: string;
  createdAt: string;
  environment: string;
  database: string;
}

export interface StatusReport {
  contests: { id: string; title: string; status: string; next: { to: string; dueAt: string; overdue: boolean } | null }[];
  rescoring: { requests: number; jobs: number };
  allowance: { day: string; rowsWritten: number; limit: number; uploadsPausedAt: number; uploadsPaused: boolean };
  countryFile: {
    version: string | null;
    appliedAt: string | null;
    ageDays: number | null;
    staged: { marker: string; retrievedAt: string; stage: string } | null;
  };
  members: { lastRun: { list: string; status: string; finishedAt: string | null } | null; held: number };
  aliasRequests: number;
  recoveryCodesOutstanding: number;
  lastBackup: { file: string; createdAt: string; ageDays: number } | null;
  needsAction: string[];
}

const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000Z', 'Z');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

interface ContestRow {
  id: string;
  title: string;
  status: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export async function statusReport(db: D1Database, now: number, backups: readonly BackupSeen[], environment: string): Promise<StatusReport> {
  const [contests, requests, jobs, usage, country, staging, lastRun, held, aliases, codes, unseeded] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT id, title, status, starts_at, ends_at, uploads_close_at FROM contests ORDER BY starts_at, id'),
    db.prepare('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL'),
    db.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE status IN ('pending', 'running')"),
    db.prepare('SELECT rows_written FROM usage_daily WHERE day = ?1').bind(dayOf(now)),
    db.prepare('SELECT id, retrieved_at FROM country_file_versions ORDER BY id DESC LIMIT 1'),
    db.prepare("SELECT marker, retrieved_at, stage FROM country_file_staging WHERE stage <> 'applied'"),
    db.prepare('SELECT list, status, finished_at FROM sync_runs ORDER BY started_at DESC, id DESC LIMIT 1'),
    db.prepare("SELECT COUNT(*) AS n FROM sync_runs WHERE status = 'held'"),
    db.prepare("SELECT COUNT(*) AS n FROM alias_requests WHERE status = 'requested'"),
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM credentials WHERE kind = 'recovery_code' AND used_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?1)",
      )
      .bind(now),
    // 011: a published Bingo contest with no seed can't draw cards (BINGO_SEED_MISSING).
    db.prepare(
      `SELECT c.id, c.status FROM contests c WHERE c.status <> 'draft' AND json_extract(c.rules_json, '$.bingo') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM contest_seeds s WHERE s.contest_id = c.id) ORDER BY c.id`,
    ),
  ]);
  const n = (r: D1Result<Record<string, unknown>> | undefined) => Number(r?.results[0]?.n ?? 0);
  const actions: string[] = [];
  for (const u of unseeded!.results as { id: string; status: string }[])
    actions.push(
      `${u.id} is a Bingo contest with no seed (BINGO_SEED_MISSING), so no card can be drawn: register it again with --status ${u.status} to create one`,
    );

  const contestList = (contests!.results as unknown as ContestRow[]).map((row) => {
    const step = nextTransition(row);
    const next = step ? { to: step.to, dueAt: iso(step.dueAt), overdue: step.dueAt <= now } : null;
    if (next?.overdue) actions.push(`${row.id} should have become ${step!.to} on ${utcText(step!.dueAt)} (results advance ${row.id})`);
    return { id: row.id, title: row.title, status: row.status, next };
  });

  const rowsWritten = Number(usage!.results[0]?.rows_written ?? 0);
  const uploadsPaused = rowsWritten >= UPLOAD_ROWS_PER_DAY;
  if (uploadsPaused) actions.push(`uploads are paused until midnight UTC: ${rowsWritten.toLocaleString('en-GB')} rows written today`);

  const v = country!.results[0] as { id: string; retrieved_at: number } | undefined;
  const st = staging!.results[0] as { marker: string; retrieved_at: number; stage: string } | undefined;
  if (st) actions.push(`a country file update (${st.marker}) is staged at "${st.stage}" and waiting (country versions; country check)`);
  if (!v) actions.push('no country file yet (country check or country import <file>)');

  const run = lastRun!.results[0] as { list: string; status: string; finished_at: number | null } | undefined;
  const heldRuns = n(held);
  if (heldRuns) actions.push(`${plural(heldRuns, 'members sync')} held for confirmation (members confirm <run>)`);

  const aliasRequests = n(aliases);
  if (aliasRequests) actions.push(`${plural(aliasRequests, 'alias request')} waiting (aliases pending)`);

  const mine = backups.filter((b) => b.environment === environment).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const newest = mine[0];
  const lastBackup = newest
    ? { file: newest.file, createdAt: newest.createdAt, ageDays: Math.max(0, Math.floor((now - Date.parse(newest.createdAt) / 1000) / DAY)) }
    : null;
  if (!lastBackup) actions.push('no backup yet (backup)');
  else if (lastBackup.ageDays > BACKUP_STALE_DAYS) actions.push(`the last backup is older than ${BACKUP_STALE_DAYS} days (backup)`);

  return {
    contests: contestList,
    rescoring: { requests: n(requests), jobs: n(jobs) },
    allowance: { day: dayOf(now), rowsWritten, limit: DAILY_WRITES, uploadsPausedAt: UPLOAD_ROWS_PER_DAY, uploadsPaused },
    countryFile: {
      version: v?.id ?? null,
      appliedAt: v ? iso(v.retrieved_at) : null,
      ageDays: v ? Math.floor((now - v.retrieved_at) / DAY) : null,
      staged: st ? { marker: st.marker, retrievedAt: iso(st.retrieved_at), stage: st.stage } : null,
    },
    members: {
      lastRun: run ? { list: run.list, status: run.status, finishedAt: run.finished_at === null ? null : iso(run.finished_at) } : null,
      held: heldRuns,
    },
    aliasRequests,
    recoveryCodesOutstanding: n(codes),
    lastBackup,
    needsAction: actions,
  };
}

export function statusText(r: StatusReport, database: string): string {
  const lines = [`Worked All status: ${database}, ${r.allowance.day}`, '', 'Contests:'];
  if (r.contests.length === 0) lines.push('  none registered');
  for (const c of r.contests)
    lines.push(
      `  ${c.id.padEnd(16)} ${c.status.padEnd(9)} ${c.next ? `${c.next.overdue ? 'overdue: ' : 'next: '}${c.next.to} ${c.next.dueAt}` : c.status === 'judging' ? 'next: finalise when ready (results status)' : ''}`.trimEnd(),
    );
  const a = r.allowance;
  lines.push(
    '',
    `Re-scoring: ${plural(r.rescoring.requests, 'request')} and ${plural(r.rescoring.jobs, 'job')} pending`,
    `Today's writes: ${a.rowsWritten.toLocaleString('en-GB')} of ${a.limit.toLocaleString('en-GB')} rows; uploads ${a.uploadsPaused ? 'PAUSED' : `open (pause at ${a.uploadsPausedAt.toLocaleString('en-GB')})`}`,
    `Country file: ${r.countryFile.version ? `${r.countryFile.version}, ${r.countryFile.ageDays} days old` : 'none'}${r.countryFile.staged ? `; update ${r.countryFile.staged.marker} staged` : ''}`,
    `Members sync: ${r.members.lastRun ? `${r.members.lastRun.list} ${r.members.lastRun.status}${r.members.lastRun.finishedAt ? ` ${r.members.lastRun.finishedAt}` : ''}` : 'never run'}${r.members.held ? `; ${r.members.held} held` : ''}`,
    `Alias requests waiting: ${r.aliasRequests}`,
    `Recovery codes issued, not yet used: ${r.recoveryCodesOutstanding}`,
    `Last backup: ${r.lastBackup ? `${r.lastBackup.createdAt} (${r.lastBackup.ageDays} days ago), ${r.lastBackup.file}` : 'none'}`,
  );
  lines.push('', ...(r.needsAction.length ? r.needsAction.map((x) => `Action: ${x}`) : ['Nothing needs attention.']));
  return lines.join('\n');
}

/** 013 (launch check): entries open now on the members and invited lists. */
export async function listCounts(db: D1Database, now: number): Promise<{ members: number; invited: number; invitedGroups: string[] }> {
  const open = 'valid_from <= ?1 AND (valid_to IS NULL OR valid_to > ?1)';
  const [counts, groups] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT list, COUNT(*) AS n FROM list_periods WHERE ${open} AND list IN ('members', 'invited') GROUP BY list`).bind(now),
    db.prepare(`SELECT DISTINCT grp FROM list_periods WHERE ${open} AND list = 'invited' AND grp <> '' ORDER BY grp`).bind(now),
  ]);
  const of = (list: string) => Number((counts!.results as { list: string; n: number }[]).find((r) => r.list === list)?.n ?? 0);
  return { members: of('members'), invited: of('invited'), invitedGroups: (groups!.results as { grp: string }[]).map((r) => r.grp) };
}

/** 013 (launch check): the club's name and registration mode, or null when unset. */
export async function clubSettings(db: D1Database): Promise<{ clubName: string | null; registrationMode: string | null }> {
  const rows = (
    await db.prepare("SELECT key, value_json FROM settings WHERE key IN ('club.name', 'registration.mode')").all<{ key: string; value_json: string }>()
  ).results;
  const get = (k: string) => {
    const r = rows.find((x) => x.key === k);
    return r ? (JSON.parse(r.value_json) as string) : null;
  };
  return { clubName: get('club.name'), registrationMode: get('registration.mode') };
}
