/** 031: the weekly newsletter job (prepare Sunday 20:00 UTC; re-gather and send Monday 07:00 UTC). */
import type { JobContext, JobResult } from '../refdata/jobs.js';

export async function newsletterJob(_c: JobContext): Promise<JobResult> {
  return { outcome: 'off', counts: {} };
}
