/**
 * `GET /health` and `GET /version` (009 research R6): read by deploy's smoke checks and doctor.
 * Public, carry no data, never cached. Health costs one query; version none.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';

async function health(c: RequestContext<WorkerEnv>): Promise<Response> {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ ok: false }, { status: 503 });
  }
}

function version(c: RequestContext<WorkerEnv>): Response {
  return jsonResponse({ version: c.env.APP_VERSION || 'dev', build: c.env.BUILD_ID || null });
}

export function registerHealthRoutes(router: Router<WorkerEnv>): void {
  router.get('/health', health);
  router.get('/version', version);
}
