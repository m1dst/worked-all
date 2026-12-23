/**
 * `/organiser/*` and `/me/roles` (024 contracts/http.md): what organisers do in the site, through the
 * same services the command line runs (constitution VI). Every endpoint needs a signed-in
 * organiser (404 for anyone else); writes pass `organiserWrite` (origin, rate limit, allowance), a
 * reason and, where weighty, a typed confirmation. Heavy work never runs here (constitution I):
 * finalising and corrections stay on the command line.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { RefdataError } from '@worked-all/refdata';
import { approveAliasRequest, rejectAliasRequest } from '../../entrants/aliases.js';
import { issueRecovery } from '../../entrants/recovery.js';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';
import { siteAttention } from '../../organisers/attention.js';
import { emailAvailable, notifyOrganisers } from '../../organisers/email.js';
import { confirmOf, organiserWrite, reasonOf, requireOrganiser } from '../../organisers/guard.js';
import { addOrganiser, isOrganiser, listOrganisers, maskEmail, notices, refuse, removeOrganiser } from '../../organisers/role.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { confirmSync, heldSyncs, rejectSync } from '../../refdata/sync-job.js';
import { codes } from '../errors.js';
import { registerOrganiserAccountRoutes } from './organiser-accounts.js';
import { registerOrganiserActivityRoutes } from './organiser-activity.js';
import { contactDownloadsState, downloadsToday, isoOrNull } from '../../downloads/contacts.js';
import { registerOrganiserContestRoutes } from './organiser-contests.js';
import { registerOrganiserEmailRoutes } from './organiser-email.js';
import { registerOrganiserNewsletterRoutes } from './organiser-newsletter.js';

const noStore = { headers: { 'Cache-Control': 'no-store' } };

/** A refdata refusal (held run not found or not held) in the organiser API's shape. */
export async function refdata<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof RefdataError) throw e.code === 'REFDATA_NOT_FOUND' ? codes.fail('NOT_FOUND', e.message) : refuse('invalid', e.message);
    throw e;
  }
}

const idParam = (c: RequestContext<WorkerEnv>, name = 'id'): number => {
  const n = Number(c.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw codes.fail('NOT_FOUND', 'Not found.');
  return n;
};

/** `{organiser:false}` for entrants; organisers also get the number waiting (the header badge). */
async function roles(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  // 027: the entrant's approved photo version, for the header's avatar.
  const avatar =
    (await c.env.DB.prepare("SELECT id FROM avatars WHERE player_id = ?1 AND state = 'approved'").bind(p.playerId).first<{ id: number }>())?.id ?? null;
  if (p.status !== 'active' || !(await isOrganiser(c.env.DB, p.playerId))) return jsonResponse({ organiser: false, avatar }, noStore);
  const { items } = await siteAttention(c.env.DB, c.now);
  return jsonResponse({ organiser: true, waiting: items.length, avatar }, noStore);
}

async function overview(c: RequestContext<WorkerEnv>): Promise<Response> {
  const o = await requireOrganiser(c);
  const db = c.env.DB;
  const [{ report, items }, list, ns, downloads, today] = await Promise.all([
    siteAttention(db, c.now),
    listOrganisers(db),
    notices(db, c.now),
    contactDownloadsState(db),
    downloadsToday(db, c.now),
  ]);
  const me = list.find((r) => r.playerId === o.playerId);
  return jsonResponse(
    {
      waiting: items,
      notices: ns,
      organisers: list.map((r) => ({
        callsign: r.callsign,
        grantedAt: r.grantedAt,
        grantedBy: r.grantedBy,
        email: r.email === null ? null : r.playerId === o.playerId ? r.email : maskEmail(r.email),
        you: r.playerId === o.playerId,
      })),
      you: { callsign: o.callsign, email: me?.email ?? null, emailStatus: me?.emailStatus ?? null },
      email: { available: emailAvailable(c.env) },
      contests: report.contests,
      // 035: the contact-download switch and today's use of it.
      contactDownloads: { state: downloads.on ? 'on' : 'off', changedAt: isoOrNull(downloads.changedAt), today },
    },
    noStore,
  );
}

// ── approvals ──────────────────────────────────────────────────────────────────────────────

async function aliases(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const r = await c.env.DB.prepare(
    `SELECT r.id, p.callsign AS holder, r.callsign AS alias, r.requested_at FROM alias_requests r JOIN players p ON p.id = r.player_id
      WHERE r.status = 'requested' ORDER BY r.requested_at, r.id`,
  ).all<{ id: number; holder: string; alias: string; requested_at: number }>();
  return jsonResponse({ requests: r.results.map((x) => ({ id: x.id, callsign: x.holder, alias: x.alias, requestedAt: x.requested_at })) }, noStore);
}

async function decideAlias(c: RequestContext<WorkerEnv>, approve: boolean): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const input = { id: idParam(c), organiser: o.actor.name, reason: reasonOf(body), now: c.now };
  if (approve) {
    const r = await approveAliasRequest(c.env.DB, input);
    return jsonResponse({ alias: r.callsign });
  }
  return jsonResponse({ alias: await rejectAliasRequest(c.env.DB, input) });
}

