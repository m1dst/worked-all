/** 003 T035: the membership sync planner (FR-014–FR-016, research R7, R8). */
import { describe, expect, it } from 'vitest';
import { applyPlan, planOverride, planSync } from '../../src/sync.js';
import type { OpenPeriod, Override } from '../../src/types.js';

const JUN_1 = Date.UTC(2027, 5, 1) / 1000;
const JUN_20 = Date.UTC(2027, 5, 20) / 1000;
const JUL_1 = Date.UTC(2027, 6, 1) / 1000;
let nextId = 100;
const open = (value: string, validFrom = 0, grp = ''): OpenPeriod => ({ id: nextId++, value, grp, validFrom });
const add = (value: string, effectiveFrom: number, id = 1): Override => ({ id, value, grp: '', action: 'add', effectiveFrom });
const remove = (value: string, effectiveFrom: number, id = 2): Override => ({ id, value, grp: '', action: 'remove', effectiveFrom });

describe('planSync', () => {
  it('opens every value from the start of history on the first sync', () => {
    const p = planSync({ open: [], overrides: [], sheet: ['G0ABC', 'M0XYZ'], now: JUN_20, firstSync: true, by: 'sync:1' });
    expect(p.open).toEqual([
      { value: 'G0ABC', grp: '', validFrom: 0, openedBy: 'sync:1' },
      { value: 'M0XYZ', grp: '', validFrom: 0, openedBy: 'sync:1' },
    ]);
    expect(p.counts).toEqual({ added: 2, removed: 0, unchanged: 0 });
    expect(p.held).toBeUndefined();
  });

  it('opens new values and closes missing ones at the sync time afterwards (scenario 4)', () => {
    const a = open('G1AAA');
    const p = planSync({
      open: [a, open('G2BBB'), open('G3CCC'), open('G4DDD'), open('G5EEE'), open('G6FFF')],
      overrides: [],
      sheet: ['G0ABC', 'G2BBB', 'G3CCC', 'G4DDD', 'G5EEE', 'G6FFF'],
      now: JUN_20,
      firstSync: false,
      by: 'sync:2',
    });
    expect(p.open).toEqual([{ value: 'G0ABC', grp: '', validFrom: JUN_20, openedBy: 'sync:2' }]);
    expect(p.close).toEqual([{ id: a.id, value: 'G1AAA', grp: '', at: JUN_20, closedBy: 'sync:2' }]);
    expect(p.counts).toEqual({ added: 1, removed: 1, unchanged: 5 });
  });

  it('honours an earlier joining date recorded by the organiser (scenario 4)', () => {
    const g = open('G0ABC', JUN_20);
    const p = planSync({ open: [g], overrides: [add('G0ABC', JUN_1, 7)], sheet: ['G0ABC'], now: JUL_1, firstSync: false, by: 'sync:3' });
    // The period is re-dated: closed (zero length) and reopened from 1 June, keeping history at earlier revisions.
    expect(p.close).toEqual([{ id: g.id, value: 'G0ABC', grp: '', at: JUN_20, closedBy: 'override:7' }]);
    expect(p.open).toEqual([{ value: 'G0ABC', grp: '', validFrom: JUN_1, openedBy: 'override:7' }]);
    expect(p.notes).toEqual([{ value: 'G0ABC', note: 'redundant-override', overrideId: 7 }]);
  });

  it('keeps a removed value removed while the sheet still lists it (scenario 5)', () => {
    const g = open('G9XYZ');
    const p = planSync({
      open: [g, open('G0ABC')],
      overrides: [remove('G9XYZ', JUN_1, 9)],
      sheet: ['G9XYZ', 'G0ABC'],
      now: JUN_20,
      firstSync: false,
      by: 'sync:4',
    });
    expect(p.close).toEqual([{ id: g.id, value: 'G9XYZ', grp: '', at: JUN_1, closedBy: 'override:9' }]);
    expect(p.open).toEqual([]);
    // Removals by override never count towards the hold.
    expect(p.held).toBeUndefined();
  });

  it('opens an organiser addition the sheet lacks from its effective date', () => {
    const p = planSync({ open: [open('G0ABC')], overrides: [add('M7NEW', JUN_1, 3)], sheet: ['G0ABC'], now: JUN_20, firstSync: false, by: 'sync:5' });
    expect(p.open).toEqual([{ value: 'M7NEW', grp: '', validFrom: JUN_1, openedBy: 'override:3' }]);
    expect(p.notes).toEqual([]);
  });

  it('holds a sync that would close more than 20% of open periods (scenario 6)', () => {
    const periods = ['A', 'B', 'C', 'D', 'E'].map((x) => open(`G0${x}AA`));
    const p = planSync({ open: periods, overrides: [], sheet: ['G0AAA', 'G0BAA', 'G0CAA'], now: JUN_20, firstSync: false, by: 'sync:6' });
    expect(p.held).toBe('too-many-removals');
    // Exactly 20% isn't more than a fifth.
    expect(
      planSync({ open: periods, overrides: [], sheet: ['G0AAA', 'G0BAA', 'G0CAA', 'G0DAA'], now: JUN_20, firstSync: false, by: 'sync:6' }).held,
    ).toBeUndefined();
  });

  it('holds an emptied sheet', () => {
    expect(planSync({ open: [open('G0ABC')], overrides: [], sheet: [], now: JUN_20, firstSync: false, by: 'sync:7' }).held).toBe('empty-sheet');
  });

  it('gives two periods to a value removed and re-added', () => {
    let periods: OpenPeriod[] = [open('G0ABC'), ...['A', 'B', 'C', 'D', 'E'].map((x) => open(`G1${x}AA`))];
    const sheetWithout = periods.slice(1).map((p) => p.value);
    const p1 = planSync({ open: periods, overrides: [], sheet: sheetWithout, now: JUN_1, firstSync: false, by: 'sync:8' });
    periods = applyPlan(periods, p1, () => nextId++);
    const p2 = planSync({ open: periods, overrides: [], sheet: [...sheetWithout, 'G0ABC'], now: JUN_20, firstSync: false, by: 'sync:9' });
    expect(p1.close.map((c) => [c.value, c.at])).toEqual([['G0ABC', JUN_1]]);
    expect(p2.open.map((o) => [o.value, o.validFrom])).toEqual([['G0ABC', JUN_20]]);
  });

  it('collapses duplicates and plans nothing for an unchanged sheet', () => {
    const p = planSync({ open: [open('G0ABC')], overrides: [], sheet: ['G0ABC', 'G0ABC'], now: JUN_20, firstSync: false, by: 'sync:10' });
    expect(p).toMatchObject({ open: [], close: [], counts: { added: 0, removed: 0, unchanged: 1 } });
  });

  it('handles groups: the same value in two groups is two keys', () => {
    const p = planSync({
      open: [open('G0ABC', 0, 'SWINDON')],
      overrides: [],
      sheet: [
        { value: 'G0ABC', group: 'SWINDON' },
        { value: 'G0ABC', group: 'ANDOVER' },
      ],
      now: JUN_20,
      firstSync: false,
      by: 'import:1',
    });
    expect(p.open).toEqual([{ value: 'G0ABC', grp: 'ANDOVER', validFrom: JUN_20, openedBy: 'import:1' }]);
    expect(p.close).toEqual([]);
  });
});

