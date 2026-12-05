/**
 * Conditions in English (FR-061, spec US3 AS2). Uses the same registry descriptions as everything
 * else, plus natural phrasing for time conditions ("on a Friday between 17:00 and 17:59 UTC").
 */
import type { CompiledContest } from '../compile/compile.js';
import { DEFAULT_DIMENSIONS, groupLabel } from '../registry/dimensions.js';
import { CUSTOM_PREFIX, FIELDS, REFERENCE_NAMES } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { isRecord, own } from '../validate/issues.js';
import { lowerFirst, MONTHS, ordinal, PROPAGATION, WEEKDAY_NAMES } from './phrases.js';

const pad = (n: unknown) => String(n).padStart(2, '0');

/** "the band", "the mode group", "your county" … */
export function subjectOf(field: string, cc?: CompiledContest): string {
  const f = own(FIELDS, field);
  if (f) return f.label;
  const dim = cc ? own(cc.dimensions, field) : own(DEFAULT_DIMENSIONS, field);
  if (dim) return `the ${dim.label}`;
  if (field.startsWith(CUSTOM_PREFIX)) {
    const id = field.slice(CUSTOM_PREFIX.length);
    const custom = cc?.contest.customFields?.find((c) => c.id === id);
    return `the ${custom ? lowerFirst(custom.label) : id}`;
  }
  return field;
}

/** 016: a member of a `firstOf` dimension, without its article: "park reference (POTA_REF)", "state or province". */
export function memberPhrase(field: string, cc?: CompiledContest): string {
  return own(REFERENCE_NAMES, field) ?? subjectOf(field, cc).replace(/^the /, '');
}

/** 016: the members of a `firstOf` dimension, in order, or null when `name` isn't one. */
export function firstOfMembers(name: string, cc: CompiledContest): string[] | null {
  return own(cc.dimensions, name)?.firstOf ?? null;
}

const NTH = ['first', 'second', 'third', 'fourth', 'fifth'];

function timePhrase(conds: Record<string, Record<string, unknown>>): { phrase: string; used: Set<string> } {
  const used = new Set<string>();
  const eqOf = (f: string) => {
    const c = conds[f];
    return isRecord(c) && Object.keys(c).length === 1 && Object.hasOwn(c, 'eq') ? c.eq : undefined;
  };
  const parts: string[] = [];
  const month = eqOf('month');
  if (typeof month === 'number' && month >= 1 && month <= 12) {
    parts.push(`in ${MONTHS[month - 1]}`);
    used.add('month');
  }
  const date = eqOf('date');
  if (typeof date === 'string') {
    const [y, m, d] = date.split('-').map(Number);
    if (y && m && d) {
      parts.push(`on ${d} ${MONTHS[m - 1]} ${y}`);
      used.add('date');
    }
  }
  const weekday = eqOf('weekday');
  const day = eqOf('day');
  const nth = eqOf('nthWeekdayOfMonth');
  if (typeof weekday === 'string' && WEEKDAY_NAMES[weekday]) {
    // 023: "on the first Monday of the month", "on a Friday the 13th".
    if (typeof nth === 'number' && nth >= 1 && nth <= 5) {
      parts.push(`on the ${NTH[nth - 1]} ${WEEKDAY_NAMES[weekday]} of the month`);
      used.add('nthWeekdayOfMonth');
    } else if (typeof day === 'number') {
      parts.push(`on a ${WEEKDAY_NAMES[weekday]} the ${ordinal(day)}`);
      used.add('day');
    } else parts.push(`on a ${WEEKDAY_NAMES[weekday]}`);
    used.add('weekday');
  }
  if (typeof day === 'number' && !used.has('day')) {
    parts.push(`on the ${ordinal(day)}`);
    used.add('day');
  }
  // 023: the last day of the month (dayFromMonthEnd 1), or a day counted back from it.
  const back = eqOf('dayFromMonthEnd');
  if (typeof back === 'number' && back >= 1) {
    parts.push(back === 1 ? 'on the last day of the month' : `${back - 1} ${back === 2 ? 'day' : 'days'} before the last day of the month`);
    used.add('dayFromMonthEnd');
  }
  const hour = eqOf('hour');
  const minute = eqOf('minute');
  if (typeof hour === 'number' && typeof minute === 'number') {
    parts.push(`at ${pad(hour)}:${pad(minute)} UTC`);
    used.add('hour').add('minute');
  } else if (typeof hour === 'number') {
    parts.push(`between ${pad(hour)}:00 and ${pad(hour)}:59 UTC`);
    used.add('hour');
  }
  return { phrase: parts.join(' '), used };
}

