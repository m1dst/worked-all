/**
 * The daily organiser digest (024 FR-019; research R9): a light scheduled job. For each organiser
 * with an address, it emails what's waiting when something is new since the last digest they were
 * sent (an item's key is its code and count, so a rising count is new). Nothing new, no email.
 * Failures become a notice and never fail the job (the GitHub season watch still reports).
 */
import type { WorkerEnv } from '../env.js';
import type { JobResult } from '../refdata/jobs.js';
import { siteAttention } from './attention.js';
import { digestText, emailAvailable, sendOrganiserEmail, setStatusStmt } from './email.js';
import { addNoticeStmt } from './role.js';

export const DIGEST_HOUR_UTC = 7;

export async function organiserDigestJob(c: { env: WorkerEnv; now: number }): Promise<JobResult> {
  if (!emailAvailable(c.env)) return { outcome: 'not-configured', counts: {} };
  const db = c.env.DB;
  const rows = (
    await db
      .prepare(
        "SELECT o.player_id, p.callsign, o.email, o.digest_keys FROM organisers o JOIN players p ON p.id = o.player_id WHERE o.email IS NOT NULL AND (o.email_status IS NULL OR o.email_status <> 'unverified')",
      )
      .all<{ player_id: number; callsign: string; email: string; digest_keys: string | null }>()
  ).results;
  if (!rows.length) return { outcome: 'nobody', counts: {} };
  const { items } = await siteAttention(db, c.now);
  const keys = items.map((i) => `${i.code}:${i.count}`);
  let sent = 0;
  const failed: string[] = [];
  for (const r of rows) {
    const before = new Set<string>(r.digest_keys ? (JSON.parse(r.digest_keys) as string[]) : []);
    const fresh = keys.filter((k) => !before.has(k));
    const stmts: D1PreparedStatement[] = [];
    if (fresh.length) {
      const { subject, text } = digestText(c.env, items, fresh.length);
      const out = await sendOrganiserEmail(c.env, r.email, subject, text);
      if (out.status === 'ok') sent++;
      else {
        failed.push(`${r.callsign} (${out.code ?? out.status})`);
        stmts.push(setStatusStmt(db, r.player_id, out.status));
        // Not recorded as sent: the next digest tries again.
        await db.batch(stmts);
        continue;
      }
    }
    // Resolved items drop out of the keys, so a problem that comes back later is new again.
    stmts.push(
      db
        .prepare('UPDATE organisers SET digest_keys = ?2, digest_sent_at = CASE WHEN ?3 THEN ?4 ELSE digest_sent_at END WHERE player_id = ?1')
        .bind(r.player_id, JSON.stringify(keys), fresh.length ? 1 : 0, c.now),
    );
    await db.batch(stmts);
  }
  if (failed.length) await addNoticeStmt(db, { at: c.now, kind: 'digest.failed', text: `The daily digest couldn't be emailed to ${failed.join(', ')}.` }).run();
  return { outcome: failed.length ? 'partial' : 'ok', counts: { organisers: rows.length, sent, failed: failed.length } };
}
