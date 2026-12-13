/**
 * 031 (research R3, R4; FR-008–FR-011): the weekly newsletter job. On Sunday at 20:00 UTC it
 * gathers the week's figures, a few sections a run, and renders the issue for the organisers'
 * preview. On Monday at 07:00 UTC it gathers them again (so Sunday evening's uploads count) and
 * sends the issue once. A held issue is not sent. A failed send is tried once more at the next run,
 * then the issue is `failed`, with an organiser notice and a digest item.
 */
import type { JobContext, JobResult } from '../refdata/jobs.js';
import { emailAvailable } from '../organisers/email.js';
import { emptyFacts, type IssueFacts } from './facts.js';
import { gatherSection, SECTIONS, type SectionName } from './gather.js';
import { loadIssue, renderStored, sendIssue } from './issues.js';
import { loadNewsletterSettings, newsletterAuditStmt } from './settings.js';
import { issueMonday, sendAt, weekOf, weekRange } from './week.js';

/** Sections gathered per run: each run stays well inside the Worker's CPU and row budgets. */
export const SECTIONS_PER_RUN = 3;

export const JOB_ACTOR = 'job';

/** How late a week's issue may still be first prepared and sent. */
export const LATE_LIMIT = 86_400;

export async function newsletterJob(c: JobContext): Promise<JobResult> {
  const db = c.env.DB;
  const now = c.now;
  const s = await loadNewsletterSettings(db);
  if (!s.to || !s.origin || !emailAvailable(c.env)) return { outcome: 'off', counts: {} };
  const monday = issueMonday(now);
  const week = weekOf(monday);
  const { from, to } = weekRange(monday);
  const due = sendAt(monday);
  let row = await loadIssue(db, week);
  if (!row) {
    // Only between its Sunday prepare and a day after its Monday send: after an outage, a week's
    // issue isn't sent days late.
    if (now > due + LATE_LIMIT) return { outcome: 'idle', counts: {} };
    await db
      .prepare("INSERT INTO newsletter_issues (week, state, cursor, facts_json, updated_at) VALUES (?1, 'preparing', ?2, ?3, ?4) ON CONFLICT (week) DO NOTHING")
      .bind(week, SECTIONS[0], JSON.stringify(emptyFacts(week, from, to, now)), now)
      .run();
    row = await loadIssue(db, week);
    if (!row) return { outcome: 'error', counts: {} };
  }

  // Gathering (Sunday's prepare, or Monday's second look): a few sections per run.
  if (row.cursor && (row.state === 'preparing' || row.state === 'prepared')) {
    // While Monday's second look runs, the issue keeps Sunday's rendering (the note route waits for it too).
    const facts = JSON.parse(row.facts_json ?? 'null') as IssueFacts;
    let i = SECTIONS.indexOf(row.cursor as SectionName);
    if (i < 0) i = 0;
    const end = Math.min(SECTIONS.length, i + SECTIONS_PER_RUN);
    for (let k = i; k < end; k++) await gatherSection(SECTIONS[k]!, { db, store: c.store, monday, now }, facts);
    const cursor = end < SECTIONS.length ? SECTIONS[end]! : null;
    if (cursor) {
      await db
        .prepare('UPDATE newsletter_issues SET cursor = ?2, facts_json = ?3, updated_at = ?4 WHERE week = ?1')
        .bind(week, cursor, JSON.stringify(facts), now)
        .run();
      return { outcome: 'gathering', counts: { sections: end - i }, again: true };
    }
    facts.gatheredAt = now;
    if (facts.quiet && s.quiet === 'skip') {
      await db.batch([
        db
          .prepare("UPDATE newsletter_issues SET state = 'skipped', cursor = NULL, facts_json = ?2, gathered_at = ?3, updated_at = ?3 WHERE week = ?1")
          .bind(week, JSON.stringify(facts), now),
        newsletterAuditStmt(db, now, JOB_ACTOR, 'newsletter.skipped', week, null),
      ]);
      return { outcome: 'skipped', counts: {} };
    }
    const factsJson = JSON.stringify(facts);
    const render = await renderStored(db, { week, facts_json: factsJson }, s, now);
    await db.batch([
      db
        .prepare(
          "UPDATE newsletter_issues SET state = CASE WHEN state = 'preparing' THEN 'prepared' ELSE state END, cursor = NULL, facts_json = ?2, gathered_at = ?3, updated_at = ?3 WHERE week = ?1",
        )
        .bind(week, factsJson, now),
      ...(render ? [render] : []),
    ]);
    // Past the send time (Monday's second look, or a late first prepare): send on the next run.
    return { outcome: 'prepared', counts: { sections: end - i }, ...(now >= due ? { again: true } : {}) };
  }

  if (row.state !== 'prepared' || now < due) return { outcome: row.state === 'held' && now >= due ? 'held' : 'idle', counts: {} };

  // Monday 07:00: gather again first, unless that was done after the send time.
  if ((row.gathered_at ?? 0) < due) {
    await db
      .prepare('UPDATE newsletter_issues SET cursor = ?2, facts_json = ?3, updated_at = ?4 WHERE week = ?1')
      .bind(week, SECTIONS[0], JSON.stringify(emptyFacts(week, from, to, now)), now)
      .run();
    return { outcome: 'gathering', counts: {}, again: true };
  }
  const out = await sendIssue(c.env, week, now, { actor: JOB_ACTOR, reason: null, organiser: false });
  if (out.status === 'sent') return { outcome: 'sent', counts: { sent: 1 } };
  if (out.status === 'failed') return out.final ? { outcome: 'failed', counts: {} } : { outcome: 'retry', counts: {}, again: true };
  return { outcome: 'idle', counts: {} };
}
