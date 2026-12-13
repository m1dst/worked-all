/**
 * 031 (contracts/http.md): the weekly newsletter's organiser routes. Organisers only (404 for anyone
 * else). The list address is shown masked and never written to the audit log.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { LIMITS } from '../../identity.js';
import { loadEmailClub } from '../../newsletter/club.js';
import { loadIssue, nextIssueWeek, nextSendAt, previousIssue, renderStored, sendIssue, type IssueRow } from '../../newsletter/issues.js';
import { renderTest } from '../../newsletter/render.js';
import {
  loadNewsletterSettings,
  newsletterAuditStmt,
  parseNote,
  parseOrigin,
  removeAddressStmts,
  setAddressStmts,
  setNoteStmts,
  setOriginStmt,
  setQuietStmts,
  setStatusStmt,
} from '../../newsletter/settings.js';
import { issueMonday, weekOf } from '../../newsletter/week.js';
import { emailAvailable, normaliseEmail, sendEmail } from '../../organisers/email.js';
import { organiserWrite, reasonOf, requireOrganiser } from '../../organisers/guard.js';
import { maskEmail } from '../../organisers/role.js';
import { codes } from '../errors.js';

const iso = (t: number | null) => (t === null ? null : new Date(t * 1000).toISOString().replace('.000Z', 'Z'));
const WEEK = /^\d{4}-W\d{2}$/;

function weekOfBody(body: Record<string, unknown>): string {
  const w = typeof body.week === 'string' ? body.week : '';
  if (!WEEK.test(w)) throw codes.fail('VALIDATION_FAILED', 'Which week? (like 2027-W09)', { field: 'week' });
  return w;
}

const unavailable = () => codes.fail('EMAIL_UNAVAILABLE', "Email isn't set up for this site.");

/** The site's address as the organiser's browser sees it (research R9). */
function originOf(c: RequestContext<WorkerEnv>): string {
  const o = parseOrigin(c.url.origin);
  if (!o) throw codes.fail('VALIDATION_FAILED', 'Open the organiser page from the site’s https address.');
  return o;
}

const issueView = (r: IssueRow | null) =>
  r && {
    week: r.week,
    state: r.state,
    gatheredAt: iso(r.gathered_at),
    subject: r.subject,
    sentAt: r.state === 'sent' ? iso(r.sent_at) : null,
    heldBy: r.state === 'held' ? r.acted_by : null,
    reason: r.reason,
    failure: r.state === 'failed' ? r.failure : null,
  };

async function overview(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const db = c.env.DB;
  const s = await loadNewsletterSettings(db);
  const week = weekOf(issueMonday(c.now));
  const [issue, last] = await Promise.all([loadIssue(db, week), previousIssue(db, week)]);
  return jsonResponse({
    email: { available: emailAvailable(c.env) },
    address: { set: !!s.to, masked: s.to ? maskEmail(s.to) : null, status: s.to ? s.status : null },
    quiet: s.quiet,
    note: s.note,
    noteWeek: await nextIssueWeek(db, c.now),
    issue: issueView(issue),
    last: last && { week: last.week, state: last.state, sentAt: last.state === 'sent' ? iso(last.sent_at) : null },
    nextSend: iso(nextSendAt(c.now)),
  });
}

async function setAddress(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  const address = normaliseEmail(typeof body.address === 'string' ? body.address : '');
  if (!address) throw codes.fail('VALIDATION_FAILED', "That doesn't look like an email address.", { field: 'address' });
  await c.env.DB.batch(setAddressStmts(c.env.DB, address, originOf(c), { actor: o.actor.prefixed, reason, now: c.now }));
  return jsonResponse({ set: true, masked: maskEmail(address) });
}

async function removeAddress(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  await c.env.DB.batch(removeAddressStmts(c.env.DB, { actor: o.actor.prefixed, reason, now: c.now }));
  return jsonResponse({ set: false });
}

async function sendTest(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o } = await organiserWrite(c);
  if (!emailAvailable(c.env)) throw unavailable();
  const db = c.env.DB;
  const s = await loadNewsletterSettings(db);
  if (!s.to) throw codes.fail('VALIDATION_FAILED', 'Add the list address first.', { field: 'address' });
  await consumeLimit(db, LIMITS.newsletterTest, 'list', c.now);
  const origin = originOf(c);
  const club = await loadEmailClub(db);
  const r = renderTest(club, origin, c.now);
  const out = await sendEmail(c.env, { to: s.to, subject: r.subject, text: r.text, html: r.html, fromName: `${club.name} Worked All` });
  await db.batch([
    setStatusStmt(db, out.status, c.now),
    setOriginStmt(db, origin, c.now),
    newsletterAuditStmt(db, c.now, o.actor.prefixed, 'newsletter.test', 'list', null, { status: out.status }),
  ]);
  return jsonResponse({ status: out.status, ...(out.code ? { code: out.code } : {}) });
}

