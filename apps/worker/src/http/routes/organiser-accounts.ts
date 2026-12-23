/**
 * `/organiser/accounts/*` (038 contracts/http.md): every registered account, one account's page,
 * and suspending, restoring or deleting an account. Organisers only (404 for anyone else, 024's
 * guard); writes pass `organiserWrite`, a reason and, for delete, the typed callsign. The work is
 * in entrants/accounts.ts (reads) and entrants/moderation.ts (writes, shared with the command line).
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { accountDetail, listAccounts, Q_MAX, STATUSES } from '../../entrants/accounts.js';
import { deleteAccountAsOrganiser, restoreAccount, suspendAccount, type PlayerStatus } from '../../entrants/moderation.js';
import type { WorkerEnv } from '../../env.js';
import { notifyOrganisers } from '../../organisers/email.js';
import { confirmOf, organiserWrite, reasonOf, requireOrganiser } from '../../organisers/guard.js';
import { codes } from '../errors.js';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

const Q_CHARS = /^[A-Z0-9/]*$/;

async function list(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const params = c.url.searchParams;
  const q = (params.get('q') ?? '').trim().toUpperCase();
  if (q.length > Q_MAX || !Q_CHARS.test(q)) throw codes.fail('VALIDATION_FAILED', `Search with up to ${Q_MAX} letters, digits or "/".`, { field: 'q' });
  const s = params.get('status');
  if (s !== null && s !== '' && !STATUSES.includes(s as PlayerStatus))
    throw codes.fail('VALIDATION_FAILED', `Status must be one of ${STATUSES.join(', ')}.`, { field: 'status' });
  const p = params.get('page');
  const page = p === null || p === '' ? 1 : Number(p);
  if (!Number.isInteger(page) || page < 1) throw codes.fail('VALIDATION_FAILED', 'Page must be a whole number from 1.', { field: 'page' });
  return jsonResponse(await listAccounts(c.env.DB, { q, status: (s || null) as PlayerStatus | null, page }), noStore);
}

/** The callsign in the path (the router has decoded it), upper-cased. */
const callsignParam = (c: RequestContext<WorkerEnv>) => (c.params.callsign ?? '').trim().toUpperCase();

async function one(c: RequestContext<WorkerEnv>): Promise<Response> {
  const o = await requireOrganiser(c);
  const view = await accountDetail(c.env.DB, callsignParam(c), { playerId: o.playerId }, c.now);
  if (!view) throw codes.fail('NOT_FOUND', `No account has the callsign ${callsignParam(c)}.`);
  return jsonResponse(view, noStore);
}

const SUBJECT = 'Worked All: an account changed';

async function del(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const callsign = callsignParam(c);
  confirmOf(body, callsign);
  const reason = reasonOf(body);
  const r = await deleteAccountAsOrganiser(c.env.DB, { callsign, actor: o.actor.prefixed, reason, now: c.now, guard: { on: true, viewerId: o.playerId } });
  await notifyOrganisers(c.env, c.env.DB, c.now, SUBJECT, r.text);
  return jsonResponse({ callsign: r.callsign, status: 'deleted', rescored: r.rescored });
}

/** Suspend or restore: a reason, no typed confirmation (each can be undone). */
const change = (action: typeof suspendAccount, status: PlayerStatus) => async (c: RequestContext<WorkerEnv>) => {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  const r = await action(c.env.DB, { callsign: callsignParam(c), actor: o.actor.prefixed, reason, now: c.now, guard: { on: true, viewerId: o.playerId } });
  await notifyOrganisers(c.env, c.env.DB, c.now, SUBJECT, r.text);
  return jsonResponse({ callsign: r.callsign, status });
};

export function registerOrganiserAccountRoutes(router: Router<WorkerEnv>): void {
  router.get('/organiser/accounts', list);
  router.get('/organiser/accounts/:callsign', one);
  router.post('/organiser/accounts/:callsign/suspend', change(suspendAccount, 'suspended'));
  router.post('/organiser/accounts/:callsign/restore', change(restoreAccount, 'active'));
  router.post('/organiser/accounts/:callsign/delete', del);
}
