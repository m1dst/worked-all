/** The Worked All Worker. 003: scheduled reference-data jobs only (HTTP arrives with 004–006). */
import type { WorkerEnv } from './env.js';
import { runRefdataJobs } from './refdata/jobs.js';

export default {
  async scheduled(event, env, ctx): Promise<void> {
    ctx.waitUntil(runRefdataJobs(env, Math.floor(event.scheduledTime / 1000)).then(() => undefined));
  },
} satisfies ExportedHandler<WorkerEnv>;
