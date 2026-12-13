/** 029 Year on the Air: the public story endpoints (contracts/http.md). */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { clubView, memberView, parsePath } from '../../wrapped/view.js';

async function member(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { year, callsign } = parsePath(c.params.year!, c.params.callsign!);
  const { view, etag } = await memberView(c.env.DB, year, callsign);
  const headers = { 'Cache-Control': 'no-cache', ETag: etag };
  if (c.request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  const res = jsonResponse(view);
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

async function club(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { year } = parsePath(c.params.year!);
  const res = jsonResponse(await clubView(c.env.DB, year));
  res.headers.set('Cache-Control', 'public, max-age=300');
  return res;
}

export function registerWrappedRoutes(router: Router<WorkerEnv>): void {
  router.get('/wrapped/:year', club);
  router.get('/wrapped/:year/:callsign', member);
}
