/**
 * 030 `/organiser/activity*` (contracts/http.md): the organiser activity dashboard. Every endpoint
 * needs a signed-in organiser (404 for anyone else, signed out included) and is `no-store`.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { activityOverview } from '../../activity/overview.js';
import { activitySchemeView } from '../../activity/scheme.js';
import type { WorkerEnv } from '../../env.js';
import { requireOrganiser } from '../../organisers/guard.js';
import { codes } from '../errors.js';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

async function overview(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  return jsonResponse(await activityOverview(c.env.DB, c.now), noStore);
}

async function scheme(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const view = await activitySchemeView(c.env.DB, String(c.params.id ?? ''), c.now);
  if (!view) throw codes.fail('NOT_FOUND', 'Not found.');
  return jsonResponse(view, noStore);
}

export function registerOrganiserActivityRoutes(router: Router<WorkerEnv>): void {
  router.get('/organiser/activity', overview);
  router.get('/organiser/activity/schemes/:id', scheme);
}
