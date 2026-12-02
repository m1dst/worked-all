/**
 * List snapshots for the rules engine (data-model "Engine snapshot"; FR-016, FR-030, FR-032).
 * Any past revision is rebuilt from the periods' revisions: a period belongs to revision `rev` if
 * it was opened by then, and counts as still open if it was closed later.
 */
import type { ListEntry } from '@worked-all/rules-engine';
import type { Epoch, ListSnapshot, Period } from './types.js';

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function snapshotAt(name: string, periods: readonly Period[], rev: number): ListSnapshot {
  const entries: ListEntry[] = [];
  for (const p of periods) {
    if (p.openedRev > rev) continue;
    const closed = p.closedRev !== null && p.closedRev <= rev;
    if (closed && p.validTo !== null && p.validTo <= p.validFrom) continue; // re-dated away
    const e: ListEntry = { value: p.value };
    if (p.grp) e.group = p.grp;
    e.validFrom = p.validFrom;
    if (closed && p.validTo !== null) e.validTo = p.validTo;
    entries.push(e);
  }
  entries.sort((a, b) => cmp(a.value, b.value) || cmp(a.group ?? '', b.group ?? '') || (a.validFrom ?? 0) - (b.validFrom ?? 0));
  return { name, version: `${name}@${rev}`, entries };
}

/** True when some period of `value` covers `at` (half-open: validFrom ≤ at < validTo). */
export function memberAt(periods: readonly Period[], value: string, at: Epoch): boolean {
  return periods.some((p) => p.value === value && p.validFrom <= at && (p.validTo === null || at < p.validTo));
}
