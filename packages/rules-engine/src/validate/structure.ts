/**
 * Structural validation (002 T030): walks the shape description in schema/spec.ts. Predicates are
 * handed to a callback for semantic checking against the registry.
 */
import type { Spec } from '../schema/spec.js';
import { didYouMean, isRecord, own, ptr, suggest, type Issues } from './issues.js';

export type PredicateCheck = (value: unknown, path: string, context: 'qso' | 'entrant') => void;

const typeName = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : `a ${typeof v}`);
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** Rough "does this value look like it was meant for this option" test used to pick an `either` branch. */
function fits(spec: Spec, v: unknown): boolean {
  switch (spec.t) {
    case 'string':
      return typeof v === 'string';
    case 'const':
      return v === spec.value;
    case 'integer':
    case 'number':
      return typeof v === 'number';
    case 'boolean':
      return typeof v === 'boolean';
    case 'scalar':
      return ['string', 'number', 'boolean'].includes(typeof v);
    case 'array':
      return Array.isArray(v);
    case 'object':
      return isRecord(v) && Object.keys(spec.props).some((k) => Object.hasOwn(v, k) && (k !== 'fn' || fits(spec.props[k]!, v[k])));
    default:
      return isRecord(v);
  }
}

export function checkStructure(spec: Spec, v: unknown, path: string, issues: Issues, onPredicate: PredicateCheck): void {
  switch (spec.t) {
    case 'string': {
      if (typeof v !== 'string') return issues.error('WRONG_TYPE', path, `must be text, not ${typeName(v)}`);
      if (spec.time) {
        if (!TIME_RE.test(v) || !Number.isFinite(Date.parse(v))) issues.error('BAD_TIME', path, `"${v}" is not a UTC time like 2027-01-01T00:00:00Z`);
        return;
      }
      if (spec.enum && !spec.enum.includes(v))
        return issues.error(
          'NOT_ALLOWED',
          path,
          `"${v}" must be one of ${spec.enum.map((x) => `"${x}"`).join(', ')}${didYouMean(suggest(v, spec.enum))}`,
          suggest(v, spec.enum),
        );
      if (spec.min !== undefined && v.length < spec.min)
        return issues.error('TOO_SHORT', path, spec.min === 1 ? 'must not be empty' : `must be at least ${spec.min} characters`);
      if (spec.max !== undefined && v.length > spec.max) return issues.error('TOO_LONG', path, `must be at most ${spec.max} characters (it has ${v.length})`);
      if (spec.pattern && !spec.pattern.test(v))
        return issues.error('PATTERN', path, `"${v}" must use lower-case letters, digits and hyphens, starting with a letter or digit`);
      return;
    }
    case 'integer':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v) || (spec.t === 'integer' && !Number.isInteger(v)))
        return issues.error('WRONG_TYPE', path, `must be ${spec.t === 'integer' ? 'a whole number' : 'a number'}, not ${typeName(v)}`);
      if ((spec.min !== undefined && v < spec.min) || (spec.max !== undefined && v > spec.max))
        issues.error(
          'OUT_OF_RANGE',
          path,
          `must be ${spec.max === undefined ? `at least ${spec.min}` : spec.min === undefined ? `at most ${spec.max}` : `between ${spec.min} and ${spec.max}`} (it is ${v})`,
        );
      return;
    }
    case 'boolean':
      if (typeof v !== 'boolean') issues.error('WRONG_TYPE', path, `must be true or false, not ${typeName(v)}`);
      return;
    case 'const':
      if (v !== spec.value) issues.error(spec.code ?? 'NOT_ALLOWED', path, `must be "${spec.value}"${typeof v === 'string' ? ` (found "${v}")` : ''}`);
      return;
    case 'scalar':
      if (!['string', 'number', 'boolean'].includes(typeof v)) issues.error('WRONG_TYPE', path, `must be text, a number or true/false, not ${typeName(v)}`);
      return;
    case 'array': {
      if (!Array.isArray(v)) return issues.error('WRONG_TYPE', path, `must be a list, not ${typeName(v)}`);
      if (spec.min !== undefined && v.length < spec.min) {
        const code = spec.code === 'EMPTY_VALID_SET' && v.length === 0 ? 'EMPTY_VALID_SET' : 'OUT_OF_RANGE';
        return issues.error(code, path, v.length === 0 ? 'must not be empty' : `must have at least ${spec.min} entries (it has ${v.length})`);
      }
      if (spec.max !== undefined && v.length > spec.max)
        return issues.error(spec.code === 'TOO_MANY' ? 'TOO_MANY' : 'OUT_OF_RANGE', path, `must have at most ${spec.max} entries (it has ${v.length})`);
      v.forEach((item, i) => checkStructure(spec.items, item, ptr(path, i), issues, onPredicate));
      return;
    }
    case 'object': {
      if (!isRecord(v)) return issues.error('WRONG_TYPE', path, `must be an object, not ${typeName(v)}`);
      for (const key of Object.keys(v)) {
        if (!Object.hasOwn(spec.props, key)) {
          if (path === '/entry' && key === 'swl') {
            issues.error('ENTRY_SWL_REMOVED', ptr(path, key), 'Short-wave listener entry was withdrawn (decision D12). Remove `entry.swl`.');
            continue;
          }
          const s = suggest(key, Object.keys(spec.props));
          issues.error('UNKNOWN_PROPERTY', ptr(path, key), `"${key}" is not a recognised setting here${didYouMean(s)}`, s);
        }
      }
      for (const req of spec.required ?? []) if (!Object.hasOwn(v, req)) issues.error('MISSING_PROPERTY', ptr(path, req), `"${req}" is required`);
      for (const [key, sub] of Object.entries(spec.props)) if (Object.hasOwn(v, key)) checkStructure(sub, v[key], ptr(path, key), issues, onPredicate);
      return;
    }
    case 'map': {
      if (!isRecord(v)) return issues.error('WRONG_TYPE', path, `must be an object, not ${typeName(v)}`);
      for (const key of Object.keys(v)) checkStructure(spec.values, v[key], ptr(path, key), issues, onPredicate);
      return;
    }
    case 'either': {
      const match = spec.options.find((o) => fits(o, v)) ?? spec.options.find((o) => o.t !== 'const');
      if (!match) return issues.error('WRONG_TYPE', path, 'has the wrong type');
      return checkStructure(match, v, path, issues, onPredicate);
    }
    case 'keyed': {
      if (!isRecord(v)) return issues.error('WRONG_TYPE', path, `must be an object, not ${typeName(v)}`);
      const keys = Object.keys(v);
      const names = Object.keys(spec.variants);
      if (keys.length !== 1 || !own(spec.variants, keys[0]!)) {
        const s = keys.length === 1 ? suggest(keys[0]!, names) : undefined;
        return issues.error('WRONG_TYPE', path, `must have exactly one of ${names.map((n) => `"${n}"`).join(', ')}${didYouMean(s)}`, s);
      }
      return checkStructure(spec.variants[keys[0]!]!, v[keys[0]!], ptr(path, keys[0]!), issues, onPredicate);
    }
    case 'tagged': {
      if (!isRecord(v)) return issues.error('WRONG_TYPE', path, `must be an object, not ${typeName(v)}`);
      const tag = v[spec.tag];
      const variant = typeof tag === 'string' ? own(spec.variants, tag) : undefined;
      if (!variant) {
        const s = typeof tag === 'string' ? suggest(tag, Object.keys(spec.variants)) : undefined;
        return issues.error(
          'NOT_ALLOWED',
          ptr(path, spec.tag),
          `"${spec.tag}" must be one of ${Object.keys(spec.variants)
            .map((n) => `"${n}"`)
            .join(', ')}${didYouMean(s)}`,
          s,
        );
      }
      return checkStructure(variant, v, path, issues, onPredicate);
    }
    case 'predicate':
      return onPredicate(v, path, spec.context);
  }
}
