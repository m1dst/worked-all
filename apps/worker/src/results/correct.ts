/**
 * Corrections after final (007 FR-019; research R9; constitution V as clarified in 1.1.1): the
 * organiser's pending correction adjustments are published as a new results revision. Every
 * earlier revision stays as it was. Entrants with a newly disallowed contact are re-scored here,
 * in the organiser's command; nobody else is.
 */
import type { RefStore } from '../refdata/d1-store.js';
import { rescoreEntrants } from '../scoring/rebuild.js';
import { AdjustError } from './adjust.js';
import { ADJUSTMENT_COLUMNS, type AdjustmentRow } from './apply.js';
import { buildRevision, currentRevision, publishRevision, writeRevision, type RevisionPlan } from './finalise.js';

export const MAX_REVISIONS = 10;

/** The pending correction adjustments, and every adjustment with them counted as published. */
async function correctionSet(db: D1Database, contestId: string, n: number): Promise<{ pending: AdjustmentRow[]; all: AdjustmentRow[] }> {
  const rows = (
    await db
      .prepare(`SELECT ${ADJUSTMENT_COLUMNS}, fingerprint FROM adjustments WHERE contest_id = ?1`)
      .bind(contestId)
      .all<AdjustmentRow & { fingerprint: string | null }>()
  ).results;
  const pending = rows.filter((a) => a.phase === 'correction' && a.published_in === null && a.undone_at === null);
  return { pending, all: rows.map((a) => (pending.includes(a) ? { ...a, published_in: n } : a)) };
}

/**
 * Plans revision N+1 (after re-scoring entrants with pending disallowances), for the organiser to
 * review before `publishCorrection`.
 */
export async function planCorrection(
  db: D1Database,
  refStore: RefStore,
  input: { contestId: string; now: number; newRef?: () => string },
): Promise<RevisionPlan & { pending: AdjustmentRow[] }> {
  const status = await db.prepare('SELECT title, status FROM contests WHERE id = ?1').bind(input.contestId).first<{ title: string; status: string }>();
  if (!status) throw new AdjustError('NOT_FOUND', `No contest ${input.contestId}.`);
  if (status.status !== 'final')
    throw new AdjustError('NOT_FINAL', `${status.title} is ${status.status}; corrections are for published results. Use adjustments while judging.`);
  const current = (await currentRevision(db, input.contestId)) ?? 0;
  const n = current + 1;
  if (n > MAX_REVISIONS) throw new AdjustError('TOO_MANY_REVISIONS', `${status.title} already has ${MAX_REVISIONS} results revisions, the most it can hold.`);
  const { pending, all } = await correctionSet(db, input.contestId, n);
  if (!pending.length) throw new AdjustError('NOTHING_PENDING', `${status.title} has no pending corrections. Make one with npm run results -- adjust first.`);
  const disallowed = [...new Set(pending.filter((a) => a.kind === 'disallow').map((a) => a.player_id))];
  await rescoreEntrants(db, refStore, input.contestId, disallowed, input.now);
  const plan = await buildRevision(db, input.contestId, n, { adjustments: all, now: input.now, ...(input.newRef ? { newRef: input.newRef } : {}) });
  return { ...plan, pending };
}

export async function publishCorrection(
  db: D1Database,
  plan: RevisionPlan & { pending: AdjustmentRow[] },
  input: { actor: string; reason: string; note: string; now: number },
): Promise<void> {
  const note = input.note.trim();
  if (!note || note.length > 300) throw new AdjustError('VALIDATION_FAILED', 'A correction needs a public changelog note of at most 300 characters.');
  await writeRevision(db, plan);
  await publishRevision(db, plan, {
    kind: 'correction',
    actor: input.actor,
    reason: input.reason,
    note,
    now: input.now,
    adjustments: plan.pending.map((a) => a.id),
  });
}

/** Plans and publishes in one call (tests and scripts). */
export async function correct(
  db: D1Database,
  refStore: RefStore,
  input: { contestId: string; actor: string; reason: string; note: string; now: number; newRef?: () => string },
) {
  const plan = await planCorrection(db, refStore, input);
  await publishCorrection(db, plan, input);
  return plan;
}
