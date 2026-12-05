/**
 * Generates the published JSON Schema (draft 2020-12) from schema/spec.ts and the registry
 * (002 T032). Used for editor autocomplete; the engine's own validator remains authoritative.
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { PATTERNS } from '../registry/patterns.js';
import { CONTEST_SPEC, type Spec } from './spec.js';
import { SPEC_DOCS } from './spec-docs.js';
import { walkSpec } from '../docs/walk.js';

type Json = Record<string, unknown>;

/** 022: descriptions and examples come from spec-docs.ts, by path (docs/walk.ts); a reused part keeps its first path. */
let canonical: Map<Spec, string> | null = null;
function canonicalPaths(): Map<Spec, string> {
  canonical ??= new Map(walkSpec().filter((v) => v.ref === null).map((v) => [v.node, v.path]));
  return canonical;
}

function annotate(s: Json, spec: Spec, path: string): Json {
  const doc = SPEC_DOCS[path] ?? SPEC_DOCS[canonicalPaths().get(spec) ?? ''];
  const description = doc?.d ?? ('description' in spec ? spec.description : undefined);
  return { ...s, ...(description ? { description } : {}), ...(doc?.e?.length ? { examples: [...doc.e] } : {}) };
}

function convert(spec: Spec, path: string): Json {
  // A reused part is converted under its first path, so its settings carry their descriptions.
  const base = canonicalPaths().get(spec) ?? path;
  const child = (suffix: string) => (base ? `${base}${suffix}` : suffix.replace(/^\./, ''));
  switch (spec.t) {
    case 'string': {
      if (spec.time) return annotate({ type: 'string', format: 'date-time' }, spec, path);
      if (spec.enum) return annotate({ enum: [...spec.enum] }, spec, path);
      const s: Json = { type: 'string' };
      if (spec.min !== undefined) s.minLength = spec.min;
      if (spec.max !== undefined) s.maxLength = spec.max;
      if (spec.patternText) s.pattern = spec.patternText;
      return annotate(s, spec, path);
    }
    case 'integer':
    case 'number': {
      const s: Json = { type: spec.t };
      if (spec.min !== undefined) s.minimum = spec.min;
      if (spec.max !== undefined) s.maximum = spec.max;
      return annotate(s, spec, path);
    }
    case 'boolean':
      return annotate({ type: 'boolean' }, spec, path);
    case 'const':
      return annotate({ const: spec.value }, spec, path);
    case 'scalar':
      return { type: ['string', 'number', 'boolean'] };
    case 'array': {
      const s: Json = { type: 'array', items: convert(spec.items, child('[]')) };
      if (spec.min !== undefined) s.minItems = spec.min;
      if (spec.max !== undefined) s.maxItems = spec.max;
      return annotate(s, spec, path);
    }
    case 'object':
      return annotate(
        {
          type: 'object',
          properties: Object.fromEntries(Object.entries(spec.props).map(([k, v]) => [k, convert(v, child(`.${k}`))])),
          ...(spec.required?.length ? { required: [...spec.required] } : {}),
          additionalProperties: false,
        },
        spec,
        path,
      );
    case 'map':
      return annotate({ type: 'object', additionalProperties: convert(spec.values, child('{}')) }, spec, path);
    case 'either':
      return annotate({ anyOf: spec.options.map((o, i) => convert(o, child(`|${i}`))) }, spec, path);
    case 'keyed':
      return annotate(
        {
          oneOf: Object.entries(spec.variants).map(([k, v]) => ({
            type: 'object',
            properties: { [k]: convert(v, child(`<${k}>`)) },
            required: [k],
            additionalProperties: false,
          })),
        },
        spec,
        path,
      );
    case 'tagged':
      return annotate({ oneOf: Object.entries(spec.variants).map(([k, v]) => convert(v, child(`<${k}>`))) }, spec, path);
    case 'predicate':
      return annotate({ $ref: spec.context === 'qso' ? '#/$defs/predicate' : '#/$defs/entrantPredicate' }, spec, path);
  }
}

const NAMESPACED_FIELD = '^(custom|declaration)[.][a-z0-9][a-z0-9-]*$';
const CLASSIFICATION = '^[A-Za-z][A-Za-z0-9]*$';

/** 022: one field's test, defined once and referred to by every field. */
function conditionDef(): Json {
  return {
    description: 'A test of one field: { "<operator>": operand }. Several operators in one object must all match.',
    type: 'object',
    minProperties: 1,
    properties: Object.fromEntries(
      Object.values(OPERATORS).map((o) => [
        o.name,
        { description: `${o.describe('the value', o.example.operand)}. Takes ${o.operand.type}: ${o.operand.description}.`, examples: [o.example.operand] },
      ]),
    ),
    additionalProperties: false,
  };
}

function predicateDef(fieldNames: string[], fieldDescriptions: Record<string, string>, self: string): Json {
  return {
    description: 'A condition: { "<field>": { "<operator>": value } }, or { "all": [...] }, { "any": [...] }, { "not": {...} }.',
    anyOf: [
      { type: 'object', properties: { all: { type: 'array', minItems: 1, items: { $ref: self } } }, required: ['all'], additionalProperties: false },
      { type: 'object', properties: { any: { type: 'array', minItems: 1, items: { $ref: self } } }, required: ['any'], additionalProperties: false },
      { type: 'object', properties: { not: { $ref: self } }, required: ['not'], additionalProperties: false },
      {
        type: 'object',
        minProperties: 1,
        properties: Object.fromEntries(fieldNames.map((f) => [f, { $ref: '#/$defs/condition', description: fieldDescriptions[f] ?? f }])),
        patternProperties: { [NAMESPACED_FIELD]: { $ref: '#/$defs/condition' }, [CLASSIFICATION]: { $ref: '#/$defs/condition' } },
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
    ...convert(CONTEST_SPEC, ''),
    $defs: {
      predicate: predicateDef(Object.keys(FIELDS), labels, '#/$defs/predicate'),
      entrantPredicate: predicateDef(
        ['callsign', 'group'],
        { callsign: "the entrant's callsign", group: "the entrant's club or group" },
        '#/$defs/entrantPredicate',
      ),
      condition: conditionDef(),
      patterns: { enum: Object.keys(PATTERNS) },
    },
  };
}
