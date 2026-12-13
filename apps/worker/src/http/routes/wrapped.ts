/** 029 Year on the Air: the public story endpoints and the member's choice (contracts/http.md). */
import { assertSameOrigin, jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';
import { parseChoice, previewPicture, setChoice } from '../../wrapped/choice.js';
import { readMusic } from '../../wrapped/music.js';
import { clubView, memberView, ownView, parsePath } from '../../wrapped/view.js';
import { codes } from '../errors.js';
import { MAX_BODY_BYTES } from '../limits.js';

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

async function picture(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { year } = parsePath(c.params.year!);
  const p = await previewPicture(c.env.DB, year);
  if (!p) throw codes.fail('NOT_FOUND', 'No preview picture.');
  const current = new URL(c.request.url).searchParams.get('v') === String(p.version);
  return new Response(p.png, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': current ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** 033: the stories' soundtrack (HEAD is answered by this GET route too). */
function music(c: RequestContext<WorkerEnv>): Promise<Response> {
  return readMusic(c.env.DB, new URL(c.request.url).searchParams.get('v'), c.request.headers.get('Range'), c.request.method);
}

async function choose(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const choice = parseChoice(requireObject(await readJson(c.request, MAX_BODY_BYTES)));
  await setChoice(c.env.DB, p.playerId, choice, c.now);
  return jsonResponse({ choice });
}

/** The member's own story, even when private (the public link says "private" to everyone). */
async function own(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const { year } = parsePath(c.params.year!);
  const res = jsonResponse(await ownView(c.env.DB, year, p.playerId));
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export function registerWrappedRoutes(router: Router<WorkerEnv>): void {
  // 033: before the year route, so "music" isn't taken for a year.
  router.get('/wrapped/music', music);
  router.get('/wrapped/:year', club);
  // Before the member route: "preview.png" isn't a callsign.
  router.get('/wrapped/:year/preview.png', picture);
  router.get('/wrapped/:year/:callsign', member);
  router.post('/me/wrapped', choose);
  router.get('/me/wrapped/:year', own);
}
