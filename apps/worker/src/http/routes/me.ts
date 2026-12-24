/**
 * `/me*`: the signed-in entrant's own data (004 US5, US7; FR-012, FR-029, FR-030;
 * contracts/http-api.md). Nothing here returns verifiers, tokens or other entrants' data.
 */
import {
  API_SECURITY_HEADERS,
  assertSameOrigin,
  jsonResponse,
  readJson,
  requireObject,
  requireString,
  type RequestContext,
  type Router,
} from '@sdarc/radio-kit/http';
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { requestAlias, withdrawAliasRequest } from '../../entrants/aliases.js';
import { accountCallsigns } from '../../entrants/callsigns.js';
import { deleteOwnAccount } from '../../entrants/deletion.js';
import { switchPrimary } from '../../entrants/primary.js';
import { contactDownloadsState } from '../../downloads/contacts.js';
import { exportFor } from '../../entrants/export.js';
import { accountView } from '../../entrants/account.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS, publicPrincipal } from '../../identity.js';
import { codes } from '../errors.js';
import { cardView } from '../../public/bingo.js';
import { contestRow } from '../../public/contest.js';
import { MAX_BODY_BYTES } from '../limits.js';

async function me(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  const { sessionId, ...principal } = p;
  const [view, downloads] = await Promise.all([accountView(c.env.DB, p.playerId, sessionId, c.now), contactDownloadsState(c.env.DB)]);
  // 035: whether the account page offers the ADIF download.
  return jsonResponse({ principal: publicPrincipal(principal), ...view, contactDownloads: downloads.on ? 'on' : 'off' });
}

async function exportData(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  const body = await exportFor(c.env.DB, p.playerId, c.now);
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      ...API_SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="worked-all-${p.callsign}-data.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

async function postAlias(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.entrantWrite, String(p.playerId), c.now);
  const request = await requestAlias(c.env.DB, { playerId: p.playerId, callsign: requireString(body, 'callsign', 20), now: c.now });
  return jsonResponse({ request }, { status: 201 });
}

/** 040: make one of my approved aliases my primary callsign (contracts/api.md). */
async function postPrimary(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  const callsign = requireString(body, 'callsign', 20);
  await consumeLimit(c.env.DB, LIMITS.entrantWrite, String(p.playerId), c.now);
  await switchPrimary(c.env.DB, { playerId: p.playerId, to: callsign, actor: `entrant:${p.playerId}`, reason: null, now: c.now, by: 'entrant' });
  const now = await accountCallsigns(c.env.DB, p.playerId);
  return jsonResponse({ callsign: now!.primary, aliases: now!.approved });
}

/** 040 (R8): dismiss the account notice (an organiser's switch). Dismissing none is harmless. */
async function dismissNotice(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c, { allowSuspended: true });
  await c.env.DB.prepare('DELETE FROM account_notices WHERE player_id = ?1').bind(p.playerId).run();
  return jsonResponse({ ok: true });
}

async function withdrawAlias(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = Number(c.params.id);
  if (!Number.isInteger(id) || id <= 0) throw codes.fail('NOT_FOUND', 'No such alias request.');
  await withdrawAliasRequest(c.env.DB, { playerId: p.playerId, id, now: c.now });
  return jsonResponse({ ok: true });
}

async function del(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c, { allowSuspended: true });
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  const typed = requireString(body, 'confirmCallsign', 20).trim().toUpperCase();
  if (typed !== p.callsign) throw codes.fail('VALIDATION_FAILED', `Type ${p.callsign} to confirm.`, { field: 'confirmCallsign' });
  await deleteOwnAccount(c.env.DB, {
    playerId: p.playerId,
    callsign: p.callsign,
    actor: `entrant:${p.playerId}`,
    reason: 'Deleted by the entrant',
    now: c.now,
  });
  c.responseHeaders.append('Set-Cookie', `${auth.identity.sessionCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`);
  return jsonResponse({ deleted: true });
}

/** 011: the signed-in entrant's own Bingo card, with each square's marking contact (private, never cached). */
async function ownCard(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const id = c.params.id ?? '';
  const r = /^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ? await contestRow(c.env.DB, id) : null;
  const entered = r?.contest.bingo
    ? await c.env.DB.prepare("SELECT 1 AS x FROM entries WHERE contest_id = ?1 AND player_id = ?2 AND status <> 'withdrawn'").bind(id, p.playerId).first()
    : null;
  const card = r && entered ? await cardView(c.env.DB, r.contest, { playerId: p.playerId, callsign: p.callsign }, true) : null;
  if (!card) throw codes.fail('NOT_FOUND', "You don't have a Bingo card in this contest.");
  return jsonResponse({ card }, { headers: { 'Cache-Control': 'no-store' } });
}

export function registerMeRoutes(router: Router<WorkerEnv>): void {
  router.get('/me/contests/:id/card', ownCard);
  router.get('/me', me);
  router.get('/me/export', exportData);
  router.post('/me/aliases', postAlias);
  router.post('/me/aliases/:id/withdraw', withdrawAlias);
  router.post('/me/primary', postPrimary);
  router.post('/me/notices/dismiss', dismissNotice);
  router.post('/me/delete', del);
}
