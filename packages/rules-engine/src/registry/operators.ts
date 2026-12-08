/**
 * Predicate operators (contract: rules-document.md "Predicates"; ADR-0004). All are total: a
 * missing value makes every operator false except `absent`, which is true.
 */
import type { Scalar } from '../schema/types.js';
import type { Epoch, ListSnapshot, RefData } from '../types.js';
import { PATTERNS } from './patterns.js';
import { joinAnd, joinOr, type OperatorDescriptor, type OperatorEnv, type ValueTest, type ValueType } from './registry.js';

const ALL_TYPES: readonly ValueType[] = ['string', 'number', 'boolean'];
const isScalar = (x: unknown): x is Scalar => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const show = (x: unknown) => String(x);

/** Entries by value, built once per snapshot (snapshots are immutable): membership is a lookup, not a scan. */
const byValue = new WeakMap<ListSnapshot, Map<string, ListSnapshot['entries']>>();
function entriesFor(list: ListSnapshot, value: string): ListSnapshot['entries'] {
  let index = byValue.get(list);
  if (!index) {
    index = new Map();
    for (const e of list.entries) {
      const xs = index.get(e.value);
      if (xs) xs.push(e);
      else index.set(e.value, [e]);
    }
    byValue.set(list, index);
  }
  return index.get(value) ?? [];
}

/** Is `value` a member of `list` at time `t` (membership "qso") or currently (membership "now")? */
export function listMember(list: ListSnapshot | undefined, value: string, t: Epoch, at: 'qso' | 'now'): boolean {
  if (!list) return false;
  // Small lists are cheaper to scan than to look up; large ones (a club's members) use the index.
  const entries = list.entries.length > SCAN_UP_TO ? entriesFor(list, value) : list.entries;
  for (const e of entries)
    if (e.value === value && (at === 'now' ? e.validTo === undefined : (e.validFrom ?? -Infinity) <= t && t < (e.validTo ?? Infinity))) return true;
  return false;
}
const SCAN_UP_TO = 64;

export function makeOperatorEnv(ref: RefData, membershipAt: 'qso' | 'now'): OperatorEnv {
  return {
    ref,
    hasList: (name) => name in ref.lists,
    inListAt: (name, value, t) => listMember(ref.lists[name], value, t, membershipAt),
  };
}

function op(d: Omit<OperatorDescriptor, 'kind'>): OperatorDescriptor {
  return { kind: 'operator', ...d };
}

const scalarOperand = (operand: unknown) => (isScalar(operand) ? null : 'must be a string, number or true/false');
const arrayOperand = (operand: unknown) =>
  Array.isArray(operand) && operand.length > 0 && operand.length <= 500 && operand.every(isScalar) ? null : 'must be a list of 1–500 values';
const trueOperand = (operand: unknown) => (operand === true ? null : 'must be true');

