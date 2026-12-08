/**
 * Contest lifecycle (007 US1; research R1). On every scheduled tick, after 003's freeze, contests
 * move through their time-based statuses: published → open at `starts_at`, open → closed at
 * `ends_at`, closed → judging at `uploads_close_at`. Overdue steps are made in order in one run.
 * Each step is guarded by the status it leaves, so a repeated or concurrent run changes nothing,
 * and is audited, put on the public changelog and bumps the contest's public version (006).
 * Draft contests never move by themselves; judging → final is the organiser's (`results finalise`).
 */
import type { Contest } from '@worked-all/rules-engine';
import { createD1RefStore } from '../refdata/d1-store.js';
import { registerContest as registerPolicy } from '../refdata/contest-policy.js';
import { bumpScoresStmt } from '../public/versions.js';

export type TimedStatus = 'published' | 'open' | 'closed' | 'judging';

export interface Step {
  from: TimedStatus;
  to: TimedStatus;
  dueAt: number;
}

export interface LifecycleRow {
  status: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

/** Every step due at `now`, in order. */
export function dueTransitions(row: LifecycleRow, now: number): Step[] {
  const chain: Step[] = [
    { from: 'published', to: 'open', dueAt: row.starts_at },
    { from: 'open', to: 'closed', dueAt: row.ends_at },
    { from: 'closed', to: 'judging', dueAt: row.uploads_close_at },
  ];
  const out: Step[] = [];
  let at = chain.findIndex((s) => s.from === row.status);
  if (at < 0) return out;
  for (; at < chain.length && chain[at]!.dueAt <= now; at++) out.push(chain[at]!);
  return out;
}

/** The next step and when it's due, or null. */
export function nextTransition(row: LifecycleRow): Step | null {
  return dueTransitions(row, Number.MAX_SAFE_INTEGER)[0] ?? null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
export function utcText(t: number): string {
  const d = new Date(t * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} at ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function changelogText(step: Step, row: LifecycleRow): string {
  if (step.to === 'open') return 'Opened.';
  if (step.to === 'closed') return `Closed: uploads are accepted until ${utcText(row.uploads_close_at)}.`;
  return 'Uploads closed: results are being prepared.';
}

/**
 * Statements making `steps` for one contest. The audit and changelog rows are written only while
 * the contest still has the status a step leaves (checked inside the batch, before the update).
 */
export function advanceStmts(
  db: D1Database,
  row: LifecycleRow & { id: string },
  steps: Step[],
  actor: string,
  reason: string | null,
  now: number,
): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  for (const s of steps) {
    const still = '(SELECT status FROM contests WHERE id = ?1) = ?2';
    out.push(
      db
        .prepare(`INSERT INTO audit_log (at, actor, action, target, reason, detail_json) SELECT ?3, ?4, 'contest.transition', ?1, ?5, ?6 WHERE ${still}`)
        .bind(row.id, s.from, now, actor, reason, JSON.stringify({ from: s.from, to: s.to, dueAt: s.dueAt })),
      db
        .prepare(`INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json) SELECT ?1, ?3, 'lifecycle', ?4, ?5 WHERE ${still}`)
        .bind(row.id, s.from, now, changelogText(s, row), JSON.stringify({ from: s.from, to: s.to })),
      db.prepare('UPDATE contests SET status = ?3, updated_at = ?4 WHERE id = ?1 AND status = ?2').bind(row.id, s.from, s.to, now),
    );
    if (s.to === 'closed') out.push(db.prepare("UPDATE contest_refdata SET status = 'closed' WHERE contest_id = ?1").bind(row.id));
  }
  if (steps.length) out.push(bumpScoresStmt(db, row.id, now));
  return out;
}

/** Makes `steps` for one contest. Opening first records the reference-data versions in force (003), as registering it open does. */
export async function advance(
  db: D1Database,
  row: LifecycleRow & { id: string; rules_json: string },
  steps: Step[],
  actor: string,
  reason: string | null,
  now: number,
): Promise<void> {
  if (!steps.length) return;
  if (steps.some((s) => s.to === 'open')) await registerPolicy(createD1RefStore(db), { contest: JSON.parse(row.rules_json) as Contest, status: 'open', now });
  await db.batch(advanceStmts(db, row, steps, actor, reason, now));
}

const DUE = `SELECT id, status, starts_at, ends_at, uploads_close_at, rules_json FROM contests
              WHERE (status = 'published' AND starts_at <= ?1) OR (status = 'open' AND ends_at <= ?1) OR (status = 'closed' AND uploads_close_at <= ?1)`;

/** The scheduled step: one query when nothing is due. A contest that can't open (a pinned version missing) is logged and left. */
export async function runLifecycle(db: D1Database, now: number): Promise<{ advanced: number }> {
  const rows = (await db.prepare(DUE).bind(now).all<LifecycleRow & { id: string; rules_json: string }>()).results;
  let advanced = 0;
  for (const row of rows) {
    try {
      await advance(db, row, dueTransitions(row, now), 'scheduled', null, now);
      advanced++;
    } catch (e) {
      console.log(JSON.stringify({ event: 'lifecycle_blocked', contest: row.id, message: e instanceof Error ? e.message : String(e) }));
    }
  }
  return { advanced };
}
