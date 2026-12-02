/**
 * `/me*`: the signed-in entrant's own data (004 US5, US7; FR-012, FR-029, FR-030;
 * contracts/http-api.md). Nothing here returns verifiers, tokens or other entrants' data.
 */
import { assertSameOrigin, jsonResponse, readJson, requireObject, requireString, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { requestAlias, withdrawAliasRequest } from '../../entrants/aliases.js';
import { deleteAccount } from '../../entrants/deletion.js';
import { exportFor } from '../../entrants/export.js';
import { accountView } from '../../entrants/account.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS, publicPrincipal } from '../../identity.js';
import { codes } from '../errors.js';
import { MAX_BODY_BYTES } from '../limits.js';

async function me(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  const { sessionId, ...principal } = p;
  return jsonResponse({ principal: publicPrincipal(principal), ...(await accountView(c.env.DB, p.playerId, sessionId, c.now)) });
}

async function exportData(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  const body = await exportFor(c.env.DB, p.playerId, c.now);
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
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
  await deleteAccount(c.env.DB, { playerId: p.playerId, callsign: p.callsign, actor: `entrant:${p.playerId}`, reason: 'Deleted by the entrant', now: c.now });
  c.responseHeaders.append('Set-Cookie', `${auth.identity.sessionCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`);
  return jsonResponse({ deleted: true });
}

export function registerMeRoutes(router: Router<WorkerEnv>): void {
  router.get('/me', me);
  router.get('/me/export', exportData);
  router.post('/me/aliases', postAlias);
  router.post('/me/aliases/:id/withdraw', withdrawAlias);
  router.post('/me/delete', del);
}
