/**
 * The descriptor registry (research R1, ADR-0002). Every vocabulary item a rules document can use
 * is described here once: how to validate it, how to evaluate it, and how to say it in English.
 * The validator, the JSON Schema, the evaluator and the rules-text renderer all read from it.
 */
import type { LookupResult } from '@sdarc/radio-kit/dxcc';
import type { Contest, Scalar } from '../schema/types.js';
import type { EngineQso, Epoch, RefData } from '../types.js';

export type ValueType = 'string' | 'number' | 'boolean';

/** Context a field derivation may use. Helpers are memoised per QSO by `enrich`. */
export interface FieldContext {
  eq: EngineQso;
  ref: RefData;
  contest: Contest;
  /** Country lookup of the worked call (memoised). */
  worked(): LookupResult;
  /** Country lookup of the station call (memoised). */
  own(): LookupResult;
  /** Is `value` on list `name` at QSO time (or now, per `membershipAt`)? */
  inListAt(name: string, value: string): boolean;
  /** Segment id containing the QSO, if any. */
  segmentAt(t: Epoch): string | undefined;
  /** Record that a value was approximated (explanations mention it). */
  approximate(what: string): void;
  /** Another field's value (lets fields build on each other). */
  get(field: string): Scalar | undefined;
}

export interface FieldDescriptor {
  kind: 'field';
  name: string;
  type: ValueType;
  /** Noun phrase for rules text and explanations, e.g. "the worked station's country". */
  label: string;
  group: 'worked' | 'location' | 'references' | 'radio' | 'time' | 'own';
  /** 022: the ADIF field the value is read from, when it comes straight from the log (omitted when derived). */
  adif?: string;
  derive(ctx: FieldContext): Scalar | undefined;
}

/** A compiled test of one field value. `t` is the QSO time (for time-dependent list membership). */
export type ValueTest = (value: Scalar | undefined, t: Epoch) => boolean;

export interface OperatorEnv {
  ref: RefData;
  inListAt(name: string, value: string, t: Epoch): boolean;
  hasList(name: string): boolean;
}

export interface OperatorDescriptor {
  kind: 'operator';
  name: string;
  /** Field value types this operator accepts. */
  accepts: readonly ValueType[];
  /** Returns an error message when the operand is malformed, else null. */
  checkOperand(operand: unknown, fieldType: ValueType): string | null;
  compile(operand: unknown, env: OperatorEnv): ValueTest;
  /** e.g. ("band", ["20m","40m"]) → "band is 20m or 40m". */
  describe(subject: string, operand: unknown): string;
  example: { subject: string; operand: unknown };
  /** 022: what the operator takes, for the rules reference and the vocabulary. */
  operand: { type: string; description: string };
}

export interface PatternDescriptor {
  kind: 'pattern';
  name: string;
  test(call: string): boolean;
  describe: string;
  /** Callsigns that match, for the rules page's worked example (012). */
  examples?: readonly string[];
}

export interface DimensionDescriptor {
  kind: 'dimension';
  name: string;
  label: string;
  /** Field the classification reads (for a `firstOf` dimension, its first member). */
  of: string;
  map: Record<string, Scalar[]>;
  else: string;
  /** 016 (ADR-0022): the value is the first of these fields or dimensions that has one; `map` and `else` are unused. */
  firstOf?: string[];
}

export type Descriptor = FieldDescriptor | OperatorDescriptor | PatternDescriptor | DimensionDescriptor;

/** One-line English description of a descriptor (registry coverage, invariant 5). */
export function describeDescriptor(d: Descriptor): string {
  switch (d.kind) {
    case 'field':
      return d.label;
    case 'operator':
      return d.describe(d.example.subject, d.example.operand);
    case 'pattern':
      return d.describe;
    case 'dimension':
      return `${d.label}: ${Object.keys(d.map).join(', ')} (otherwise ${d.else})`;
  }
}

export function joinOr(items: readonly unknown[]): string {
  const s = items.map(String);
  return s.length <= 1 ? (s[0] ?? 'nothing') : `${s.slice(0, -1).join(', ')} or ${s[s.length - 1]}`;
}

export function joinAnd(items: readonly unknown[]): string {
  const s = items.map(String);
  return s.length <= 1 ? (s[0] ?? 'nothing') : `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`;
}
