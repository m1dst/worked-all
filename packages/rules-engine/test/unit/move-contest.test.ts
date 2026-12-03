/** 010 T003: moving a rules document by whole years (shared by 008's `contest new` and the playground). */
import { describe, expect, it } from 'vitest';
import { MoveError, moveContest, moveDate } from '../../src/index.js';

const doc = {
  id: 'club-2027',
  title: 'Club Challenge 2027',
  period: {
    start: '2027-01-01T00:00:00Z',
    end: '2027-12-01T00:00:00Z',
    uploadsCloseAt: '2027-12-05T00:00:00Z',
    segments: [{ id: 's1', start: '2027-01-01T00:00:00Z', end: '2027-02-29T00:00:00Z' }],
  },
  text: { aim: 'Our 2027 challenge.' },
};

describe('moveDate', () => {
  it('moves ISO date-times by years and clamps 29 February', () => {
    expect(moveDate('2028-02-29T00:00:00Z', 1)).toEqual({ text: '2029-02-28T00:00:00Z', clamped: true });
    expect(moveDate('2028-02-29T00:00:00Z', 4)).toEqual({ text: '2032-02-29T00:00:00Z', clamped: false });
    expect(moveDate('2027-06-01T12:30Z', -2).text).toBe('2025-06-01T12:30Z');
    expect(moveDate('not a date 2028', 1).text).toBe('not a date 2028');
  });
});

describe('moveContest', () => {
  it('moves every date, sets the id and moves the year in the title', () => {
    const m = moveContest(doc, { id: 'club-2028' });
    expect(m.fromYear).toBe(2027);
    expect(m.toYear).toBe(2028);
    expect(m.doc.id).toBe('club-2028');
    expect(m.doc.title).toBe('Club Challenge 2028');
    expect((m.doc.period as typeof doc.period).end).toBe('2028-12-01T00:00:00Z');
    expect(m.notes).toEqual([expect.stringMatching(/text\.\*\) mentions 2027/)]);
  });
  it('can move backwards, to a given year and title, without touching the source', () => {
    const m = moveContest(doc, { id: 'club-2025', year: 2025, title: 'Trial' });
    expect((m.doc.period as typeof doc.period).start).toBe('2025-01-01T00:00:00Z');
    expect(m.doc.title).toBe('Trial');
    expect(doc.period.start).toBe('2027-01-01T00:00:00Z');
  });
  it('notes a title without a year, and refuses a document without period.start', () => {
    expect(moveContest({ ...doc, title: 'Club Challenge' }, { id: 'x' }).notes).toContainEqual(expect.stringMatching(/has no year to move/));
    expect(() => moveContest({ id: 'x' }, { id: 'y' })).toThrow(MoveError);
  });
});
