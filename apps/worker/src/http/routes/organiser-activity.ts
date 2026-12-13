/**
 * 030 `/organiser/activity*` (contracts/http.md): the organiser activity dashboard. Every endpoint
 * needs a signed-in organiser (404 for anyone else, signed out included) and is `no-store`.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { activityOverview } from '../../activity/overview.js';
import { activityMembers, filterMembers, membersCsv, STATUSES, type Status } from '../../activity/members.js';
import { activitySchemeView, nearlyThere } from '../../activity/scheme.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { parseQuietDays, QUIET_MAX, QUIET_MIN, setQuietDaysStmts } from '../../activity/settings.js';
import type { WorkerEnv } from '../../env.js';
import { organiserWrite, REASON_MAX, reasonOf, requireOrganiser } from '../../organisers/guard.js';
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

async function nearly(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const r = await nearlyThere(c.env.DB, createD1RefStore(c.env.DB), String(c.params.id ?? ''), c.now);
  if (!r) throw codes.fail('NOT_FOUND', 'Not found.');
  return jsonResponse(r, noStore);
}

async function members(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  return jsonResponse(await activityMembers(c.env.DB, c.now), noStore);
}

/** The filter on screen, as the download's body gives it. */
function filterOf(body: Record<string, unknown>): { status: Status[] | null; scheme: string | null } {
  const s = body.status;
  if (s !== undefined && (!Array.isArray(s) || !s.every((x) => STATUSES.includes(x as Status))))
    throw codes.fail('VALIDATION_FAILED', `Status must be a list of ${STATUSES.join(', ')}.`, { field: 'status' });
  if (body.scheme !== undefined && (typeof body.scheme !== 'string' || body.scheme.length > 64))
    throw codes.fail('VALIDATION_FAILED', 'Which scheme?', { field: 'scheme' });
  return { status: (s as Status[] | undefined) ?? null, scheme: (body.scheme as string | undefined) || null };
}

/** POST, so the guard's same-origin check and rate limit apply; the download is audited (FR-003). */
async function download(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const filter = filterOf(body);
  const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, REASON_MAX) : null;
  const rows = filterMembers((await activityMembers(c.env.DB, c.now)).members, filter);
  await c.env.DB.prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(c.now, o.actor.prefixed, 'organiser.activity_download', `${rows.length} rows`, reason, JSON.stringify({ ...filter, rows: rows.length }))
    .run();
  const day = new Date(c.now * 1000).toISOString().slice(0, 10);
  return new Response(membersCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="members-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

async function settings(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const days = parseQuietDays(body.quietDays);
  if (days === null)
    throw codes.fail('VALIDATION_FAILED', `Gone quiet after must be a whole number of days from ${QUIET_MIN} to ${QUIET_MAX}.`, { field: 'quietDays' });
  const reason = reasonOf(body);
  await c.env.DB.batch(setQuietDaysStmts(c.env.DB, days, { actor: o.actor.prefixed, reason, now: c.now }));
  return jsonResponse({ quietDays: days }, noStore);
}

export function registerOrganiserActivityRoutes(router: Router<WorkerEnv>): void {
  router.get('/organiser/activity', overview);
  router.get('/organiser/activity/schemes/:id', scheme);
  router.get('/organiser/activity/schemes/:id/nearly', nearly);
  router.get('/organiser/activity/members', members);
  router.post('/organiser/activity/members.csv', download);
  router.post('/organiser/activity/settings', settings);
}