/** A QSO condition in English. Unknown names are shown as they are (the validator rejects them first). */
export function describePredicate(p: unknown, cc?: CompiledContest): string {
  if (!isRecord(p)) return String(p);
  if (Array.isArray(p.all)) return p.all.map((x) => describePredicate(x, cc)).join(' and ');
  if (Array.isArray(p.any)) return p.any.map((x) => describePredicate(x, cc)).join(', or ');
  if (isRecord(p.not)) return `it is not the case that ${describePredicate(p.not, cc)}`;
  const conds = p as Record<string, Record<string, unknown>>;
  const { phrase, used } = timePhrase(conds);
  const others: string[] = [];
  for (const [field, cond] of Object.entries(conds)) {
    if (used.has(field) || !isRecord(cond)) continue;
    const subject = subjectOf(field, cc);
    // Propagation reads as how the contact was made: "directly", "via a repeater".
    if (
      (field === 'propPath' || field === 'propMode') &&
      isRecord(cond) &&
      Object.keys(cond).length === 1 &&
      (typeof cond.eq === 'string' || Array.isArray(cond.in))
    ) {
      const vals = (typeof cond.eq === 'string' ? [cond.eq] : (cond.in as unknown[])).map(String);
      const ways = vals.map((v) => (v === 'DIRECT' ? 'directly' : `via ${PROPAGATION[v] ?? v}`));
      others.push(`the contact was made ${ways.length <= 1 ? (ways[0] ?? '') : `${ways.slice(0, -1).join(', ')} or ${ways[ways.length - 1]}`}`);
      continue;
    }
    // A yes-only custom field reads as a mark on the contact.
    const custom = field.startsWith(CUSTOM_PREFIX) ? cc?.contest.customFields?.find((x) => x.id === field.slice(CUSTOM_PREFIX.length)) : undefined;
    if (custom && 'values' in custom.validSet && custom.validSet.values.length === 1 && isRecord(cond) && String(cond.eq).toUpperCase() === 'YES') {
      others.push(`the contact is marked "${custom.label}"`);
      continue;
    }
    const isDimension = cc ? Object.hasOwn(cc.dimensions, field) : Object.hasOwn(DEFAULT_DIMENSIONS, field);
    for (const [opName, rawOperand] of Object.entries(cond)) {
      // True/false conditions read naturally: "the worked station is a club member".
      if ((opName === 'eq' || opName === 'ne') && typeof rawOperand === 'boolean' && subject.startsWith('whether ')) {
        const clause = subject.slice('whether '.length);
        others.push((opName === 'eq') === rawOperand ? clause : `it is not the case that ${clause}`);
        continue;
      }
      // Classification values read as the rules page shows them ("Data", not "DATA").
      const operand = isDimension
        ? Array.isArray(rawOperand)
          ? rawOperand.map((x) => groupLabel(String(x)))
          : typeof rawOperand === 'string'
            ? groupLabel(rawOperand)
            : rawOperand
        : rawOperand;
      const op = own(OPERATORS, opName);
      others.push(op ? op.describe(subject, operand) : `${subject} ${opName} ${String(operand)}`);
    }
  }
  return [others.join(' and '), phrase].filter(Boolean).join(', ');
}

/** An entrant condition in English ("your callsign is on the members list"). */
export function describeEntrantPredicate(p: unknown, cc?: CompiledContest): string {
  if (!isRecord(p)) return String(p);
  if (Array.isArray(p.all)) return p.all.map((x) => describeEntrantPredicate(x, cc)).join(' and ');
  if (Array.isArray(p.any)) {
    // "your callsign is on the members or invited list" instead of repeating the subject.
    const lists = p.any.map((x) =>
      isRecord(x) && Object.keys(x).length === 1 && isRecord(x.callsign) && Object.keys(x.callsign).length === 1 && typeof x.callsign.inList === 'string'
        ? x.callsign.inList
        : null,
    );
    if (lists.length > 1 && lists.every((l) => l !== null))
      return `your callsign is on the ${lists.slice(0, -1).join(', ')} or ${lists[lists.length - 1]} list`;
    return p.any.map((x) => describeEntrantPredicate(x, cc)).join(' or ');
  }
  if (isRecord(p.not)) return `it is not the case that ${describeEntrantPredicate(p.not, cc)}`;
  const parts: string[] = [];
  for (const [field, cond] of Object.entries(p as Record<string, Record<string, unknown>>)) {
    if (!isRecord(cond)) continue;
    for (const [opName, operand] of Object.entries(cond)) {
      const subject =
        field === 'callsign'
          ? 'your callsign'
          : field === 'group'
            ? `your ${cc?.contest.entry.groups ? lowerFirst(cc.contest.entry.groups.label) : 'group'}`
            : field.startsWith('declaration.')
              ? `your ${lowerFirst(cc?.contest.entry.declarations?.find((d) => d.id === field.slice(12))?.label ?? field.slice(12))}`
              : field;
      const op = own(OPERATORS, opName);
      parts.push(op ? op.describe(subject, operand) : `${subject} ${opName} ${String(operand)}`);
    }
  }
  return parts.join(' and ');
}
