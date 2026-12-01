/**
 * Generates the published JSON Schema (draft 2020-12) from schema/spec.ts and the registry
 * (002 T032). Used for editor autocomplete; the engine's own validator remains authoritative.
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { PATTERNS } from '../registry/patterns.js';
import { CONTEST_SPEC, type Spec } from './spec.js';

type Json = Record<string, unknown>;
const withDescription = (s: Json, d?: string): Json => (d ? { ...s, description: d } : s);

function convert(spec: Spec): Json {
  switch (spec.t) {
    case 'string': {
      if (spec.time) return withDescription({ type: 'string', format: 'date-time' }, spec.description);
      if (spec.enum) return withDescription({ enum: [...spec.enum] }, spec.description);
      const s: Json = { type: 'string' };
      if (spec.min !== undefined) s.minLength = spec.min;
      if (spec.max !== undefined) s.maxLength = spec.max;
      if (spec.patternText) s.pattern = spec.patternText;
      return withDescription(s, spec.description);
    }
    case 'integer':
    case 'number': {
      const s: Json = { type: spec.t };
      if (spec.min !== undefined) s.minimum = spec.min;
      if (spec.max !== undefined) s.maximum = spec.max;
      return withDescription(s, spec.description);
    }
    case 'boolean':
      return withDescription({ type: 'boolean' }, spec.description);
    case 'const':
      return { const: spec.value };
    case 'scalar':
      return { type: ['string', 'number', 'boolean'] };
    case 'array': {
      const s: Json = { type: 'array', items: convert(spec.items) };
      if (spec.min !== undefined) s.minItems = spec.min;
      if (spec.max !== undefined) s.maxItems = spec.max;
      return withDescription(s, spec.description);
    }
    case 'object':
      return withDescription(
        {
          type: 'object',
          properties: Object.fromEntries(Object.entries(spec.props).map(([k, v]) => [k, convert(v)])),
          ...(spec.required?.length ? { required: [...spec.required] } : {}),
          additionalProperties: false,
        },
        spec.description,
      );
    case 'map':
      return withDescription({ type: 'object', additionalProperties: convert(spec.values) }, spec.description);
    case 'either':
      return withDescription({ anyOf: spec.options.map(convert) }, spec.description);
    case 'keyed':
      return withDescription(
        { oneOf: Object.entries(spec.variants).map(([k, v]) => ({ type: 'object', properties: { [k]: convert(v) }, required: [k], additionalProperties: false })) },
        spec.description,
      );
    case 'tagged':
      return { oneOf: Object.values(spec.variants).map(convert) };
    case 'predicate':
      return withDescription({ $ref: spec.context === 'qso' ? '#/$defs/predicate' : '#/$defs/entrantPredicate' }, spec.description);
  }
}

const NAMESPACED_FIELD = '^(custom|declaration)[.][a-z0-9][a-z0-9-]*$';
const CLASSIFICATION = '^[A-Za-z][A-Za-z0-9]*$';

function predicateDef(fieldNames: string[], fieldDescriptions: Record<string, string>, self: string): Json {
  const condition: Json = {
    type: 'object',
    minProperties: 1,
    properties: Object.fromEntries(Object.values(OPERATORS).map((o) => [o.name, { description: o.describe('the value', o.example.operand) }])),
    additionalProperties: false,
  };
  return {
    description: 'A condition: { "<field>": { "<operator>": value } }, or { "all": [...] }, { "any": [...] }, { "not": {...} }.',
    anyOf: [
      { type: 'object', properties: { all: { type: 'array', minItems: 1, items: { $ref: self } } }, required: ['all'], additionalProperties: false },
      { type: 'object', properties: { any: { type: 'array', minItems: 1, items: { $ref: self } } }, required: ['any'], additionalProperties: false },
      { type: 'object', properties: { not: { $ref: self } }, required: ['not'], additionalProperties: false },
      {
        type: 'object',
        minProperties: 1,
        properties: Object.fromEntries(fieldNames.map((f) => [f, { ...condition, description: fieldDescriptions[f] ?? f }])),
        patternProperties: { [NAMESPACED_FIELD]: condition, [CLASSIFICATION]: condition },
        additionalProperties: false,
      },
    ],
  };
}

export function contestJsonSchema(): Json {
  const labels = Object.fromEntries(Object.values(FIELDS).map((f) => [f.name, f.label]));
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://worked-all.invalid/schema/contest@1.schema.json',
    title: 'Worked All contest (worked-all/contest@1)',
    ...convert(CONTEST_SPEC),
    $defs: {
      predicate: predicateDef(Object.keys(FIELDS), labels, '#/$defs/predicate'),
      entrantPredicate: predicateDef(
        ['callsign', 'group', 'swl'],
        { callsign: "the entrant's callsign", group: "the entrant's club or group", swl: 'whether the entrant is a short-wave listener' },
        '#/$defs/entrantPredicate',
      ),
      patterns: { enum: Object.keys(PATTERNS) },
    },
  };
}
