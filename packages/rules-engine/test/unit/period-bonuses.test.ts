/** 034 (research R6): the bonuses that can apply in a period, described as the rules page does. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { periodBonuses } from '../../src/rules-text/period-bonuses.js';
import type { Contest } from '../../src/schema/types.js';

const scrabble = JSON.parse(readFileSync(new URL('../../../../contests/presets/scrabble-2026.json', import.meta.url), 'utf8')) as Contest;

const seg = (id: string, title: string, start: string, end: string) => ({ id, title, start, end });
const base = (multipliers: NonNullable<Contest['points']['multipliers']>, stack = false): Contest =>
  ({
    ...scrabble,
    points: { value: 1, multipliers, stack },
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-03-01T00:00:00Z',
      uploadsCloseAt: '2027-03-01T00:00:00Z',
      segments: [seg('jan', 'January', '2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z'), seg('feb', 'February', '2027-02-01T00:00:00Z', '2027-03-01T00:00:00Z')],
    },
  }) as Contest;

describe('periodBonuses', () => {
  it('lists a month-limited bonus in its month only, with the month left off its name', () => {
    const c = base([{ when: { month: { eq: 1 }, weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'January: Friday at five' }]);
    expect(periodBonuses(c, 'jan')).toEqual([{ times: 3, label: 'Friday at five', when: expect.stringMatching(/Friday/) }]);
    expect(periodBonuses(c, 'feb')).toEqual([]);
  });

  it('lists a whole-contest bonus in every period', () => {
    const c = base([{ when: { hour: { eq: 9 } }, times: 2, label: 'Breakfast' }]);
    expect(periodBonuses(c, 'jan').map((b) => b.label)).toEqual(['Breakfast']);
    expect(periodBonuses(c, 'feb').map((b) => b.label)).toEqual(['Breakfast']);
  });

  it('ties a bonus to a period by each date condition on its own (Friday the 13th in a month without one)', () => {
    const c = base([{ when: { month: { eq: 2 }, day: { eq: 13 }, weekday: { eq: 'FRI' } }, times: 3, label: 'February: Friday the 13th' }]);
    expect(periodBonuses(c, 'feb')).toHaveLength(1);
    expect(periodBonuses(c, 'jan')).toEqual([]);
  });

  it('lists a date-only bonus only in periods that have such a day', () => {
    const c = base([{ when: { day: { eq: 30 } }, times: 2, label: 'The 30th' }]);
    expect(periodBonuses(c, 'jan')).toHaveLength(1);
    expect(periodBonuses(c, 'feb')).toEqual([]);
  });

  it('keeps a bonus whose "not" reads the time of day (it can apply on any day)', () => {
    const c = base([{ when: { not: { hour: { eq: 9 } } }, times: 2, label: 'Not breakfast' }]);
    expect(periodBonuses(c, 'feb')).toHaveLength(1);
  });

  it('sorts the largest first, then in the rules order', () => {
    const c = base([
      { when: { hour: { eq: 1 } }, times: 2, label: 'One' },
      { when: { hour: { eq: 2 } }, times: 3, label: 'Two' },
      { when: { hour: { eq: 3 } }, times: 2, label: 'Three' },
    ]);
    expect(periodBonuses(c, 'jan').map((b) => `${b.times} ${b.label}`)).toEqual(['3 Two', '2 One', '2 Three']);
  });

  it('gives the description alone when the name only repeats it', () => {
    const c = base([{ when: { month: { eq: 1 }, day: { eq: 15 } }, times: 3, label: 'January: The 15th' }]);
    const [b] = periodBonuses(c, 'jan');
    expect(b!.when).toBe('');
    expect(b!.label.toLowerCase()).toContain('15');
  });

  it('adds revealed secret rules, named and described as revealed', () => {
    const c = base([]);
    const revealed = [{ when: { hour: { eq: 23 } }, times: 3, label: 'Night owl', description: 'from 23:00 to 23:59 UTC' }];
    expect(periodBonuses(c, 'jan', revealed)).toEqual([{ times: 3, label: 'Night owl', when: 'from 23:00 to 23:59 UTC' }]);
  });

  it('uses a period’s own points when it has them', () => {
    const c = base([{ when: { hour: { eq: 9 } }, times: 2, label: 'Breakfast' }]);
    const own = {
      ...c,
      period: { ...c.period, segments: c.period.segments!.map((s) => (s.id === 'feb' ? { ...s, rules: { points: { value: 1 } } } : s)) },
    } as Contest;
    expect(periodBonuses(own, 'feb')).toEqual([]);
    expect(periodBonuses(own, 'jan')).toHaveLength(1);
  });

  it('is empty for an unknown period', () => {
    expect(periodBonuses(base([{ when: { hour: { eq: 9 } }, times: 2, label: 'B' }]), 'nope')).toEqual([]);
  });

  it('Scrabble 2026: 25 bonuses across its 11 months, each in its own month', () => {
    const segments = scrabble.period.segments!;
    const lists = segments.map((s) => periodBonuses(scrabble, s.id));
    expect(segments).toHaveLength(11);
    expect(lists.reduce((t, l) => t + l.length, 0)).toBe(25);
    expect(lists.every((l) => l.length > 0)).toBe(true);
    expect(lists[0]!.map((b) => b.times)).toEqual([3, 2]);
    for (const l of lists) for (const b of l) expect(b.label).not.toMatch(/^(January|February|March|April|May|June|July|August|September|October|November)\b:/);
  });
});
