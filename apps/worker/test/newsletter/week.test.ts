/** 031 T009: the newsletter's week and timetable (research R4, R6). */
import { describe, expect, it } from 'vitest';
import { issueMonday, mondayOfWeek, nextNewsletterRun, prepareAt, sendAt, weekOf, weekRange } from '../../src/newsletter/week.js';

const at = (iso: string) => Date.parse(iso) / 1000;
// Monday 1 March 2027 starts ISO week 2027-W09.
const MON = at('2027-03-01T00:00:00Z');

describe('the newsletter week', () => {
  it('prepares on Sunday at 20:00 and sends on the next Monday at 07:00 UTC', () => {
    expect(prepareAt(MON)).toBe(at('2027-03-07T20:00:00Z'));
    expect(sendAt(MON)).toBe(at('2027-03-08T07:00:00Z'));
  });

  it('the current issue is last week’s until Sunday 20:00, then this week’s', () => {
    expect(issueMonday(at('2027-03-03T12:00:00Z'))).toBe(MON - 7 * 86_400);
    expect(issueMonday(at('2027-03-07T19:59:59Z'))).toBe(MON - 7 * 86_400);
    expect(issueMonday(at('2027-03-07T20:00:00Z'))).toBe(MON);
    // Monday morning, before and after the send: still the week just ended.
    expect(issueMonday(at('2027-03-08T06:00:00Z'))).toBe(MON);
    expect(issueMonday(at('2027-03-08T07:30:00Z'))).toBe(MON);
  });

  it('names the week and its dates', () => {
    expect(weekOf(MON)).toBe('2027-W09');
    expect(weekRange(MON)).toEqual({ from: '2027-03-01', to: '2027-03-07' });
  });

  it('runs next at the earlier of the coming Sunday 20:00 and Monday 07:00', () => {
    expect(nextNewsletterRun(at('2027-03-03T12:00:00Z'))).toBe(at('2027-03-07T20:00:00Z'));
    expect(nextNewsletterRun(at('2027-03-07T20:00:00Z'))).toBe(at('2027-03-08T07:00:00Z'));
    expect(nextNewsletterRun(at('2027-03-08T07:00:00Z'))).toBe(at('2027-03-14T20:00:00Z'));
  });
});

describe('mondayOfWeek', () => {
  it('is the inverse of weekOf', () => {
    expect(mondayOfWeek('2027-W01')).toBe(Date.UTC(2027, 0, 4) / 1000);
    expect(mondayOfWeek('2026-W53')).toBe(Date.UTC(2026, 11, 28) / 1000);
    expect(mondayOfWeek('2027-W09')).toBe(Date.UTC(2027, 2, 1) / 1000);
    expect(mondayOfWeek('2027-W53')).toBeNull();
    expect(mondayOfWeek('2027-W00')).toBeNull();
    expect(mondayOfWeek('nope')).toBeNull();
  });
});
