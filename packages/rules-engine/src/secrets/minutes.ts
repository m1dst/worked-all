/**
 * 023: conditions that read only the contact's time, tested minute by minute with the registry's
 * own fields and operators (no reference data needed). Used to warn about a secret rule that matches
 * every minute of its period, and by the bonus draw for coverage (ADR-0025).
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import type { FieldContext, OperatorEnv } from '../registry/registry.js';
import { isRecord } from '../validate/issues.js';

const ENV = { ref: {}, inListAt: () => false, hasList: () => false } as unknown as OperatorEnv;
type TimeTest = (t: number) => boolean;

const WEEKDAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
/**
 * The common time fields from one Date per minute (the same formulas as registry/fields.ts; the
 * bonus-pool test checks every candidate against the engine). Others fall back to the registry.
 */
const FAST: Record<string, (d: Date) => string | number> = {
  month: (d) => d.getUTCMonth() + 1,
  day: (d) => d.getUTCDate(),
  weekday: (d) => WEEKDAY_CODES[d.getUTCDay()]!,
  hour: (d) => d.getUTCHours(),
  minute: (d) => d.getUTCMinutes(),
  nthWeekdayOfMonth: (d) => Math.ceil(d.getUTCDate() / 7),
  dayFromMonthEnd: (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() - d.getUTCDate() + 1,
};
let memo: { t: number; d: Date } = { t: Number.NaN, d: new Date(0) };
const dateAt = (t: number) => (memo.t === t ? memo.d : (memo = { t, d: new Date(t * 1000) }).d);

/** A test of `when` on a UTC epoch (seconds), or null when it reads anything but the time. */
export function timeTest(when: unknown): TimeTest | null {
  if (!isRecord(when)) return null;
  if (Array.isArray(when.all) || Array.isArray(when.any)) {
    const parts = ((when.all ?? when.any) as unknown[]).map(timeTest);
    if (parts.some((x) => x === null)) return null;
    const tests = parts as TimeTest[];
    return Array.isArray(when.all) ? (t) => tests.every((f) => f(t)) : (t) => tests.some((f) => f(t));
  }
  if (isRecord(when.not)) {
    const inner = timeTest(when.not);
    return inner ? (t) => !inner(t) : null;
  }
  const tests: TimeTest[] = [];
  for (const [field, cond] of Object.entries(when)) {
    const f = FIELDS[field];
    if (!f || f.group !== 'time' || field === 'segment' || !isRecord(cond)) return null;
    for (const [opName, operand] of Object.entries(cond)) {
      const op = OPERATORS[opName];
      if (!op) return null;
      const test = op.compile(operand, ENV);
      const fast = FAST[field];
      tests.push(fast ? (t) => test(fast(dateAt(t)), t) : (t) => test(f.derive({ eq: { qso: { qsoAt: t } } } as unknown as FieldContext) as never, t));
    }
  }
  return (t) => tests.every((f) => f(t));
}

/** How many of the minutes in [start, end) a time-only condition matches, or null if it isn't time-only. */
export function minutesMatched(when: unknown, start: number, end: number): { matched: number; total: number } | null {
  const test = timeTest(when);
  if (!test) return null;
  let matched = 0;
  let total = 0;
  for (let t = start; t < end; t += 60, total++) if (test(t)) matched++;
  return { matched, total };
}

/**
 * Whether a time-only condition matches some, but not all, of the minutes in [start, end): it stops
 * as soon as it has seen one of each. Null when the condition isn't time-only.
 */
export function matchesSomeNotAll(when: unknown, start: number, end: number): boolean | null {
  const test = timeTest(when);
  if (!test) return null;
  let hit = false;
  let miss = false;
  for (let t = start; t < end && !(hit && miss); t += 60) {
    if (test(t)) hit = true;
    else miss = true;
  }
  return hit && miss;
}
