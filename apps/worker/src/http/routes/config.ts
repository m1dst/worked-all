/** `GET /config`: what the site needs before anyone signs in (004 contracts/http-api.md). */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { loadSettings } from '../../settings.js';

async function config(c: RequestContext<WorkerEnv>): Promise<Response> {
  const s = await loadSettings(c.env.DB);
  return jsonResponse({
    clubName: s.clubName,
    registrationMode: s.registrationMode,
    ...(c.env.TURNSTILE_SECRET_KEY && s.turnstileSiteKey ? { turnstileSiteKey: s.turnstileSiteKey } : {}),
  });
}

export function registerConfigRoutes(router: Router<WorkerEnv>): void {
  router.get('/config', config);
}
