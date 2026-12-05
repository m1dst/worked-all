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
      tests.push((t) => test(f.derive({ eq: { qso: { qsoAt: t } } } as unknown as FieldContext) as never, t));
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
