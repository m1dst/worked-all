/**
 * Changing a list (members, invited, organiser lists): applying a plan as a new revision, telling
 * the contests that follow the list, and the organiser's overrides (FR-014, FR-016, FR-018).
 */
import { keyOf, planOverride, RefdataError, validateCallsign, type SyncPlan } from '@worked-all/refdata';
import { auditStmt, type AuditAction } from './audit.js';
import type { RefStore } from './d1-store.js';

export interface ListChange {
  list: string;
  plan: SyncPlan;
  now: number;
  /** Extra statements for the same batch (sync run record, audit entry…). */
  extra?: D1PreparedStatement[];
}

const changed = (p: Pick<SyncPlan, 'open' | 'close'>) => p.open.length + p.close.length > 0;

/** Callsigns whose membership a plan changes (internal: rescore requests only, never public). */
export function changedValues(plan: Pick<SyncPlan, 'open' | 'close'>): string[] {
  return [...new Set([...plan.open.map((o) => o.value), ...plan.close.map((c) => c.value)])].sort();
}

/**
 * For each open, unfrozen contest following the list: the version now in force, a public
 * changelog entry (counts only, FR-019) and a rescore request for feature 005.
 */
export async function listChangeStmts(store: RefStore, list: string, rev: number, plan: SyncPlan, now: number): Promise<D1PreparedStatement[]> {
  const out: D1PreparedStatement[] = [];
  const version = `${list}@${rev}`;
  const values = changedValues(plan);
  const added = plan.open.filter((o) => !plan.close.some((c) => c.value === o.value && c.grp === o.grp)).length;
  const removed = plan.close.filter((c) => !plan.open.some((o) => o.value === c.value && o.grp === c.grp)).length;
  const redated = plan.open.length - added;
  for (const c of await store.liveContests()) {
    if (c.listPolicies[list]?.policy !== 'follow') continue;
    const parts = [
      added ? `${added} added` : '',
      removed ? `${removed} removed` : '',
      redated ? `${redated} membership ${redated === 1 ? 'date' : 'dates'} corrected` : '',
    ].filter(Boolean);
    const now_ = c.membershipAt === 'now' ? ' Membership is judged now in this contest, so results can change.' : '';
    out.push(store.appliedStmt({ contestId: c.contestId, kind: 'list', name: list, version, appliedAt: now }));
    out.push(
      store.changelogStmt({
        contestId: c.contestId,
        at: now,
        kind: 'list',
        text: `The ${list} list was updated (${version}): ${parts.join(', ') || 'no change'}.${now_}`,
        detail: { list, version, added, removed, redated },
      }),
    );
    out.push(store.rescoreStmt({ contestId: c.contestId, kind: 'list', detail: { list, revision: rev, values }, createdAt: now }));
  }
  return out;
}

/** Applies a plan as the list's next revision, atomically with `extra`. Returns the new revision, or null when nothing changed. */
export async function applyListChange(store: RefStore, ch: ListChange): Promise<number | null> {
  if (!changed(ch.plan)) {
    await store.batch(ch.extra ?? []);
    return null;
  }
  const row = await store.getList(ch.list);
  if (!row) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `No list "${ch.list}".`);
  const rev = row.revision + 1;
  await store.batch([
    store.bumpRevisionStmt(ch.list, rev, ch.now),
    ...store.planStmts(ch.list, ch.plan, rev),
    ...(await listChangeStmts(store, ch.list, rev, ch.plan, ch.now)),
    ...(ch.extra ?? []),
  ]);
  return rev;
}

export interface OverrideInput {
  list: string;
  call: string;
  group?: string;
  /** Effective date (default now). */
  from?: number;
  reason: string;
  author: string;
  now: number;
}

function checkReason(reason: string) {
  const r = reason.trim();
  if (r.length < 1 || r.length > 200) throw new RefdataError('REFDATA_INVALID', 'A reason of 1 to 200 characters is required.');
  return r;
}

export function normaliseGroup(group: string | undefined): string {
  const g = (group ?? '').trim().toUpperCase();
  if (g !== '' && !/^[A-Z0-9 -]{1,30}$/.test(g))
    throw new RefdataError('REFDATA_INVALID', `Not a valid group name: "${group}" (letters, digits, spaces and hyphens, up to 30).`);
  return g;
}

/** Records an organiser addition or removal and applies it at once; it survives later syncs until withdrawn (FR-014). */
async function override(store: RefStore, action: 'add' | 'remove', input: OverrideInput): Promise<{ id: number; value: string; revision: number | null }> {
  const v = validateCallsign(input.call);
  if (!v) throw new RefdataError('REFDATA_INVALID_CALLSIGN', `"${input.call.trim()}" is not a valid callsign.`);
  const reason = checkReason(input.reason);
  if (!input.author.trim()) throw new RefdataError('REFDATA_INVALID', 'An author is required.');
  if (!(await store.getList(input.list))) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `No list "${input.list}".`);
  const grp = normaliseGroup(input.group);
  const effectiveFrom = input.from ?? input.now;
  const id = await store.insertOverride({ list: input.list, value: v.base, grp, action, effectiveFrom, reason, author: input.author, createdAt: input.now });
  try {
    const open = (await store.openPeriods(input.list)).filter((p) => p.value === v.base && p.grp === grp);
    const until = (await store.closedUntil(input.list, v.base)).get(keyOf(v.base, grp));
    const plan = planOverride(open, { id, value: v.base, grp, action, effectiveFrom }, until);
    const auditAction: AuditAction = action === 'add' ? 'list.add' : 'list.remove';
    const revision = await applyListChange(store, {
      list: input.list,
      plan,
      now: input.now,
      extra: [
        auditStmt(store, {
          at: input.now,
          actor: input.author,
          action: auditAction,
          target: `${input.list}/${v.base}`,
          reason,
          detail: { overrideId: id, group: grp || undefined, effectiveFrom, normalisedFrom: v.base === v.normalised ? undefined : v.normalised },
        }),
      ],
    });
    return { id, value: v.base, revision };
  } catch (e) {
    await store.batch([store.deleteOverrideStmt(id)]);
    throw e;
  }
}

export const addOverride = (store: RefStore, input: OverrideInput) => override(store, 'add', input);
export const removeOverride = (store: RefStore, input: OverrideInput) => override(store, 'remove', input);

/** Withdraws an override; the next sync (or import) decides the value's membership again. */
export async function withdrawOverride(store: RefStore, input: { id: number; reason: string; author: string; now: number }): Promise<void> {
  const o = await store.getOverride(input.id);
  if (!o) throw new RefdataError('REFDATA_NOT_FOUND', `No override ${input.id}.`);
  if (o.withdrawnAt !== null) throw new RefdataError('REFDATA_INVALID', `Override ${input.id} was already withdrawn.`);
  const reason = checkReason(input.reason);
  await store.batch([
    store.withdrawOverrideStmt(input.id, input.now, input.author),
    auditStmt(store, { at: input.now, actor: input.author, action: 'list.withdraw', target: `${o.list}/${o.value}`, reason, detail: { overrideId: input.id } }),
  ]);
}
