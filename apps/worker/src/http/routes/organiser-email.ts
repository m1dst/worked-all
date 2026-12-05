/**
 * An organiser's own email address (024 US3; FR-018; research R7, R8): set, remove, send a test.
 * Only the organiser sees it in full; the audit records that it was set or removed, never the
 * address. Setting it sends a test when email is set up, so the page can say whether Cloudflare
 * will deliver to it (on the free plan, only to addresses verified in the account).
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { emailAvailable, normaliseEmail, sendOrganiserEmail, setStatusStmt } from '../../organisers/email.js';
import { organiserWrite } from '../../organisers/guard.js';
import { codes } from '../errors.js';

const audit = (db: D1Database, at: number, actor: string, target: string, set: boolean) =>
  db
    .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'organiser.email', ?3, NULL, ?4)")
    .bind(at, actor, target, JSON.stringify({ set }));

async function test(c: RequestContext<WorkerEnv>, playerId: number, email: string): Promise<string | null> {
  if (!emailAvailable(c.env)) return null;
  const out = await sendOrganiserEmail(
    c.env,
    email,
    'Worked All: organiser email works',
    'This is a test from the organiser page. Emails about things waiting for organisers will come to this address, at most once a day.',
  );
  await setStatusStmt(c.env.DB, playerId, out.status).run();
  return out.status;
}

async function setEmail(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const email = normaliseEmail(typeof body.email === 'string' ? body.email : '');
  if (!email) throw codes.fail('VALIDATION_FAILED', "That doesn't look like an email address.", { field: 'email' });
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE organisers SET email = ?2, email_set_at = ?3, email_status = NULL, digest_keys = NULL WHERE player_id = ?1').bind(
      o.playerId,
      email,
      c.now,
    ),
    audit(c.env.DB, c.now, o.actor.prefixed, o.callsign, true),
  ]);
  return jsonResponse({ email, emailStatus: await test(c, o.playerId, email) });
}

async function removeEmail(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o } = await organiserWrite(c);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE organisers SET email = NULL, email_set_at = NULL, email_status = NULL, digest_keys = NULL WHERE player_id = ?1').bind(o.playerId),
    audit(c.env.DB, c.now, o.actor.prefixed, o.callsign, false),
  ]);
  return jsonResponse({ email: null });
}

async function sendTest(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o } = await organiserWrite(c);
  const row = await c.env.DB.prepare('SELECT email FROM organisers WHERE player_id = ?1').bind(o.playerId).first<{ email: string | null }>();
  if (!row?.email) throw codes.fail('VALIDATION_FAILED', 'Add an email address first.', { field: 'email' });
  if (!emailAvailable(c.env)) throw codes.fail('ORGANISER_REFUSED', "Email isn't set up for this site.", { reason: 'invalid' });
  return jsonResponse({ emailStatus: await test(c, o.playerId, row.email) });
}

export function registerOrganiserEmailRoutes(router: Router<WorkerEnv>): void {
  router.post('/organiser/me/email', setEmail);
  router.post('/organiser/me/email/remove', removeEmail);
  router.post('/organiser/me/email/test', sendTest);
}
