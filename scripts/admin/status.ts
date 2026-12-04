/**
 * `admin status` (008 research R3; data-model "Status report"): what needs attention, read only,
 * in one D1 batch plus a list of backup manifests the caller found on disk. Runtime-neutral.
 *
 * 015: every action has a stable `code` (no counts, so a repeat can be told from a change) and the
 * command that deals with it (specs/015-season-watch/contracts/status-actions.md), and status
 * reports scheduled jobs that have stopped or keep failing, and backups recorded in the audit log.
 */
import { nextTransition, utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { UPLOAD_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import { dayOf } from '../../apps/worker/src/scoring/usage.js';

export const DAILY_WRITES = 100_000;
const DAY = 86_400;
const BACKUP_STALE_DAYS = 30;
/** 015: no scheduler heartbeat for longer than this means the scheduled jobs have stopped. */
export const STOPPED_AFTER = 3_600;
/** 015: this many failed runs in a row makes a job an action. */
export const FAILING_AFTER = 3;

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
  lastBackup: { file: string; createdAt: string; ageDays: number; source: 'file' | 'audit' } | null;
  /** 015: when the scheduled jobs last ran (the heartbeat), and whether that's too long ago. */
  scheduler: { lastRunAt: string | null; stopped: boolean };
  /** 015: each scheduled job's last outcome and its run of consecutive failures. */
  jobs: { job: string; lastStatus: string | null; lastRunAt: string | null; failures: number; failing: boolean }[];
  actions: StatusAction[];
  /** The actions' texts (008), kept for the text output, launch check and JSON users. */
  needsAction: string[];
}

/** 015: one thing that needs the organiser. */
export interface StatusAction {
  /** Stable while the condition is unchanged; no counts (contracts/status-actions.md). */
  code: string;
  text: string;
  /** The command that deals with it, as typed; empty when there's nothing to run. */
  command: string;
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
  const [contests, requests, jobs, usage, country, staging, lastRun, held, aliases, codes, unseeded, heartbeat, jobRows, backupAudit] = await db.batch<
    Record<string, unknown>
  >([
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
    // 015: the health record (migration 0008) and the newest backup recorded in the audit log.
    db.prepare('SELECT at FROM scheduler_heartbeat WHERE id = 1'),
    db.prepare('SELECT job, last_status, last_run_at, last_reason, failures FROM job_state ORDER BY job'),
    db.prepare("SELECT MAX(at) AS at FROM audit_log WHERE action = 'backup.taken'"),
  ]);
  const env = environment === 'remote' ? ' --env remote' : '';
  const n = (r: D1Result<Record<string, unknown>> | undefined) => Number(r?.results[0]?.n ?? 0);
  const actions: StatusAction[] = [];
  const act = (code: string, text: string, command = '') => void actions.push({ code, text, command });

  // 015: stopped and failing scheduled jobs come first: they hide every other problem.
  const beatAt = (heartbeat!.results[0] as { at: number } | undefined)?.at ?? null;
  const stopped = beatAt === null ? environment === 'remote' : now - beatAt > STOPPED_AFTER;
  if (stopped)
    act('jobs-stopped', beatAt === null ? 'scheduled jobs have never run' : `scheduled jobs have not run since ${utcText(beatAt)}`, 'npm run doctor');
  const jobList = (
    jobRows!.results as { job: string; last_status: string | null; last_run_at: number | null; last_reason: string | null; failures: number }[]
  ).map((j) => {
    const failing = j.failures >= FAILING_AFTER;
    if (failing)
      act(
        `job-failing:${j.job}`,
        `${j.job} has failed ${j.failures} runs in a row${j.last_reason ? `: ${j.last_reason}` : ''}`,
        j.job.startsWith('country-')
          ? `npm run refdata -- country check${env}`
          : j.job === 'members-sync' || j.job === 'invited-sync'
            ? `npm run refdata -- status${env}`
            : 'npm run doctor',
      );
    return { job: j.job, lastStatus: j.last_status, lastRunAt: j.last_run_at === null ? null : iso(j.last_run_at), failures: j.failures, failing };
  });

  for (const u of unseeded!.results as { id: string; status: string }[])
    act(
      `bingo-seed:${u.id}`,
      `${u.id} is a Bingo contest with no seed (BINGO_SEED_MISSING), so no card can be drawn: register it again with --status ${u.status} to create one`,
      `npm run refdata -- contest register <file> --status ${u.status} --reason "…"${env}`,
    );

  const contestList = (contests!.results as unknown as ContestRow[]).map((row) => {
    const step = nextTransition(row);
    const next = step ? { to: step.to, dueAt: iso(step.dueAt), overdue: step.dueAt <= now } : null;
    if (next?.overdue)
      act(
        `contest-overdue:${row.id}:${step!.to}`,
        `${row.id} should have become ${step!.to} on ${utcText(step!.dueAt)} (results advance ${row.id})`,
        `npm run admin -- results advance ${row.id}${env}`,
      );
    return { id: row.id, title: row.title, status: row.status, next };
  });

  const rowsWritten = Number(usage!.results[0]?.rows_written ?? 0);
  const uploadsPaused = rowsWritten >= UPLOAD_ROWS_PER_DAY;
  if (uploadsPaused) act('uploads-paused', `uploads are paused until midnight UTC: ${rowsWritten.toLocaleString('en-GB')} rows written today`);

  const v = country!.results[0] as { id: string; retrieved_at: number } | undefined;
  const st = staging!.results[0] as { marker: string; retrieved_at: number; stage: string } | undefined;
  if (st)
    act(
      `country-staged:${st.marker}`,
      `a country file update (${st.marker}) is staged at "${st.stage}" and waiting (country versions; country check)`,
      `npm run admin -- country versions${env}`,
    );
  if (!v) act('country-none', 'no country file yet (country check or country import <file>)', `npm run refdata -- country check${env}`);

  const run = lastRun!.results[0] as { list: string; status: string; finished_at: number | null } | undefined;
  const heldRuns = n(held);
  if (heldRuns)
    act('members-held', `${plural(heldRuns, 'members sync')} held for confirmation (members confirm <run>)`, `npm run admin -- members confirm <run>${env}`);

  const aliasRequests = n(aliases);
  if (aliasRequests) act('aliases-waiting', `${plural(aliasRequests, 'alias request')} waiting (aliases pending)`, `npm run admin -- aliases pending${env}`);

  const mine = backups.filter((b) => b.environment === environment).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const newest = mine[0];
  // 015: a backup recorded in the audit log counts too (the scheduled watch has no backups folder).
  const auditAt = (backupAudit!.results[0] as { at: number | null } | undefined)?.at ?? null;
  const fileAt = newest ? Date.parse(newest.createdAt) / 1000 : null;
  const ageOf = (t: number) => Math.max(0, Math.floor((now - t) / DAY));
  const lastBackup =
    fileAt !== null && (auditAt === null || fileAt >= auditAt)
      ? { file: newest!.file, createdAt: newest!.createdAt, ageDays: ageOf(fileAt), source: 'file' as const }
      : auditAt !== null
        ? { file: '(recorded in the audit log)', createdAt: iso(auditAt), ageDays: ageOf(auditAt), source: 'audit' as const }
        : null;
  const backupCommand = environment === 'remote' ? 'npm run admin -- backup --env remote --encrypt' : 'npm run admin -- backup';
  if (!lastBackup) act('backup-none', 'no backup yet (backup)', backupCommand);
  else if (lastBackup.ageDays > BACKUP_STALE_DAYS) act('backup-stale', `the last backup is older than ${BACKUP_STALE_DAYS} days (backup)`, backupCommand);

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
    scheduler: { lastRunAt: beatAt === null ? null : iso(beatAt), stopped },
    jobs: jobList,
    actions,
    needsAction: actions.map((a) => a.text),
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
    `Scheduled jobs: ${r.scheduler.lastRunAt ? `last ran ${r.scheduler.lastRunAt}` : 'never run'}${
      r.jobs.some((j) => j.failing)
        ? `; failing: ${r.jobs
            .filter((j) => j.failing)
            .map((j) => `${j.job} (${j.failures})`)
            .join(', ')}`
        : ''
    }`,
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