describe('planOverride', () => {
  it('applies an addition at once: opens from its date, or re-dates a later period', () => {
    expect(planOverride([], add('M7NEW', JUN_1, 4)).open).toEqual([{ value: 'M7NEW', grp: '', validFrom: JUN_1, openedBy: 'override:4' }]);
    const g = open('G0ABC', JUN_20);
    const p = planOverride([g], add('G0ABC', JUN_1, 5));
    expect(p.close).toEqual([{ id: g.id, value: 'G0ABC', grp: '', at: JUN_20, closedBy: 'override:5' }]);
    expect(p.open).toEqual([{ value: 'G0ABC', grp: '', validFrom: JUN_1, openedBy: 'override:5' }]);
    expect(planOverride([open('G0ABC', 0)], add('G0ABC', JUN_1, 6))).toMatchObject({ open: [], close: [] });
  });

  it('applies a removal at once from its date', () => {
    const g = open('G9XYZ');
    expect(planOverride([g], remove('G9XYZ', JUN_1, 8)).close).toEqual([{ id: g.id, value: 'G9XYZ', grp: '', at: JUN_1, closedBy: 'override:8' }]);
    expect(planOverride([], remove('G9XYZ', JUN_1, 8))).toMatchObject({ open: [], close: [] });
  });
});
