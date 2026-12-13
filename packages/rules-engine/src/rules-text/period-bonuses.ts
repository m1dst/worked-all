/**
 * 034 (research R6): the bonuses that can apply in a period, for the introduction above its table.
 * A multiplier is listed when the rules tie it to the period: each of its date conditions can hold
 * on some UTC day of it; the time of day and the contact's own fields don't tie it to any period.
 * Described as the rules page's month table does (the period's name left off, the description
 * alone when the name only repeats it). Pure, and needs no compiled contest.
 */
import type { Contest, Multiplier, Predicate, Segment } from '../schema/types.js';
import { timeTest } from '../secrets/minutes.js';
import { isRecord } from '../validate/issues.js';
import { describePredicate } from './describe.js';
import { capitalise, squash } from './phrases.js';

export interface PeriodBonus {
  times: number;
  /** The bonus's name, without the period's name at its start. */
  label: string;
  /** When it applies, in words; empty when the name already says it. */
  when: string;
}

/** A revealed secret rule (023), named and described as revealed. */
export interface RevealedRule {
  when: Predicate;
  times: number;
  label: string;
  description: string;
}

/** Fields whose value is the same all day long: testing one moment of each day is exact. */
const DATE_FIELDS = new Set(['date', 'month', 'day', 'weekday', 'nthWeekdayOfMonth', 'dayFromMonthEnd', 'year', 'week']);
const DAY = 86_400;

/** The noon of each UTC day the segment touches. */
function daysOf(seg: Segment): number[] {
  const start = Date.parse(seg.start) / 1000;
  const end = Date.parse(seg.end) / 1000;
  const out: number[] = [];
  for (let d = Math.floor(start / DAY) * DAY; d < end; d += DAY) out.push(d + DAY / 2);
  return out;
}

/**
 * Whether the rules tie `when` to the period: each date condition can hold on some day of it, each
 * judged on its own. So "Friday the 13th" belongs to a September with no Friday the 13th, as the
 * rules say, and "month = 3" never to January. Time-of-day and contact fields don't tie it.
 */
function belongs(when: unknown, days: readonly number[]): boolean {
  if (!isRecord(when)) return true;
  if (Array.isArray(when.all)) return (when.all as unknown[]).every((p) => belongs(p, days));
  if (Array.isArray(when.any)) return (when.any as unknown[]).some((p) => belongs(p, days));
  if (isRecord(when.not)) {
    // Negating is exact only when the inner condition reads nothing but the date.
    const inner = Object.keys(when.not).every((k) => DATE_FIELDS.has(k)) ? timeTest(when.not) : null;
    return inner ? days.some((d) => !inner(d)) : true;
  }
  return Object.entries(when).every(([field, cond]) => {
    if (!DATE_FIELDS.has(field)) return true;
    const test = timeTest({ [field]: cond });
    return test ? days.some((d) => test(d)) : true;
  });
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function describe(m: Multiplier, seg: Segment): PeriodBonus {
  const rest = { ...(m.when as Record<string, unknown>) };
  // The table is the period's own: a plain "month = N" says nothing more there.
  const month = rest.month as { eq?: unknown } | undefined;
  if (isRecord(month) && Object.keys(month).length === 1 && typeof month.eq === 'number') delete rest.month;
  const when = Object.keys(rest).length ? describePredicate(rest) : '';
  const label = m.label.replace(new RegExp(`^${escape(seg.title)}(\\s*:\\s*|$)`, 'i'), '').trim();
  if (!label) return { times: m.times, label: capitalise(when || 'any time'), when: '' };
  if (when && squash(when).includes(squash(label))) return { times: m.times, label: capitalise(when), when: '' };
  return { times: m.times, label, when };
}

/** The period's bonuses, largest first, then in the rules' order; `revealed` adds 023 rules revealed for it. */
export function periodBonuses(contest: Contest, segmentId: string, revealed: readonly RevealedRule[] = []): PeriodBonus[] {
  const seg = contest.period.segments?.find((s) => s.id === segmentId);
  if (!seg) return [];
  const points = seg.rules?.points ?? contest.points;
  const days = daysOf(seg);
  const shown = (points?.multipliers ?? []).filter((m) => !m.secret && belongs(m.when, days)).map((m) => describe(m, seg));
  const secret = revealed
    .filter((r) => belongs(r.when, days))
    .map((r) => ({ times: r.times, label: r.label.replace(new RegExp(`^${escape(seg.title)}\\s*:\\s*`, 'i'), '').trim(), when: r.description }));
  return [...shown, ...secret]
    .map((b, i) => ({ b, i }))
    .sort((x, y) => y.b.times - x.b.times || x.i - y.i)
    .map(({ b }) => b);
}
