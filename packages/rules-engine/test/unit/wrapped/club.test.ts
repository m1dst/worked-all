/** 029 T024 (research R8, FR-016): the club comparisons and the club card. */
import { describe, expect, it } from 'vitest';
import { CLUB_MIN_MEMBERS, clubContext, clubYear, percentileOf } from '../../../src/index.js';
import { other } from './helpers.js';

/** A month array with `n` contacts in month `i` (0-based). */
const inMonth = (i: number, n: number) => Object.assign(new Array<number>(12).fill(0), { [i]: n });

describe('"More than N% of the club"', () => {
  it('needs at least 5 members compared', () => {
    expect(percentileOf(100, [1, 2, 3, 100])).toBeUndefined();
    expect(percentileOf(100, [1, 2, 3, 4, 100])).toBe(80);
  });

  it('is floored to 10s and shown only from 10 to 90', () => {
    const ten = Array.from({ length: 10 }, (_, i) => i + 1); // 1..10
    expect(percentileOf(1, ten)).toBeUndefined(); // 0%
    expect(percentileOf(2, ten)).toBe(10);
    expect(percentileOf(10, ten)).toBe(90);
    expect(percentileOf(11, ten)).toBeUndefined(); // 100%: would single the member out
    const seven = [1, 2, 3, 4, 5, 6, 7];
    expect(percentileOf(5, seven)).toBe(50); // 4 of 7 below = 57% → 50
  });
});

describe('the club context', () => {
  it("leaves out members who chose 'none' and members with no contacts", () => {
    const ctx = clubContext([other(1, 10, ['F']), other(2, 20, ['F', 'JA'], 'none'), other(3, 0, ['JA']), other(4, 30, ['JA'], 'private')], new Set());
    expect(ctx.counts).toEqual([10, 30]);
    expect(ctx.entityMembers).toEqual(
      new Map([
        ['F', 1],
        ['JA', 1],
      ]),
    );
  });
});

describe('the club card', () => {
  it(`isn't made with fewer than ${CLUB_MIN_MEMBERS} members taking part`, () => {
    expect(clubYear([other(1, 10), other(2, 10), other(3, 10, [], 'none')])).toBeNull();
    expect(clubYear([other(1, 10), other(2, 10), other(3, 10, [], 'private')])).not.toBeNull();
  });

  it('adds up the members taking part, and links only public members', () => {
    const a = { ...other(1, 10), months: inMonth(2, 10) };
    a.bands = new Map([['20m', 10]]);
    a.modes.cw = 10;
    a.points = [['F', 46, 2]];
    const b = { ...other(2, 5, [], 'private'), months: inMonth(5, 5) };
    b.bands = new Map([
      ['40m', 4],
      ['20m', 1],
    ]);
    b.modes.phone = 5;
    b.points = [
      ['F', 46, 2],
      ['JA', 36, 138],
    ];
    const c = { ...other(3, 7), months: inMonth(5, 7) };
    c.bands = new Map([['2m', 7]]);
    c.modes.digital = 7;
    const none = { ...other(4, 99, [], 'none'), months: inMonth(0, 99) };
    expect(clubYear([a, b, c, none])).toEqual({
      v: 1,
      members: 3,
      contacts: 22,
      countries: 2,
      points: [
        ['F', 46, 2],
        ['JA', 36, 138],
      ],
      topMonth: 6, // June: 12, March: 10 (January's 99 belong to a member who chose none)
      bands: [
        ['40m', 4],
        ['20m', 11],
        ['2m', 7],
      ],
      modes: { cw: 10, phone: 5, digital: 7, other: 0 },
      publicMembers: ['G4XA', 'G4XC'],
    });
  });
});
