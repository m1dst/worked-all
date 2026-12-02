/**
 * Certificate and verification endpoints (007 US5; contracts/http-api.md; research R12). Not
 * cached publicly: a participation certificate depends on who asks, and both are small reads by
 * primary key.
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';
import { certificateView, myCertificates, verifyView } from '../../public/certificates.js';
import { codes } from '../errors.js';
import { ID } from './public.js';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

async function viewer(c: RequestContext<WorkerEnv>): Promise<number | null> {
  try {
    return (await auth.requireSession(c)).playerId;
  } catch {
    return null;
  }
}

async function certificate(c: RequestContext<WorkerEnv>): Promise<Response> {
  const v = await certificateView(c.env.DB, c.params.ref ?? '', await viewer(c));
  if (!v) throw codes.fail('NOT_FOUND', 'No certificate has this reference.');
  return jsonResponse(v, { headers: PRIVATE });
}

async function verify(c: RequestContext<WorkerEnv>): Promise<Response> {
  return jsonResponse(await verifyView(c.env.DB, c.params.ref ?? ''), { headers: PRIVATE });
}

async function mine(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const id = c.params.id!;
  if (!ID.test(id)) throw codes.fail('NOT_FOUND', 'No such contest.');
  return jsonResponse({ certificates: await myCertificates(c.env.DB, id, p.playerId) }, { headers: PRIVATE });
}

export function registerCertificateRoutes(router: Router<WorkerEnv>): void {
  router.get('/certificates/:ref', certificate);
  router.get('/verify/:ref', verify);
  router.get('/contests/:id/certificates/mine', mine);
}
