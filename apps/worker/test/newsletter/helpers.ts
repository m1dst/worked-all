/** 031: test helpers — a recording `send_email` double. */
import type { OrganiserMailer } from '../../src/env.js';

export interface SentMail {
  to: string;
  from: string | { email: string; name: string };
  subject: string;
  text: string;
  html?: string;
}

/**
 * A fake binding: records every send. Addresses in `refuse` fail as the free plan does for
 * unverified ones; `failing` makes every send fail with a platform error (a count of failures to
 * give before succeeding, or Infinity).
 */
export function recordingMailer(opts: { refuse?: string[]; failing?: number } = {}) {
  const sent: SentMail[] = [];
  let failures = opts.failing ?? 0;
  const m: OrganiserMailer = {
    async send(msg) {
      if (opts.refuse?.includes(msg.to)) throw Object.assign(new Error('recipient not allowed'), { code: 'E_RECIPIENT_PLAN_RESTRICTED' });
      if (failures > 0) {
        failures--;
        throw Object.assign(new Error('internal'), { code: 'E_INTERNAL_SERVER_ERROR' });
      }
      sent.push(msg);
      return {};
    },
  };
  return { m, sent, env: { EMAIL: m, ORGANISER_EMAIL_FROM: 'worked-all@club.example' } };
}
