/** 003 T036: the sync planner is idempotent, never overlaps periods, and history reconstructs exactly. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { snapshotAt, memberAt } from '../../src/snapshot.js';
import { applyPlan, keyOf, planSync } from '../../src/sync.js';
import type { OpenPeriod, Override, Period } from '../../src/types.js';

const CALLS = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE', 'G0FFF', 'M0GGG', 'M0HHH', 'M7III', '2E0JJJ'];
const sheetArb = fc.uniqueArray(fc.constantFrom(...CALLS), { minLength: 1 });
// Effective dates anywhere from the start of history to the current step (scaled per step below).
const overrideArb = fc.array(
  fc.record({ value: fc.constantFrom(...CALLS), action: fc.constantFrom<'add' | 'remove'>('add', 'remove'), effectiveFrom: fc.integer({ min: 0, max: 1000 }) }),
  { maxLength: 3 },
);
const stepsArb = fc.array(fc.tuple(sheetArb, overrideArb), { minLength: 1, maxLength: 6 });

/** Latest end of each key's closed, non-empty periods (what the store supplies). */
function closedUntil(periods: Period[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of periods)
    if (p.validTo !== null && p.validTo > p.validFrom) m.set(keyOf(p.value, p.grp), Math.max(m.get(keyOf(p.value, p.grp)) ?? -Infinity, p.validTo));
  return m;
}

/** Simulates syncs in memory: periods with revisions, as the D1 store keeps them. */
function simulate(steps: [string[], { value: string; action: 'add' | 'remove'; effectiveFrom: number }[]][]) {
  let periods: Period[] = [];
  let rev = 0;
  let id = 1;
  const states: { rev: number; members: Set<string>; at: number }[] = [];
  steps.forEach(([sheet, ovs], i) => {
    const now = 100 * (i + 1);
    // Overrides active at this step: last one per value wins (as the organiser would withdraw the old one).
    const byValue = new Map<string, Override>();
    ovs.forEach((o, k) =>
      byValue.set(o.value, { id: 1000 * (i + 1) + k, value: o.value, grp: '', action: o.action, effectiveFrom: Math.round((o.effectiveFrom / 1000) * now) }),
    );
    const overrides = [...byValue.values()];
    const openP: OpenPeriod[] = periods.filter((p) => p.validTo === null).map((p) => ({ id: p.id!, value: p.value, grp: p.grp, validFrom: p.validFrom }));
    const plan = planSync({ open: openP, overrides, sheet, now, firstSync: i === 0, by: `sync:${i}`, holdAbove: 1, closedUntil: closedUntil(periods) });
    if (plan.open.length + plan.close.length > 0) {
      rev++;
      for (const c of plan.close) {
        const p = periods.find((x) => x.id === c.id)!;
        p.validTo = Math.max(c.at, p.validFrom);
        p.closedRev = rev;
        p.closedBy = c.closedBy;
      }
      for (const o of plan.open)
        periods.push({
          id: id++,
          list: 'members',
          value: o.value,
          grp: o.grp,
          validFrom: o.validFrom,
          validTo: null,
          openedRev: rev,
          closedRev: null,
          openedBy: o.openedBy,
          closedBy: null,
        });
    }
    // Idempotence: planning again against the new state changes nothing.
    const again = planSync({
      open: periods.filter((p) => p.validTo === null).map((p) => ({ id: p.id!, value: p.value, grp: p.grp, validFrom: p.validFrom })),
      overrides,
      sheet,
      now,
      firstSync: false,
      by: 'again',
      holdAbove: 1,
      closedUntil: closedUntil(periods),
    });
    expect(again.open).toEqual([]);
    expect(again.close).toEqual([]);
    states.push({
      rev,
      members: new Set(
        periods
          .filter((p) => p.validTo === null || p.validTo > now)
          .filter((p) => p.validFrom <= now)
          .map((p) => p.value),
      ),
      at: now,
    });
    periods = periods.map((p) => ({ ...p }));
  });
  return { periods, states };
}

describe('planSync (property)', () => {
  it('is idempotent, keeps periods disjoint per value, and every past revision reconstructs', () => {
    fc.assert(
      fc.property(stepsArb, (steps) => {
        const { periods, states } = simulate(steps);
        // Disjoint: no two periods of one value overlap.
        for (const v of CALLS) {
          const ps = periods.filter((p) => p.value === v && (p.validTo === null || p.validTo > p.validFrom)).sort((a, b) => a.validFrom - b.validFrom);
          for (let i = 1; i < ps.length; i++) expect(ps[i - 1]!.validTo ?? Infinity).toBeLessThanOrEqual(ps[i]!.validFrom);
        }
        // History: the snapshot at each recorded revision gives the membership seen at that time.
        for (const s of states) {
          const snap = snapshotAt('members', periods, s.rev);
          const members = new Set(snap.entries.filter((e) => (e.validFrom ?? 0) <= s.at && (e.validTo === undefined || e.validTo > s.at)).map((e) => e.value));
          expect([...members].sort()).toEqual([...s.members].sort());
        }
        // memberAt agrees with the latest snapshot.
        const last = snapshotAt('members', periods, states.at(-1)!.rev);
        for (const v of CALLS) {
          const at = states.at(-1)!.at;
          const inSnap = last.entries.some((e) => e.value === v && (e.validFrom ?? 0) <= at && (e.validTo === undefined || e.validTo > at));
          expect(memberAt(periods, v, at)).toBe(inSnap);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('applyPlan matches the store’s semantics (open, then close by id)', () => {
    const start: OpenPeriod[] = [{ id: 1, value: 'G0AAA', grp: '', validFrom: 0 }];
    const plan = planSync({ open: start, overrides: [], sheet: ['G0BBB'], now: 10, firstSync: false, by: 's', holdAbove: 1 });
    expect(applyPlan(start, plan, () => 2)).toEqual([{ id: 2, value: 'G0BBB', grp: '', validFrom: 10 }]);
  });
});
