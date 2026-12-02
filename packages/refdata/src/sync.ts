/**
 * The membership sync planner (research R7, R8; ADR-0008). Pure and idempotent: planning again
 * against the state a plan produces, with the same sheet and overrides, gives an empty plan.
 *
 *   desired = (sheet ∪ active additions) − active removals
 *
 * Each desired key (value, group) without an open period is opened: from the start of history on
 * the first sync, from an addition's effective date, else from now. Each open period no longer
 * desired is closed: at a removal's effective date, else now. An addition dated before an open
 * period's start re-dates it: the period is closed with zero length and a new one opened from the
 * earlier date, so the list's earlier revisions still read as they were.
 */
import type { Epoch, HoldReason, OpenPeriod, Override, SyncPlan } from './types.js';

export type SheetRow = string | { value: string; group: string };

export interface PlanInput {
  open: OpenPeriod[];
  overrides: Override[];
  sheet: readonly SheetRow[];
  now: Epoch;
  firstSync: boolean;
  /** Recorded as opened_by / closed_by for changes the sheet causes, e.g. `sync:12`. */
  by: string;
  /** Hold when more than this share of open periods would close because the sheet dropped them. Default 0.2. */
  holdAbove?: number;
  /**
   * Latest end of each key's earlier (closed, non-empty) periods, keyed by `keyOf(value, grp)`.
   * A period is never opened before it, so periods of one key never overlap.
   */
  closedUntil?: ReadonlyMap<string, Epoch>;
}

export const keyOf = (value: string, grp: string) => `${grp}\u0000${value}`;

function emptyPlan(): SyncPlan {
  return { open: [], close: [], counts: { added: 0, removed: 0, unchanged: 0 }, notes: [] };
}

export function planSync(input: PlanInput): SyncPlan {
  const { now } = input;
  const plan = emptyPlan();
  const sheet = new Map<string, { value: string; grp: string }>();
  for (const r of input.sheet) {
    const row = typeof r === 'string' ? { value: r, grp: '' } : { value: r.value, grp: r.group };
    sheet.set(keyOf(row.value, row.grp), row);
  }
  const adds = new Map<string, Override>();
  const removes = new Map<string, Override>();
  for (const o of input.overrides) (o.action === 'add' ? adds : removes).set(keyOf(o.value, o.grp), o);
  const openByKey = new Map(input.open.map((p) => [keyOf(p.value, p.grp), p]));

  const desired = new Map<string, { value: string; grp: string }>(sheet);
  for (const [k, o] of adds) desired.set(k, { value: o.value, grp: o.grp });
  for (const k of removes.keys()) desired.delete(k);

  let sheetDrivenCloses = 0;
  // Native sort() orders strings by UTF-16 code units, as `<` does, and is much faster than a comparator.
  for (const k of [...openByKey.keys()].sort()) {
    const p = openByKey.get(k)!;
    if (desired.has(k)) continue;
    const rm = removes.get(k);
    plan.close.push({ id: p.id, value: p.value, grp: p.grp, at: rm ? rm.effectiveFrom : now, closedBy: rm ? `override:${rm.id}` : input.by });
    if (!rm) sheetDrivenCloses++;
  }

  for (const k of [...desired.keys()].sort()) {
    const d = desired.get(k)!;
    const add = adds.get(k);
    const existing = openByKey.get(k);
    if (add && sheet.has(k)) plan.notes.push({ value: d.value, note: 'redundant-override', overrideId: add.id });
    const floor = input.closedUntil?.get(k) ?? -Infinity;
    if (existing) {
      const from = Math.max(add?.effectiveFrom ?? Infinity, floor);
      if (add && from < existing.validFrom) {
        plan.close.push({ id: existing.id, value: d.value, grp: d.grp, at: existing.validFrom, closedBy: `override:${add.id}` });
        plan.open.push({ value: d.value, grp: d.grp, validFrom: from, openedBy: `override:${add.id}` });
      } else plan.counts.unchanged++;
      continue;
    }
    const from = add ? add.effectiveFrom : input.firstSync ? 0 : now;
    plan.open.push({ value: d.value, grp: d.grp, validFrom: Math.max(from, floor), openedBy: add ? `override:${add.id}` : input.by });
    plan.counts.added++;
  }
  plan.counts.removed = plan.close.length - plan.open.filter((o) => openByKey.has(keyOf(o.value, o.grp))).length;

  const hold = holdReason(input, sheetDrivenCloses);
  if (hold) plan.held = hold;
  return plan;
}

function holdReason(input: PlanInput, sheetDrivenCloses: number): HoldReason | null {
  if (input.sheet.length === 0 && input.open.length > 0) return 'empty-sheet';
  if (input.open.length > 0 && sheetDrivenCloses / input.open.length > (input.holdAbove ?? 0.2)) return 'too-many-removals';
  return null;
}

/** The immediate effect of one organiser override (no sheet involved; the next sync re-plans). */
export function planOverride(open: OpenPeriod[], o: Override, closedUntil?: Epoch): SyncPlan {
  const plan = emptyPlan();
  const existing = open.find((p) => p.value === o.value && p.grp === o.grp);
  const by = `override:${o.id}`;
  if (o.action === 'remove') {
    if (existing) {
      plan.close.push({ id: existing.id, value: o.value, grp: o.grp, at: o.effectiveFrom, closedBy: by });
      plan.counts.removed = 1;
    }
    return plan;
  }
  const from = Math.max(o.effectiveFrom, closedUntil ?? -Infinity);
  if (!existing) {
    plan.open.push({ value: o.value, grp: o.grp, validFrom: from, openedBy: by });
    plan.counts.added = 1;
  } else if (from < existing.validFrom) {
    plan.close.push({ id: existing.id, value: o.value, grp: o.grp, at: existing.validFrom, closedBy: by });
    plan.open.push({ value: o.value, grp: o.grp, validFrom: from, openedBy: by });
  } else plan.counts.unchanged = 1;
  return plan;
}

/** The open periods after applying a plan (as the store does); `newId` numbers new periods. */
export function applyPlan(open: OpenPeriod[], plan: SyncPlan, newId: () => number): OpenPeriod[] {
  const closed = new Set(plan.close.map((c) => c.id));
  return [...open.filter((p) => !closed.has(p.id)), ...plan.open.map((o) => ({ id: newId(), value: o.value, grp: o.grp, validFrom: o.validFrom }))];
}

/** Replaces one club's (group's) entries in a grouped list from an imported list of callsigns (FR-017). */
export function planImport(input: {
  group: string;
  values: readonly string[];
  open: OpenPeriod[];
  overrides: Override[];
  now: Epoch;
  by: string;
  closedUntil?: ReadonlyMap<string, Epoch>;
  holdAbove?: number;
}): SyncPlan {
  const inGroup = (x: { grp: string }) => x.grp === input.group;
  return planSync({
    open: input.open.filter(inGroup),
    overrides: input.overrides.filter(inGroup),
    sheet: input.values.map((value) => ({ value, group: input.group })),
    now: input.now,
    firstSync: false,
    by: input.by,
    ...(input.closedUntil ? { closedUntil: input.closedUntil } : {}),
    ...(input.holdAbove !== undefined ? { holdAbove: input.holdAbove } : {}),
  });
}
