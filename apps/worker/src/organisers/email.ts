/**
 * Organiser email (024 US3; FR-018–FR-021; research R7–R9) and the newsletter (031). Sent through
 * Resend's HTTP API when the secret RESEND_API_KEY is set (ADR-0036), otherwise through Cloudflare's
 * optional `send_email` binding. Cloudflare's free plan delivers only to addresses verified in the
 * account, so an address it refuses is `unverified`, not an error.
 * Emails hold counts, kinds and callsigns only. A failure is recorded as an organiser notice
 * (error code only, never the address) and never breaks the request or job that sent it.
 */
import type { OrganiserMailer, WorkerEnv } from '../env.js';
import { addNoticeStmt, listOrganisers, type OrganiserRow } from './role.js';

export type EmailStatus = 'ok' | 'unverified' | 'failed';

type MailEnv = Pick<WorkerEnv, 'EMAIL' | 'ORGANISER_EMAIL_FROM' | 'RESEND_API_KEY'>;

export const RESEND_URL = 'https://api.resend.com/emails';

/**
 * ADR-0036: one send through Resend's API. The From domain must be verified in Resend. A refusal
 * throws with Resend's error name (for example `validation_error`) as its code: never the key or
 * the address.
 */
export function resendMailer(key: string, fetcher: typeof fetch = fetch): OrganiserMailer {
  return {
    async send(m) {
      const from = typeof m.from === 'string' ? m.from : `"${m.from.name.replace(/["\\\r\n]/g, '')}" <${m.from.email}>`;
      const res = await fetcher(RESEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        let code = `http_${res.status}`;
        try {
          const body = (await res.json()) as { name?: unknown };
          if (typeof body.name === 'string' && /^[a-z_]{1,40}$/.test(body.name)) code = body.name;
        } catch {
          /* not JSON: keep the status */
        }
        throw Object.assign(new Error(code), { code });
      }
      return {};
    },
  };
}

/** The mailer in use: Resend when its key is set, otherwise the `send_email` binding, or none. */
export function mailer(env: MailEnv): OrganiserMailer | null {
  if (env.RESEND_API_KEY) return resendMailer(env.RESEND_API_KEY);
  return env.EMAIL ?? null;
}

export function emailAvailable(env: MailEnv): boolean {
  return (!!env.RESEND_API_KEY || !!env.EMAIL) && !!env.ORGANISER_EMAIL_FROM?.includes('@');
}

/** A plain mailbox address: one `@`, a dotted domain, no spaces or control characters, ≤ 254. */
export function normaliseEmail(raw: string): string | null {
  const e = raw.trim();
  if (e.length > 254 || /[\s\p{Cc}<>(),;:"[\]\\]/u.test(e)) return null;
  const m = /^([^@]+)@([^@]+\.[^@]+)$/.exec(e);
  if (!m || m[2]!.startsWith('.') || m[2]!.endsWith('.')) return null;
  return `${m[1]}@${m[2]!.toLowerCase()}`;
}

const VERIFY_CODES = /E_RECIPIENT_PLAN_RESTRICTED|E_RECIPIENT_NOT_ALLOWED|not verified|destination address/i;

/** Sends one email; returns the outcome and, on failure, the platform's error code only. */
export async function sendOrganiserEmail(env: WorkerEnv, to: string, subject: string, text: string): Promise<{ status: EmailStatus; code?: string }> {
  return sendEmail(env, { to, subject, text });
}

/**
 * 031: one email with an optional HTML version and sender name, through the same binding and From
 * address. Never throws: the outcome, and on failure the platform's error code only.
 */
export async function sendEmail(
  env: WorkerEnv,
  msg: { to: string; subject: string; text: string; html?: string; fromName?: string },
): Promise<{ status: EmailStatus; code?: string }> {
  if (!emailAvailable(env)) return { status: 'failed', code: 'not_set_up' };
  try {
    const from = msg.fromName ? { email: env.ORGANISER_EMAIL_FROM!, name: msg.fromName } : env.ORGANISER_EMAIL_FROM!;
    await mailer(env)!.send({ to: msg.to, from, subject: msg.subject, text: msg.text, ...(msg.html ? { html: msg.html } : {}) });
    return { status: 'ok' };
  } catch (e) {
    const code = String((e as { code?: unknown }).code ?? (e instanceof Error ? e.message : e)).slice(0, 60);
    return { status: VERIFY_CODES.test(code) ? 'unverified' : 'failed', code };
  }
}

export const setStatusStmt = (db: D1Database, playerId: number, status: EmailStatus) =>
  db.prepare('UPDATE organisers SET email_status = ?2 WHERE player_id = ?1').bind(playerId, status);

const footer = (env: WorkerEnv) =>
  `\n\nYou get this because you're an organiser and gave this address on the organiser page${env.INSTALLATION_ID ? ` (${env.INSTALLATION_ID})` : ''}. Remove it there to stop these emails.`;

/**
 * Emails every organiser with an address (organiser-list changes, FR-020): straight away, not held
 * for the digest. `recipients` lets a removal include the organiser just removed.
 */
export async function notifyOrganisers(env: WorkerEnv, db: D1Database, now: number, subject: string, line: string, recipients?: OrganiserRow[]): Promise<void> {
  if (!emailAvailable(env)) return;
  const to = (recipients ?? (await listOrganisers(db))).filter((r) => r.email && r.emailStatus !== 'unverified');
  const failed: string[] = [];
  for (const r of to) {
    const out = await sendOrganiserEmail(env, r.email!, subject, `${line}\n\nThe organiser page lists every organiser.${footer(env)}`);
    if (out.status !== 'ok') failed.push(`${r.callsign} (${out.code ?? out.status})`);
  }
  if (failed.length) await addNoticeStmt(db, { at: now, kind: 'email.failed', text: `Couldn't email ${failed.join(', ')}.` }).run();
}

/** The digest's text: what's waiting, with counts, and where to deal with it. */
export function digestText(env: WorkerEnv, items: { text: string }[], newCount: number): { subject: string; text: string } {
  return {
    subject: `Worked All: ${newCount === 1 ? 'something new needs' : `${newCount} new things need`} an organiser`,
    text: [
      'Waiting for an organiser:',
      '',
      ...items.map((i) => `- ${i.text}`),
      '',
      'Deal with them on the organiser page (/organiser).',
      footer(env).trim(),
    ].join('\n'),
  };
}
