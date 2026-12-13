/**
 * 030 `/organiser/activity*` (contracts/http.md): the organiser activity dashboard. Every endpoint
 * needs a signed-in organiser (404 for anyone else, signed out included) and is `no-store`.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { activityOverview } from '../../activity/overview.js';
import type { WorkerEnv } from '../../env.js';
import { requireOrganiser } from '../../organisers/guard.js';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

async function overview(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  return jsonResponse(await activityOverview(c.env.DB, c.now), noStore);
}

export function registerOrganiserActivityRoutes(router: Router<WorkerEnv>): void {
  router.get('/organiser/activity', overview);
}
