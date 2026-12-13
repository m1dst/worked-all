/**
 * 031 (data-model.md `newsletter_issues`, research R3): the stored issues and the guarded send. An
 * issue is rendered from its facts and the note, so changing the note re-renders without gathering
 * again. Sending claims the row with one guarded UPDATE (`sent_at` set while it is unset), so two
 * senders at once send it once (FR-010).
 */
import type { WorkerEnv } from '../env.js';
import { sendEmail } from '../organisers/email.js';
import { addNoticeStmt } from '../organisers/role.js';
import { loadEmailClub } from './club.js';
import type { IssueFacts } from './facts.js';
import { renderIssue } from './render.js';
import { clearNoteStmt, loadNewsletterSettings, newsletterAuditStmt, type NewsletterSettings } from './settings.js';
import { issueMonday, mondayOf, sendAt, weekOf } from './week.js';

export type IssueState = 'preparing' | 'prepared' | 'held' | 'sent' | 'failed' | 'skipped';

export interface IssueRow {
  week: string;
  state: IssueState;
  cursor: string | null;
  gathered_at: number | null;
  facts_json: string | null;
  note: string | null;
  subject: string | null;
  html: string | null;
  text: string | null;
  acted_by: string | null;
  reason: string | null;
  attempts: number;
  sent_at: number | null;
  failure: string | null;
  updated_at: number;
}

/** How many times a send is tried before the issue is `failed` (FR-011). */
export const SEND_TRIES = 2;

export const issueStmt = (db: D1Database, week: string) => db.prepare('SELECT * FROM newsletter_issues WHERE week = ?1').bind(week);

export const loadIssue = (db: D1Database, week: string) => issueStmt(db, week).first<IssueRow>();

/** The newest issue before `week`, for "last issue" on the page. */
export const previousIssue = (db: D1Database, week: string) =>
  db
    .prepare('SELECT week, state, sent_at FROM newsletter_issues WHERE week < ?1 ORDER BY week DESC LIMIT 1')
    .bind(week)
    .first<Pick<IssueRow, 'week' | 'state' | 'sent_at'>>();

/** The week whose issue is next to go out: the current one while it is unsent, otherwise this week. */
export async function nextIssueWeek(db: D1Database, now: number): Promise<string> {
  const current = weekOf(issueMonday(now));
  const row = await db.prepare('SELECT state FROM newsletter_issues WHERE week = ?1').bind(current).first<{ state: IssueState }>();
  return row && ['preparing', 'prepared', 'held'].includes(row.state) ? current : weekOf(mondayOf(now));
}

/** When the next issue goes out. */
export function nextSendAt(now: number): number {
  const s = sendAt(issueMonday(now));
  return s > now ? s : sendAt(mondayOf(now));
}

/** The note that belongs to `week`'s issue, or null. */
export const noteFor = (s: NewsletterSettings, week: string) => (s.note?.week === week ? s.note.text : null);

/** Renders a gathered issue again with its note (after a note change, or after gathering). */
export async function renderStored(
  db: D1Database,
  row: Pick<IssueRow, 'week' | 'facts_json'>,
  s: NewsletterSettings,
  now: number,
): Promise<D1PreparedStatement | null> {
  if (!row.facts_json || !s.origin) return null;
  const facts = JSON.parse(row.facts_json) as IssueFacts;
  const note = noteFor(s, row.week);
  const r = renderIssue(facts, note, await loadEmailClub(db), s.origin, { short: facts.quiet && s.quiet === 'short' });
  return db
    .prepare('UPDATE newsletter_issues SET note = ?2, subject = ?3, html = ?4, text = ?5, updated_at = ?6 WHERE week = ?1')
    .bind(row.week, note, r.subject, r.html, r.text, now);
}

export type SendOutcome =
  { status: 'sent' } | { status: 'failed'; code: string; final: boolean } | { status: 'already' } | { status: 'wrong_state'; state: IssueState | null };

/**
 * Sends `week`'s rendered issue to the list address, once. `by` is the job or an organiser's Send
 * now (which also releases a held issue). The audit and any notice never hold the address.
 */
export async function sendIssue(
  env: WorkerEnv,
  week: string,
  now: number,
  by: { actor: string; reason: string | null; organiser: boolean },
): Promise<SendOutcome> {
  const db = env.DB;
  const states = by.organiser ? "('prepared', 'held')" : "('prepared')";
  const claimed = await db
    .prepare(
      `UPDATE newsletter_issues SET sent_at = ?2, updated_at = ?2 WHERE week = ?1 AND sent_at IS NULL AND state IN ${states} AND html IS NOT NULL RETURNING subject, html, text, attempts`,
    )
    .bind(week, now)
    .first<{ subject: string; html: string; text: string; attempts: number }>();
  if (!claimed) {
    const row = await db
      .prepare('SELECT state, sent_at FROM newsletter_issues WHERE week = ?1')
      .bind(week)
      .first<{ state: IssueState; sent_at: number | null }>();
    if (row && (row.state === 'sent' || (row.sent_at !== null && ['prepared', 'held'].includes(row.state)))) return { status: 'already' };
    return { status: 'wrong_state', state: row?.state ?? null };
  }
  const s = await loadNewsletterSettings(db);
  if (!s.to) {
    await db.prepare('UPDATE newsletter_issues SET sent_at = NULL WHERE week = ?1').bind(week).run();
    return { status: 'wrong_state', state: 'prepared' };
  }
  const club = await loadEmailClub(db);
  const out = await sendEmail(env, { to: s.to, subject: claimed.subject, text: claimed.text, html: claimed.html, fromName: `${club.name} Worked All` });
  if (out.status === 'ok') {
    await db.batch([
      db
        .prepare("UPDATE newsletter_issues SET state = 'sent', acted_by = ?2, reason = COALESCE(?3, reason), failure = NULL, updated_at = ?4 WHERE week = ?1")
        .bind(week, by.actor, by.reason, now),
      ...(s.note?.week === week ? [clearNoteStmt(db)] : []),
      ...(by.organiser ? [newsletterAuditStmt(db, now, by.actor, 'newsletter.send', week, by.reason)] : []),
      newsletterAuditStmt(db, now, by.actor, 'newsletter.sent', week, null),
    ]);
    return { status: 'sent' };
  }
  const code = (out.code ?? out.status).slice(0, 200);
  const attempts = claimed.attempts + 1;
  const final = attempts >= SEND_TRIES;
  await db.batch([
    db
      .prepare(`UPDATE newsletter_issues SET state = ?2, attempts = ?3, sent_at = NULL, failure = ?4, updated_at = ?5 WHERE week = ?1`)
      .bind(week, final ? 'failed' : 'prepared', attempts, code, now),
    ...(final
      ? [
          newsletterAuditStmt(db, now, by.actor, 'newsletter.failed', week, null, { code }),
          addNoticeStmt(db, { at: now, kind: 'newsletter.failed', text: `The newsletter for ${week} couldn't be sent (${code}).` }),
        ]
      : []),
  ]);
  return { status: 'failed', code, final };
}
