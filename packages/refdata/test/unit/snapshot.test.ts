/** 003 T037: list snapshots at a revision, and membership at a time. */
import { describe, expect, it } from 'vitest';
import { memberAt, snapshotAt } from '../../src/snapshot.js';
import type { Period } from '../../src/types.js';

const p = (value: string, validFrom: number, validTo: number | null, openedRev: number, closedRev: number | null, grp = ''): Period => ({
  list: 'members',
  value,
  grp,
  validFrom,
  validTo,
  openedRev,
  closedRev,
  openedBy: 't',
  closedBy: closedRev === null ? null : 't',
});

const periods: Period[] = [
  p('G0ABC', 0, null, 1, null),
  p('G1XYZ', 0, 500, 1, 3),
  p('M7NEW', 300, null, 2, null),
  p('G2ZZZ', 400, 400, 2, 4), // re-dated away: zero length
  p('G3CLB', 0, null, 1, null, 'SWINDON'),
];

describe('snapshotAt', () => {
  it('includes periods opened by the revision and treats later closes as open', () => {
    expect(snapshotAt('members', periods, 1)).toEqual({
      name: 'members',
      version: 'members@1',
      entries: [
        { value: 'G0ABC', validFrom: 0 },
        { value: 'G1XYZ', validFrom: 0 },
        { value: 'G3CLB', group: 'SWINDON', validFrom: 0 },
      ],
    });
    expect(snapshotAt('members', periods, 3).entries).toEqual([
      { value: 'G0ABC', validFrom: 0 },
      { value: 'G1XYZ', validFrom: 0, validTo: 500 },
      { value: 'G2ZZZ', validFrom: 400 },
      { value: 'G3CLB', group: 'SWINDON', validFrom: 0 },
      { value: 'M7NEW', validFrom: 300 },
    ]);
  });

  it('drops zero-length periods once they are closed', () => {
    expect(snapshotAt('members', periods, 4).entries.map((e) => e.value)).not.toContain('G2ZZZ');
  });
});

describe('memberAt', () => {
  it('uses half-open intervals [validFrom, validTo)', () => {
    expect(memberAt(periods, 'G1XYZ', 499)).toBe(true);
    expect(memberAt(periods, 'G1XYZ', 500)).toBe(false);
    expect(memberAt(periods, 'M7NEW', 299)).toBe(false);
    expect(memberAt(periods, 'M7NEW', 300)).toBe(true);
    expect(memberAt(periods, 'G2ZZZ', 400)).toBe(false);
    expect(memberAt(periods, 'NOBODY', 1)).toBe(false);
  });
});
