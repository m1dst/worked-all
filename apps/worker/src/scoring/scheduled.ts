/**
 * The scheduled `scoring` step (005 T034; contracts/scheduled-jobs.md). One per invocation, after
 * 003's due jobs: a re-score scan step if any request is unscanned, else one job step; then
 * requests whose jobs have all finished are completed. Pauses when the day's writes pass 90,000.
 */
import { createD1RefStore } from '../refdata/d1-store.js';
import type { JobResult } from '../refdata/jobs.js';
import { nextActiveJob, stepJob, type StepOptions } from './jobs.js';
import { completeRequests, nextScan, scanStep } from './rescore-scan.js';
import { countingD1 } from './counting-d1.js';
import { RUNNER_SWITCH_KEY, recordWritesStmt, runnerSwitchOf, scoringMayRun, type RunnerSwitch } from './usage.js';

const DUE = `(EXISTS (SELECT 1 FROM rescore_requests WHERE done_at IS NULL) OR EXISTS (SELECT 1 FROM scoring_jobs WHERE status IN ('pending', 'running')))`;

/** Whether the scoring job has work: an unfinished request or an active job. */
export async function scoringDue(db: D1Database): Promise<boolean> {
  return !!(await db.prepare(`SELECT ${DUE} AS due`).first<{ due: number }>())?.due;
}

/** 039: the same, with the runner switch read in the same query, for the cron's job chooser (T030). */
export async function scoringDueAndSwitch(db: D1Database): Promise<{ due: boolean; runner: RunnerSwitch }> {
  const r = await db
    .prepare(`SELECT ${DUE} AS due, (SELECT value_json FROM settings WHERE key = ?1) AS runner`)
    .bind(RUNNER_SWITCH_KEY)
    .first<{ due: number; runner: string | null }>();
  return { due: !!r?.due, runner: runnerSwitchOf(r?.runner) };
}

/** 039: who steps (the job lease), and whether this step carries the runner's round for the ledger mirror. */
export interface ScoringStepOptions extends StepOptions {
  round?: boolean;
}

export interface ScoringStepResult extends JobResult {
  /** Rows the step read (D1 `meta.rows_read`), recorded in today's ledger (039 FR-006). */
  rowsRead: number;
  /** When paused: the guard that holds, and when it lifts. */
  reason?: 'writes' | 'reads';
  resumesAt?: number;
  /** True: this step wrote the round's mirror (`round` was asked for and the step was not paused). */
  mirrored?: boolean;
}

/**
 * One scoring step, through a counting D1 so its rows read go into the ledger it already writes
 * (039 T018). The ref store is built on the same counted D1.
 */
export async function scoringStep(db: D1Database, now: number, opts: ScoringStepOptions = {}): Promise<ScoringStepResult> {
  const counted = countingD1(db);
  const cdb = counted.db;
  const guard = await scoringMayRun(cdb, now);
  if (!guard.ok) return { outcome: 'paused', counts: {}, reason: guard.reason, resumesAt: guard.resumesAt, rowsRead: counted.rowsRead() };
  const store = createD1RefStore(cdb);
  const counts: Record<string, number> = {};
  let outcome = 'idle';
  let rowsWritten = 0;
  const scan = await nextScan(cdb);
  if (scan) {
    const r = await scanStep(cdb, scan, now);
    outcome = r.finished ? 'scanned' : 'scanning';
    counts.jobsCreated = r.jobsCreated;
    if (r.deleted !== undefined) counts.contactsDeleted = r.deleted;
  } else {
    const job = await nextActiveJob(cdb, now);
    if (job) {
      const r = await stepJob(cdb, store, job, now, opts);
      outcome = r.skipped ? 'held' : r.status === 'done' ? 'job-done' : r.status === 'failed' ? 'job-failed' : 'job-step';
      counts.contactsMapped = r.contactsMapped;
      counts.rowsWritten = r.rowsWritten;
      rowsWritten = r.rowsWritten;
    }
  }
  counts.requestsCompleted = await completeRequests(cdb, now, store);
  const again = await scoringDue(cdb);
  const rowsRead = counted.rowsRead();
  await recordWritesStmt(db, rowsWritten, now, 0, { rowsRead, round: !!opts.round }).run();
  return { outcome, counts, again, rowsRead, ...(opts.round ? { mirrored: true } : {}) };
}
