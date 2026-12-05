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

/** When the build was made, from a build id of the form `<sha>-<YYYYMMDDHHmm>` (021 research R10), or null. */
export function builtAtOf(build: string | null): string | null {
  const m = build ? /^[0-9a-f]{7,40}-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(build) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const t = new Date(`${y}-${mo}-${d}T${h}:${mi}:00Z`);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().replace('.000Z', 'Z');
}

function version(c: RequestContext<WorkerEnv>): Response {
  const build = c.env.BUILD_ID || null;
  return jsonResponse({ version: c.env.APP_VERSION || 'dev', build, builtAt: builtAtOf(build) });
}

export function registerHealthRoutes(router: Router<WorkerEnv>): void {
  router.get('/health', health);
  router.get('/version', version);
}