async function sendCopy(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  if (!emailAvailable(c.env)) throw unavailable();
  const week = weekOfBody(body);
  const db = c.env.DB;
  const own = await db.prepare('SELECT email FROM organisers WHERE player_id = ?1').bind(o.playerId).first<{ email: string | null }>();
  if (!own?.email) throw codes.fail('NO_EMAIL', 'Add your own email address on the organiser page first.');
  const issue = await loadIssue(db, week);
  if (!issue?.html) throw codes.fail('NOT_FOUND', 'There is no issue for that week yet.');
  await consumeLimit(db, LIMITS.newsletterTest, `copy:${o.playerId}`, c.now);
  const club = await loadEmailClub(db);
  const out = await sendEmail(c.env, { to: own.email, subject: issue.subject!, text: issue.text!, html: issue.html, fromName: `${club.name} Worked All` });
  await newsletterAuditStmt(db, c.now, o.actor.prefixed, 'newsletter.test', week, null, { copy: true, status: out.status }).run();
  return jsonResponse({ status: out.status, ...(out.code ? { code: out.code } : {}) });
}

async function setSettings(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  if (body.quiet !== 'skip' && body.quiet !== 'short') throw codes.fail('VALIDATION_FAILED', 'Choose what a quiet week does.', { field: 'quiet' });
  const db = c.env.DB;
  await db.batch(setQuietStmts(db, body.quiet, { actor: o.actor.prefixed, reason, now: c.now }));
  return jsonResponse({ quiet: body.quiet });
}

async function setNote(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  const text = parseNote(body.text ?? '');
  if (text === undefined) throw codes.fail('VALIDATION_FAILED', 'The note can be up to 1,000 characters.', { field: 'text' });
  const db = c.env.DB;
  const week = await nextIssueWeek(db, c.now);
  await db.batch(setNoteStmts(db, text, week, { actor: o.actor.prefixed, reason, now: c.now }));
  // FR-005d: an issue already gathered shows the note at once.
  const issue = await loadIssue(db, week);
  if (issue && !issue.cursor && (issue.state === 'prepared' || issue.state === 'held')) {
    const stmt = await renderStored(db, issue, await loadNewsletterSettings(db), c.now);
    if (stmt) await stmt.run();
  }
  return jsonResponse({ note: text === null ? null : { week, text } });
}

function moveState(from: 'prepared' | 'held', to: 'prepared' | 'held', action: 'newsletter.hold' | 'newsletter.release') {
  return async (c: RequestContext<WorkerEnv>): Promise<Response> => {
    const { o, body } = await organiserWrite(c);
    const reason = reasonOf(body);
    const week = weekOfBody(body);
    const db = c.env.DB;
    const moved = await db
      .prepare('UPDATE newsletter_issues SET state = ?2, acted_by = ?3, reason = ?4, updated_at = ?5 WHERE week = ?1 AND state = ?6 AND sent_at IS NULL')
      .bind(week, to, o.actor.prefixed, reason, c.now, from)
      .run();
    if (!moved.meta.changes) {
      const row = await loadIssue(db, week);
      if (!row) throw codes.fail('NOT_FOUND', 'There is no issue for that week.');
      throw codes.fail('WRONG_STATE', `That issue is ${row.state}.`, { state: row.state });
    }
    await newsletterAuditStmt(db, c.now, o.actor.prefixed, action, week, reason).run();
    return jsonResponse({ week, state: to });
  };
}

async function sendNow(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const reason = reasonOf(body);
  const week = weekOfBody(body);
  if (body.confirm !== true) throw codes.fail('VALIDATION_FAILED', 'Confirm sending it now.', { field: 'confirm' });
  if (!emailAvailable(c.env)) throw unavailable();
  const out = await sendIssue(c.env, week, c.now, { actor: o.actor.prefixed, reason, organiser: true });
  if (out.status === 'already') throw codes.fail('ALREADY_SENT', 'That issue has already been sent.');
  if (out.status === 'wrong_state') {
    if (out.state === null) throw codes.fail('NOT_FOUND', 'There is no issue for that week.');
    throw codes.fail('WRONG_STATE', `That issue is ${out.state}.`, { state: out.state });
  }
  return jsonResponse(out.status === 'sent' ? { status: 'sent' } : { status: 'failed', code: out.code });
}

/** The CSP for the preview document (research R10): its own inline styles, pictures from this site only. */
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'";

async function preview(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const week = c.url.searchParams.get('week') ?? '';
  if (!WEEK.test(week)) throw codes.fail('VALIDATION_FAILED', 'Which week? (like 2027-W09)', { field: 'week' });
  const issue = await loadIssue(c.env.DB, week);
  if (!issue?.html) throw codes.fail('NOT_FOUND', 'There is no issue for that week yet.');
  const text = c.url.searchParams.get('format') === 'text';
  return new Response(text ? issue.text : issue.html, {
    headers: {
      'Content-Type': text ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8',
      'Content-Security-Policy': PREVIEW_CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'SAMEORIGIN',
    },
  });
}

export function registerOrganiserNewsletterRoutes(router: Router<WorkerEnv>): void {
  router.get('/organiser/newsletter', overview);
  router.get('/organiser/newsletter/preview', preview);
  router.post('/organiser/newsletter/address', setAddress);
  router.post('/organiser/newsletter/address/remove', removeAddress);
  router.post('/organiser/newsletter/test', sendTest);
  router.post('/organiser/newsletter/copy', sendCopy);
  router.post('/organiser/newsletter/settings', setSettings);
  router.post('/organiser/newsletter/note', setNote);
  router.post('/organiser/newsletter/hold', moveState('prepared', 'held', 'newsletter.hold'));
  router.post('/organiser/newsletter/release', moveState('held', 'prepared', 'newsletter.release'));
  router.post('/organiser/newsletter/send', sendNow);
}
