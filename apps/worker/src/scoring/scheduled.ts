/**
 * The scheduled `scoring` step (005 T034; contracts/scheduled-jobs.md). One per invocation, after
 * 003's due jobs: a re-score scan step if any request is unscanned, else one job step; then
 * requests whose jobs have all finished are completed. Pauses when the day's writes pass 90,000.
 */
import type { RefStore } from '../refdata/d1-store.js';
import type { JobResult } from '../refdata/jobs.js';
import { nextActiveJob, stepJob, type StepOptions } from './jobs.js';
import { completeRequests, nextScan, scanStep } from './rescore-scan.js';
import { recordWrites, scoringMayRun } from './usage.js';

/** Whether the scoring job has work: an unfinished request or an active job. */
export async function scoringDue(db: D1Database): Promise<boolean> {
  const r = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM rescore_requests WHERE done_at IS NULL) OR EXISTS (SELECT 1 FROM scoring_jobs WHERE status IN ('pending', 'running')) AS due`,
    )
    .first<{ due: number }>();
  return !!r?.due;
}

export async function scoringStep(db: D1Database, store: RefStore, now: number, opts: StepOptions = {}): Promise<JobResult> {
  if (!(await scoringMayRun(db, now))) return { outcome: 'paused', counts: {} };
  const counts: Record<string, number> = {};
  let outcome = 'idle';
  const scan = await nextScan(db);
  if (scan) {
    const r = await scanStep(db, scan, now);
    outcome = r.finished ? 'scanned' : 'scanning';
    counts.jobsCreated = r.jobsCreated;
    if (r.deleted !== undefined) counts.contactsDeleted = r.deleted;
  } else {
    const job = await nextActiveJob(db);
    if (job) {
      const r = await stepJob(db, store, job, now, opts);
      outcome = r.status === 'done' ? 'job-done' : r.status === 'failed' ? 'job-failed' : 'job-step';
      counts.contactsMapped = r.contactsMapped;
      counts.rowsWritten = r.rowsWritten;
      await recordWrites(db, [{ meta: { rows_written: r.rowsWritten } }], now);
    }
  }
  counts.requestsCompleted = await completeRequests(db, now, store);
  return { outcome, counts, again: await scoringDue(db) };
}
