/**
 * The status report: what needs an organiser (024 moved it here from scripts/admin/status.ts so
 * `admin status`, the season watch and the site's organiser page share one implementation).
 *
 * `admin status` (008 research R3; data-model "Status report"): what needs attention, read only,
 * in one D1 batch plus a list of backup manifests the caller found on disk. Runtime-neutral.
 *
 * 015: every action has a stable `code` (no counts, so a repeat can be told from a change) and the
 * command that deals with it (specs/015-season-watch/contracts/status-actions.md), and status
 * reports scheduled jobs that have stopped or keep failing, and backups recorded in the audit log.
 */
import { revealAt, secretFingerprint, type Contest, type SecretRule } from '@worked-all/rules-engine';
import { nextTransition, utcText } from '../lifecycle/transitions.js';
import { UPLOAD_ROWS_PER_DAY } from '../scoring/limits.js';
import { dayOf } from '../scoring/usage.js';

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
  contests: {
    id: string;
    title: string;
    status: string;
    next: { to: string; dueAt: string; overdue: boolean } | null;
    /** 023: each secret scope: stored, matching its fingerprint, and when it is revealed (never the rules). */
    secretBonuses?: { scope: string; stored: boolean; matches: boolean; revealsAt: string }[];
  }[];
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
  /** 027: photos waiting for an organiser's approval. */
  avatarsWaiting: number;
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
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

