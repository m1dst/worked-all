/**
 * 023 (ADR-0025): the pool of bonus rule templates the draw chooses from. Each template expands into
 * a finite list of candidates: a condition from the closed vocabulary, a short label and a plain
 * description for the reveal. A contest file only ever holds the expanded condition. Changing the
 * pool (a template, a description) bumps BONUS_POOL_VERSION.
 */
import type { Predicate } from '../schema/types.js';

export const BONUS_POOL_VERSION = 1;

export type TemplateKind =
  | 'fixedMinute'
  | 'fixedMinuteOnWeekday'
  | 'wholeHour'
  | 'hourOnWeekday'
  | 'dayOfMonth'
  | 'nthWeekday'
  | 'lastDayOfMonth'
  | 'friday13'
  | 'minuteSet'
  | 'minuteDivisible'
  | 'themedDate'
  | 'bandOrMode';

/** One concrete rule the draw may choose. `template` is unique across the pool. */
export interface BonusCandidate {
  template: string;
  kind: TemplateKind;
  when: Predicate;
  label: string;
  description: string;
  /** True when how often it matches depends on what entrants work (a band or mode), not the clock. */
  activityDependent: boolean;
}

export interface BonusTemplate {
  kind: TemplateKind;
  /** What the template does, for `contest bonuses pool`. */
  summary: string;
  candidates: readonly BonusCandidate[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (h: number, m: number) => `${pad(h)}:${pad(m)}`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const joinAnd = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

const WEEKDAYS: readonly [code: string, name: string][] = [
  ['MON', 'Monday'],
  ['TUE', 'Tuesday'],
  ['WED', 'Wednesday'],
  ['THU', 'Thursday'],
  ['FRI', 'Friday'],
  ['SAT', 'Saturday'],
  ['SUN', 'Sunday'],
];
/** Memorable times of day. */
const TIMES: readonly [number, number][] = [
  [0, 0],
  [7, 7],
  [8, 8],
  [9, 0],
  [11, 11],
  [12, 0],
  [12, 34],
  [13, 37],
  [17, 0],
  [18, 18],
  [20, 20],
  [21, 21],
  [22, 22],
  [23, 59],
];
const NTH = ['first', 'second', 'third', 'fourth'];
const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59];
const MINUTE_SETS: readonly [id: string, minutes: number[], label: string][] = [
  ['3-7-11', [3, 7, 11], 'Minutes 3, 7 and 11'],
  ['1-2-3', [1, 2, 3], 'Minutes 1, 2 and 3'],
  ['quarters', [15, 30, 45], 'Quarter past, half past and quarter to'],
  ['elevens', [11, 22, 33, 44, 55], 'Minutes 11, 22, 33, 44 and 55'],
  ['primes', PRIMES, 'Prime minutes'],
];
const THEMED: readonly [id: string, month: number, day: number, name: string, date: string][] = [
  ['new-year', 1, 1, "New Year's Day", '1 January'],
  ['valentine', 2, 14, "Valentine's Day", '14 February'],
  ['leap-day', 2, 29, 'Leap Day', '29 February'],
  ['pi-day', 3, 14, 'Pi Day', '14 March'],
  ['longest-day', 6, 21, 'The longest day', '21 June'],
  ['halloween', 10, 31, 'Halloween', '31 October'],
  ['bonfire-night', 11, 5, 'Bonfire Night', '5 November'],
  ['christmas-eve', 12, 24, 'Christmas Eve', '24 December'],
];
const BANDS = ['160m', '60m', '6m', '4m', '2m', '70cm'];

const time = (kind: TemplateKind, template: string, when: Predicate, label: string, description: string): BonusCandidate => ({
  template,
  kind,
  when,
  label,
  description,
  activityDependent: false,
});

export const BONUS_POOL: readonly BonusTemplate[] = [
  {
    kind: 'fixedMinute',
    summary: 'one memorable minute, every day',
    candidates: TIMES.map(([h, m]) =>
      time('fixedMinute', `fixedMinute:${hhmm(h, m)}`, { hour: { eq: h }, minute: { eq: m } }, hhmm(h, m), `${hhmm(h, m)} UTC, every day`),
    ),
  },
  {
    kind: 'fixedMinuteOnWeekday',
    summary: 'one memorable minute on one day of the week',
    candidates: WEEKDAYS.flatMap(([code, name]) =>
      TIMES.map(([h, m]) =>
        time(
          'fixedMinuteOnWeekday',
          `fixedMinuteOnWeekday:${code}:${hhmm(h, m)}`,
          { weekday: { eq: code }, hour: { eq: h }, minute: { eq: m } },
          `${name} at ${hhmm(h, m)}`,
          `${name}s at ${hhmm(h, m)} UTC`,
        ),
      ),
    ),
  },
  {
    kind: 'wholeHour',
    summary: 'one hour, every day',
    candidates: Array.from({ length: 24 }, (_, h) =>
      time('wholeHour', `wholeHour:${pad(h)}`, { hour: { eq: h } }, `The ${hhmm(h, 0)} hour`, `${hhmm(h, 0)} to ${hhmm(h, 59)} UTC, every day`),
    ),
  },
  {
    kind: 'hourOnWeekday',
    summary: 'one hour on one day of the week',
    candidates: WEEKDAYS.flatMap(([code, name]) =>
      Array.from({ length: 24 }, (_, h) =>
        time(
          'hourOnWeekday',
          `hourOnWeekday:${code}:${pad(h)}`,
          { weekday: { eq: code }, hour: { eq: h } },
          `${name} at ${hhmm(h, 0)}`,
          `${name}s from ${hhmm(h, 0)} to ${hhmm(h, 59)} UTC`,
        ),
      ),
    ),
  },
  {
    kind: 'dayOfMonth',
    summary: 'one day of the month',
    candidates: Array.from({ length: 31 }, (_, i) =>
      time('dayOfMonth', `dayOfMonth:${i + 1}`, { day: { eq: i + 1 } }, `The ${ordinal(i + 1)}`, `the ${ordinal(i + 1)}, all day`),
    ),
  },
  {
    kind: 'nthWeekday',
    summary: 'the first, second, third or fourth of a weekday in the month',
    candidates: NTH.flatMap((nth, n) =>
      WEEKDAYS.map(([code, name]) =>
        time(
          'nthWeekday',
          `nthWeekday:${n + 1}:${code}`,
          { weekday: { eq: code }, nthWeekdayOfMonth: { eq: n + 1 } },
          `The ${nth} ${name}`,
          `the ${nth} ${name} of the month, all day`,
        ),
      ),
    ),
  },
  {
    kind: 'lastDayOfMonth',
    summary: 'the last day of the month',
    candidates: [time('lastDayOfMonth', 'lastDayOfMonth', { dayFromMonthEnd: { eq: 1 } }, 'The last day', 'the last day of the month, all day')],
  },
  {
    kind: 'friday13',
    summary: 'Friday the 13th (only in a month that has one)',
    candidates: [time('friday13', 'friday13', { weekday: { eq: 'FRI' }, day: { eq: 13 } }, 'Friday the 13th', 'Friday the 13th, all day')],
  },
  {
    kind: 'minuteSet',
    summary: 'some minutes of every hour',
    candidates: MINUTE_SETS.map(([id, minutes, label]) =>
      time(
        'minuteSet',
        `minuteSet:${id}`,
        { minute: { in: minutes } },
        label,
        id === 'primes' ? 'any prime minute of the hour (2, 3, 5, 7, 11 … 59)' : `minutes ${joinAnd(minutes.map(String))} of every hour`,
      ),
    ),
  },
  {
    kind: 'minuteDivisible',
    summary: 'minutes divisible by a number',
    candidates: [7, 11, 13, 17].map((n) =>
      time(
        'minuteDivisible',
        `minuteDivisible:${n}`,
        { minute: { mod: [n, 0] } },
        `Minutes divisible by ${n}`,
        `any minute divisible by ${n} (${Array.from({ length: Math.ceil(60 / n) }, (_, k) => `:${pad(k * n)}`).join(', ')})`,
      ),
    ),
  },
  {
    kind: 'themedDate',
    summary: 'a day with a name (only in its month)',
    candidates: THEMED.map(([id, month, day, name, date]) =>
      time('themedDate', `themedDate:${id}`, { month: { eq: month }, day: { eq: day } }, name, `${name} (${date}), all day`),
    ),
  },
  {
    kind: 'bandOrMode',
    summary: 'contacts on a band, or in a mode group (how often depends on what entrants work)',
    candidates: [
      ...BANDS.map((b): BonusCandidate => ({
        template: `bandOrMode:${b}`,
        kind: 'bandOrMode',
        when: { band: { eq: b } },
        label: `Contacts on ${b}`,
        description: `contacts on ${b}`,
        activityDependent: true,
      })),
      {
        template: 'bandOrMode:CW',
        kind: 'bandOrMode',
        when: { modeGroup: { eq: 'CW' } },
        label: 'CW contacts',
        description: 'contacts made by CW',
        activityDependent: true,
      },
      {
        template: 'bandOrMode:DATA',
        kind: 'bandOrMode',
        when: { modeGroup: { eq: 'DATA' } },
        label: 'Data contacts',
        description: 'contacts made in a data mode (FT8, RTTY and so on)',
        activityDependent: true,
      },
    ],
  },
];