async function recovery(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const callsign = typeof body.callsign === 'string' ? body.callsign : '';
  if (!callsign.trim()) throw codes.fail('VALIDATION_FAILED', 'Which callsign?', { field: 'callsign' });
  const r = await issueRecovery(c.env.DB, { callsign, actor: o.actor.name, reason: reasonOf(body), now: c.now });
  return jsonResponse(r, noStore);
}

async function held(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  return jsonResponse({ runs: await heldSyncs(c.env.DB) }, noStore);
}

async function decideSync(c: RequestContext<WorkerEnv>, confirm: boolean): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const input = { runId: idParam(c, 'runId'), actor: o.actor.prefixed, reason: reasonOf(body), now: c.now };
  const store = createD1RefStore(c.env.DB);
  if (confirm) return jsonResponse({ runId: input.runId, revision: await refdata(() => confirmSync(store, input)) });
  await refdata(() => rejectSync(store, input));
  return jsonResponse({ runId: input.runId });
}

// ── organisers ─────────────────────────────────────────────────────────────────────────────

async function grant(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const callsign = (typeof body.callsign === 'string' ? body.callsign : '').trim().toUpperCase();
  if (!callsign) throw codes.fail('VALIDATION_FAILED', 'Which callsign?', { field: 'callsign' });
  confirmOf(body, callsign);
  const r = await addOrganiser(c.env.DB, { callsign, actor: o.actor.prefixed, reason: reasonOf(body), now: c.now });
  await notifyOrganisers(c.env, c.env.DB, c.now, 'Worked All: organisers changed', r.text);
  return jsonResponse({ callsign: r.callsign });
}

async function remove(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const callsign = (c.params.callsign ?? '').trim().toUpperCase();
  confirmOf(body, callsign);
  const reason = reasonOf(body);
  // Tell everyone, the removed organiser included, before their address goes with the row.
  const before = await listOrganisers(c.env.DB);
  const r = await removeOrganiser(c.env.DB, { callsign, actor: o.actor.prefixed, reason, now: c.now });
  await notifyOrganisers(c.env, c.env.DB, c.now, 'Worked All: organisers changed', r.text, before);
  return jsonResponse({ callsign: r.callsign });
}

export function registerOrganiserRoutes(router: Router<WorkerEnv>): void {
  router.get('/me/roles', roles);
  router.get('/organiser', overview);
  router.get('/organiser/aliases', aliases);
  router.post('/organiser/aliases/:id/approve', (c) => decideAlias(c, true));
  router.post('/organiser/aliases/:id/reject', (c) => decideAlias(c, false));
  router.post('/organiser/recovery', recovery);
  router.get('/organiser/members/held', held);
  router.post('/organiser/members/:runId/confirm', (c) => decideSync(c, true));
  router.post('/organiser/members/:runId/reject', (c) => decideSync(c, false));
  router.post('/organiser/organisers', grant);
  router.post('/organiser/organisers/:callsign/remove', remove);
  registerOrganiserContestRoutes(router);
  registerOrganiserEmailRoutes(router);
  registerOrganiserNewsletterRoutes(router);
  registerOrganiserActivityRoutes(router);
  registerOrganiserAccountRoutes(router);
}