export const OPERATORS: Record<string, OperatorDescriptor> = {
  eq: op({
    name: 'eq',
    operand: { type: 'a value', description: 'the exact value: text, a number or true/false' },
    accepts: ALL_TYPES,
    checkOperand: scalarOperand,
    compile: (operand) => (v) => v !== undefined && v === operand,
    describe: (s, o) => `${s} is ${show(o)}`,
    example: { subject: 'the continent', operand: 'EU' },
  }),
  ne: op({
    name: 'ne',
    operand: { type: 'a value', description: 'a value the field must not have' },
    accepts: ALL_TYPES,
    checkOperand: scalarOperand,
    compile: (operand) => (v) => v !== undefined && v !== operand,
    describe: (s, o) => `${s} is not ${show(o)}`,
    example: { subject: 'the band', operand: '60m' },
  }),
  in: op({
    name: 'in',
    operand: { type: 'a list of values', description: 'the values that match, written out, for example ["20m", "40m"]' },
    accepts: ALL_TYPES,
    checkOperand: arrayOperand,
    compile: (operand) => {
      const set = new Set(operand as Scalar[]);
      return (v) => v !== undefined && set.has(v);
    },
    describe: (s, o) => `${s} is ${joinOr(o as unknown[])}`,
    example: { subject: 'the band', operand: ['20m', '40m'] },
  }),
  notIn: op({
    name: 'notIn',
    operand: { type: 'a list of values', description: 'values that must not match' },
    accepts: ALL_TYPES,
    checkOperand: arrayOperand,
    compile: (operand) => {
      const set = new Set(operand as Scalar[]);
      return (v) => v !== undefined && !set.has(v);
    },
    describe: (s, o) => `${s} is not ${joinOr(o as unknown[])}`,
    example: { subject: 'the mode', operand: ['FT8', 'FT4'] },
  }),
  inList: op({
    name: 'inList',
    operand: { type: 'a list name', description: 'the name of a list the installation holds; the value must be on it' },
    accepts: ['string'],
    checkOperand: (o) => (typeof o === 'string' && o.length > 0 ? null : 'must be a list name'),
    compile: (operand, env) => (v, t) => typeof v === 'string' && env.inListAt(operand as string, v, t),
    describe: (s, o) => `${s} is on the ${show(o)} list`,
    example: { subject: 'the worked callsign', operand: 'members' },
  }),
  notInList: op({
    name: 'notInList',
    operand: { type: 'a list name', description: 'the name of a list; the value must not be on it' },
    accepts: ['string'],
    checkOperand: (o) => (typeof o === 'string' && o.length > 0 ? null : 'must be a list name'),
    compile: (operand, env) => (v, t) => typeof v === 'string' && !env.inListAt(operand as string, v, t),
    describe: (s, o) => `${s} is not on the ${show(o)} list`,
    example: { subject: 'the worked callsign', operand: 'members' },
  }),
  gte: op({
    name: 'gte',
    operand: { type: 'a number or text', description: 'the lowest value that matches (inclusive)' },
    accepts: ['number', 'string'],
    checkOperand: (o) => (isNum(o) || typeof o === 'string' ? null : 'must be a number or a date'),
    compile: (operand) => (v) => v !== undefined && typeof v === typeof operand && (v as number | string) >= (operand as number | string),
    describe: (s, o) => `${s} is at least ${show(o)}`,
    example: { subject: 'the distance (km)', operand: 1000 },
  }),
  lte: op({
    name: 'lte',
    operand: { type: 'a number or text', description: 'the highest value that matches (inclusive)' },
    accepts: ['number', 'string'],
    checkOperand: (o) => (isNum(o) || typeof o === 'string' ? null : 'must be a number or a date'),
    compile: (operand) => (v) => v !== undefined && typeof v === typeof operand && (v as number | string) <= (operand as number | string),
    describe: (s, o) => `${s} is at most ${show(o)}`,
    example: { subject: 'the transmit power (W)', operand: 10 },
  }),
  between: op({
    name: 'between',
    operand: { type: '[low, high]', description: 'two values of the same type, low first; both ends included' },
    accepts: ['number', 'string'],
    checkOperand: (o) =>
      Array.isArray(o) && o.length === 2 && typeof o[0] === typeof o[1] && (isNum(o[0]) || typeof o[0] === 'string') && o[0] <= o[1]
        ? null
        : 'must be [low, high] with low ≤ high',
    compile: (operand) => {
      const [lo, hi] = operand as [number | string, number | string];
      return (v) => v !== undefined && typeof v === typeof lo && (v as number | string) >= lo && (v as number | string) <= hi;
    },
    describe: (s, o) => `${s} is between ${show((o as unknown[])[0])} and ${show((o as unknown[])[1])}`,
    example: { subject: 'the hour (UTC)', operand: [9, 17] },
  }),
  mod: op({
    name: 'mod',
    operand: { type: '[n, r]', description: 'whole numbers with n > 0 and 0 ≤ r < n; matches when the value divided by n leaves r' },
    accepts: ['number'],
    checkOperand: (o) =>
      Array.isArray(o) &&
      o.length === 2 &&
      Number.isInteger(o[0]) &&
      (o[0] as number) > 0 &&
      Number.isInteger(o[1]) &&
      (o[1] as number) >= 0 &&
      (o[1] as number) < (o[0] as number)
        ? null
        : 'must be [n, r] with n > 0 and 0 ≤ r < n',
    compile: (operand) => {
      const [n, r] = operand as [number, number];
      return (v) => typeof v === 'number' && Number.isInteger(v) && v % n === r;
    },
    describe: (s, o) => {
      const [n, r] = o as [number, number];
      return r === 0 ? `${s} is a multiple of ${n}` : `${s} leaves ${r} when divided by ${n}`;
    },
    example: { subject: 'the minute', operand: [13, 0] },
  }),
  present: op({
    name: 'present',
    operand: { type: 'true', description: 'always true: matches when the field has a value in the log' },
    accepts: ALL_TYPES,
    checkOperand: trueOperand,
    compile: () => (v) => v !== undefined && v !== '',
    describe: (s) => `${s} is in the log`,
    example: { subject: 'the worked locator', operand: true },
  }),
  absent: op({
    name: 'absent',
    operand: { type: 'true', description: 'always true: matches when the field has no value in the log' },
    accepts: ALL_TYPES,
    checkOperand: trueOperand,
    compile: () => (v) => v === undefined || v === '',
    describe: (s) => `${s} is not in the log`,
    example: { subject: 'the propagation mode', operand: true },
  }),
  matches: op({
    name: 'matches',
    operand: { type: 'a pattern name', description: 'one of the callsign patterns (see "Callsign patterns")' },
    accepts: ['string'],
    checkOperand: (o) => (typeof o === 'string' && Object.hasOwn(PATTERNS, o) ? null : `must be one of ${joinAnd(Object.keys(PATTERNS))}`),
    compile: (operand) => {
      const p = typeof operand === 'string' && Object.hasOwn(PATTERNS, operand) ? PATTERNS[operand] : undefined;
      return (v) => typeof v === 'string' && p !== undefined && p.test(v);
    },
    describe: (s, o) => `${s} ${typeof o === 'string' && Object.hasOwn(PATTERNS, o) ? PATTERNS[o]!.describe : `matches ${show(o)}`}`,
    example: { subject: 'the worked callsign', operand: 'specialEventCall' },
  }),
};

export type { ValueTest };
