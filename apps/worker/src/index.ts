/**
 * The Worked All Worker: `/api/v1/*` (004) and the scheduled reference-data jobs (003). Static assets
 * (the SPA) are served by Workers Static Assets; `/api/*` runs this code first.
 */
import type { WorkerEnv } from './env.js';
import { API_PREFIX, handleApi } from './http/app.js';
import { runRefdataJobs } from './refdata/jobs.js';

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === API_PREFIX || url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
  async scheduled(event, env, ctx): Promise<void> {
    ctx.waitUntil(runRefdataJobs(env, Math.floor(event.scheduledTime / 1000)).then(() => undefined));
  },
} satisfies ExportedHandler<WorkerEnv>;