interface ContestRow {
  id: string;
  title: string;
  status: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export async function statusReport(db: D1Database, now: number, backups: readonly BackupSeen[], environment: string): Promise<StatusReport> {
  const [contests, requests, jobs, usage, country, staging, lastRun, held, aliases, codes, unseeded, heartbeat, jobRows, backupAudit, secretRows] =
    await db.batch<Record<string, unknown>>([
      db.prepare('SELECT id, title, status, starts_at, ends_at, uploads_close_at FROM contests ORDER BY starts_at, id'),
      db.prepare('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL'),
      db.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE status IN ('pending', 'running')"),
      db.prepare('SELECT rows_written FROM usage_daily WHERE day = ?1').bind(dayOf(now)),
      db.prepare('SELECT id, retrieved_at FROM country_file_versions ORDER BY id DESC LIMIT 1'),
      db.prepare("SELECT marker, retrieved_at, stage FROM country_file_staging WHERE stage <> 'applied'"),
      db.prepare('SELECT list, status, finished_at FROM sync_runs ORDER BY started_at DESC, id DESC LIMIT 1'),
      db.prepare("SELECT COUNT(*) AS n FROM sync_runs WHERE status = 'held'"),
      // 027: photos waiting for approval ride along (the report stays within its statement budget).
      db
        .prepare(
          `SELECT (SELECT COUNT(*) FROM alias_requests WHERE status = 'requested') AS n, (SELECT COUNT(*) FROM avatars WHERE state = 'waiting') AS avatars,
          (SELECT week FROM newsletter_issues WHERE week = (SELECT MAX(week) FROM newsletter_issues) AND state = 'failed') AS newsletter_failed,
          (SELECT COUNT(*) FROM qrz_links WHERE storage = 'site' AND paused IS NULL AND next_due_at < ?1 - 10800) AS qrz_overdue,
          (SELECT COUNT(*) FROM qrz_links WHERE storage = 'site' AND paused = 'refused' AND paused_at < ?1 - 604800) AS qrz_refused`,
        )
        .bind(now),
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
      // 023 (ADR-0024): contests with secret bonuses, and their stored scopes (checked here, never shown).
      db.prepare(
        `SELECT c.id, c.rules_json, s.scope, s.salt, s.rules_json AS secret_rules, s.fingerprint FROM contests c
         LEFT JOIN contest_secrets s ON s.contest_id = c.id
        WHERE json_extract(c.rules_json, '$.secretBonuses') IS NOT NULL ORDER BY c.id, s.scope`,
      ),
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

  // 023 (ADR-0024): each secret scope must be stored, and its stored rules must still match the committed
  // fingerprint (recomputed: a direct database edit that kept the fingerprint shows here). Rules are never shown.
  const secretState = new Map<string, { scope: string; stored: boolean; matches: boolean; revealsAt: string }[]>();
  const bySecretContest = new Map<string, { rules: string; rows: { scope: string; salt: string; secret_rules: string; fingerprint: string }[] }>();
  for (const r of secretRows!.results as { id: string; rules_json: string; scope: string | null; salt: string; secret_rules: string; fingerprint: string }[]) {
    const e = bySecretContest.get(r.id) ?? { rules: r.rules_json, rows: [] };
    if (r.scope !== null) e.rows.push({ scope: r.scope, salt: r.salt, secret_rules: r.secret_rules, fingerprint: r.fingerprint });
    bySecretContest.set(r.id, e);
  }
  for (const [id, { rules, rows }] of bySecretContest) {
    const contest = JSON.parse(rules) as Contest;
    const commitments = contest.secretBonuses?.commitments ?? [];
    if (!commitments.length)
      act(
        `secrets-not-drawn:${id}`,
        `${id}'s secret bonuses haven't been drawn yet (SECRETS_NOT_DRAWN); it can't be published until they are`,
        `npm run admin -- contest bonuses draw <file>${env}`,
      );
    const states = [];
    for (const c of commitments) {
      const row = rows.find((x) => x.scope === c.scope);
      const matches =
        !!row &&
        row.fingerprint === c.fingerprint &&
        (await secretFingerprint(id, { scope: c.scope, salt: row.salt, rules: JSON.parse(row.secret_rules) as SecretRule[] })) === c.fingerprint;
      if (!row)
        act(
          `secrets-missing:${id}:${c.scope}`,
          `${id} commits to secret bonuses for ${c.scope}, but none are stored (SECRETS_MISSING)`,
          `npm run refdata -- contest register <file> --secrets <file>${env}`,
        );
      else if (!matches)
        act(
          `secrets-mismatch:${id}:${c.scope}`,
          `${id}'s stored secret bonuses for ${c.scope} don't match their published fingerprint (SECRETS_MISMATCH)`,
          `npm run admin -- contest secrets ${id} --verify${env}`,
        );
      states.push({ scope: c.scope, stored: !!row, matches, revealsAt: revealAt(contest, c.scope) });
    }
    secretState.set(id, states);
  }

  const contestList = (contests!.results as unknown as ContestRow[]).map((row) => {
    const step = nextTransition(row);
    const next = step ? { to: step.to, dueAt: iso(step.dueAt), overdue: step.dueAt <= now } : null;
    if (next?.overdue)
      act(
        `contest-overdue:${row.id}:${step!.to}`,
        `${row.id} should have become ${step!.to} on ${utcText(step!.dueAt)} (results advance ${row.id})`,
        `npm run admin -- results advance ${row.id}${env}`,
      );
    const secrets = secretState.get(row.id);
    return { id: row.id, title: row.title, status: row.status, next, ...(secrets ? { secretBonuses: secrets } : {}) };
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

  const avatarsWaiting = Number(aliases!.results[0]?.avatars ?? 0);
  if (avatarsWaiting)
    act('avatars-waiting', `${plural(avatarsWaiting, 'photo')} waiting for approval (avatars pending)`, `npm run admin -- avatars pending${env}`);

  // 031 (FR-011): the newest newsletter issue couldn't be sent, after its retry.
  const newsletterFailed = aliases!.results[0]?.newsletter_failed;
  if (typeof newsletterFailed === 'string')
    act(
      `newsletter-failed:${newsletterFailed}`,
      `The newsletter for ${newsletterFailed} couldn't be sent (newsletter show)`,
      `npm run admin -- newsletter show${env}`,
    );

  // 032: kept QRZ keys more than 3 hours overdue (FR-012d), and keys refused for over a week (FR-018);
  // counts only, never whose.
  const qrzOverdue = Number(aliases!.results[0]?.qrz_overdue ?? 0);
  if (qrzOverdue)
    act(
      `qrz-overdue:${qrzOverdue}`,
      `${plural(qrzOverdue, 'QRZ logbook')} kept on the site more than 3 hours overdue (qrz status)`,
      `npm run admin -- qrz status${env}`,
    );
  const qrzRefused = Number(aliases!.results[0]?.qrz_refused ?? 0);
  if (qrzRefused)
    act(`qrz-refused:${qrzRefused}`, `${plural(qrzRefused, 'QRZ key')} refused by QRZ for more than a week (qrz status)`, `npm run admin -- qrz status${env}`);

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
    avatarsWaiting,
    recoveryCodesOutstanding: n(codes),
    lastBackup,
    scheduler: { lastRunAt: beatAt === null ? null : iso(beatAt), stopped },
    jobs: jobList,
    actions,
    needsAction: actions.map((a) => a.text),
  };
}

/** 024: a status action as the organiser page shows it, with where in the site it's dealt with. */
export interface WaitingItem extends StatusAction {
  /** An in-site address when organisers can deal with it in the site; otherwise the command is shown. */
  site: string | null;
  count: number;
}

/** 024: the status report's actions for the organiser page and digests (FR-010). */
export function waitingItems(r: StatusReport): WaitingItem[] {
  return r.actions.map((a) => {
    const contest = /^contest-overdue:([^:]+):/.exec(a.code)?.[1];
    const site =
      a.code === 'aliases-waiting'
        ? '/organiser#aliases'
        : a.code === 'avatars-waiting'
          ? '/organiser#avatars'
          : a.code === 'members-held'
            ? '/organiser#members'
            : a.code.startsWith('newsletter-failed:')
              ? '/organiser/newsletter'
              : contest
                ? `/organiser/contests/${contest}`
                : null;
    const count =
      a.code === 'aliases-waiting'
        ? r.aliasRequests
        : a.code === 'avatars-waiting'
          ? r.avatarsWaiting
          : a.code === 'members-held'
            ? r.members.held
            : a.code.startsWith('qrz-')
              ? Number(a.code.split(':')[1] ?? 1)
              : 1;
    return { ...a, site, count };
  });
}

/** 024: the report as the site reads it (the live database; no backups folder, so backups come from the audit log). */
export async function siteAttention(db: D1Database, now: number): Promise<{ report: StatusReport; items: WaitingItem[] }> {
  const report = await statusReport(db, now, [], 'remote');
  return { report, items: waitingItems(report) };
}
