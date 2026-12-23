/**
 * The Worked All Worker: `/api/v1/*` (004) and the scheduled reference-data jobs (003). Static assets
 * (the SPA) are served by Workers Static Assets; `/api/*` and `/wrapped/*` (029) run this code first.
 */
import type { WorkerEnv } from './env.js';
import { API_PREFIX, handleApi } from './http/app.js';
import { runRefdataJobs } from './refdata/jobs.js';
import { wrappedPage } from './wrapped/og.js';

export { ScoringRunner } from './scoring/runner.js';

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === API_PREFIX || url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    // 029: a Year on the Air link gets its link-preview tags (run_worker_first includes /wrapped/*).
    if (env.ASSETS && url.pathname.startsWith('/wrapped/') && request.method === 'GET') return wrappedPage(request, env);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
  async scheduled(event, env, ctx): Promise<void> {
    ctx.waitUntil(runRefdataJobs(env, Math.floor(event.scheduledTime / 1000)).then(() => undefined));
  },
} satisfies ExportedHandler<WorkerEnv>;
