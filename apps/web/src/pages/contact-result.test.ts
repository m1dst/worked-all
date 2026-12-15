/** A contact's short result on "Your contacts" (owner, 2026-12-14). */
import { describe, expect, it } from 'vitest';
import { contactResult, type Explanation } from './contact-result.js';

const when = (at: number) => `T${at}`;
const months = ['jan', 'feb', 'mar'].map((id) => ({ id, title: id.toUpperCase() }));
const boards = [{ id: 'year', title: 'The year' }, ...months];
const label = 'II2WWA · 2026-01-14 · 21 · 30 · 40m · FT8';
const counts = (board: string): Explanation => ({
  board,
  outcome: 'counted',
  code: 'COUNTED',
  message: `Counts: ${label}, 13 points: I 1 + I 1 + 2 2 + W 4 + W 4 + A 1 = 13.`,
  credit: { label, points: 13 },
});
const outside = (board: string): Explanation => ({
  board,
  outcome: 'not-counted',
  code: 'OUTSIDE_PERIOD',
  message: `Made on 14 January 2026 at 21:30 UTC, outside ${board.toUpperCase()}.`,
});

describe('contactResult', () => {
  it('a counted contact: its points, the same line once with its tables, no other periods, no repeated contact', () => {
    const r = contactResult([outside('mar'), counts('jan'), outside('feb'), counts('year')], boards, when, 'II2WWA');
    expect(r).toEqual({
      counted: true,
      points: 13,
      reason: null,
      lines: ['The year, JAN. Counted: 13 points: I 1 + I 1 + 2 2 + W 4 + W 4 + A 1 = 13.'],
      letters: null,
    });
  });

  it('a letter-scored contact: tiles and a badge instead of the letter sum (owner, 2026-12-14)', () => {
    const tiled = (board: string): Explanation => ({ ...counts(board), credit: { label, points: 39, letters: { times: 3, bonus: 'Friday at five' } } });
    const r = contactResult([outside('mar'), tiled('jan'), tiled('year')], boards, when, 'II2WWA');
    expect(r).toEqual({ counted: true, points: 39, reason: null, lines: [], letters: { times: 3, bonus: 'Friday at five' } });
    // Lines that aren't the letter sum stay.
    const other = contactResult(
      [tiled('year'), { ...outside('jan'), code: 'BAND_NOT_ALLOWED', message: 'A band that does not count.' }],
      boards,
      when,
      'II2WWA',
    );
    expect(other.lines).toEqual(['JAN. Not counted: A band that does not count.']);
  });

  it('already counted: names the earlier contact', () => {
    const r = contactResult(
      [
        {
          board: 'year',
          outcome: 'not-counted',
          code: 'ALREADY_CREDITED',
          message: `Already credited: ${label} was first worked with II2WWA on 3 Jan.`,
          supersededBy: { call: 'II2WWA', qsoAt: 7 },
        },
        outside('feb'),
      ],
      boards,
      when,
      'II2WWA',
    );
    expect(r).toMatchObject({ counted: false, points: null, reason: 'Already counted with II2WWA on T7.' });
    expect(r.lines).toEqual(['The year. Not counted: Already counted with II2WWA on T7.']);
  });

  it('outside every period: one reason, not one per period', () => {
    const r = contactResult([outside('year'), outside('jan'), outside('feb')], boards, when, 'II2WWA');
    expect(r).toMatchObject({ counted: false, reason: 'Made on 14 January 2026 at 21:30 UTC, outside YEAR.' });
    expect(r.lines).toHaveLength(1);
  });

  it('one table: lines without table names, the label kept when it says what the contact counted as', () => {
    const r = contactResult(
      [
        {
          board: 'overall',
          outcome: 'counted',
          code: 'COUNTED',
          message: 'Counts: Germany, 20m · CW, 1 point.',
          credit: { label: 'Germany, 20m · CW', points: 1 },
        },
      ],
      [{ id: 'overall', title: 'Overall' }],
      when,
      'DL1ABC',
    );
    expect(r).toMatchObject({ counted: true, points: 1, lines: ['Counted: Germany, 20m · CW, 1 point.'] });
  });
});
