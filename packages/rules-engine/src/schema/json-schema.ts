/**
 * Generates the published JSON Schema (draft 2020-12) from schema/spec.ts and the registry
 * (002 T032). Used for editor autocomplete; the engine's own validator remains authoritative.
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { PATTERNS } from '../registry/patterns.js';
import { CONTEST_SPEC, SECRETS_SPEC, type Spec } from './spec.js';
import { SPEC_DOCS } from './spec-docs.js';
import { walkSpec } from '../docs/walk.js';

type Json = Record<string, unknown>;

/** 022: descriptions and examples come from spec-docs.ts, by path (docs/walk.ts); a reused part keeps its first path. */
let canonical: Map<Spec, string> | null = null;
function canonicalPaths(): Map<Spec, string> {
  canonical ??= new Map(
    walkSpec()
      .filter((v) => v.ref === null)
      .map((v) => [v.node, v.path]),
  );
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

/** 023: what each setting of a secrets file means (shared parts would otherwise carry their contest-file wording). */
const SECRETS_DOCS: Record<string, string> = {
  $schema: 'Optional link to this JSON Schema.',
  format: 'The format and its version. Always "worked-all/secret-bonuses@1".',
  contest: 'The id of the contest these rules belong to.',
  draw: 'How the rules were drawn ("contest bonuses draw"), so they can be drawn again. Secret: the seed reproduces the rules.',
  'draw.poolVersion': 'The version of the bonus rule pool the rules were drawn from.',
  'draw.seed': 'The seed of the draw.',
  'draw.spec': 'How many rules of each multiplier were drawn per period, for example [{"times":3,"count":1},{"times":2,"count":1}].',
  'draw.spec.times': 'The multiplier.',
  'draw.spec.count': 'How many rules with it per period.',
  'draw.exclude': 'Pool templates left out of the draw.',
  scopes: 'The secret rules, one entry per period that has them.',
  'scopes.scope': 'The period: a segment id of the contest, or "*" for the whole contest.',
  'scopes.salt': "32 hex characters from a secure random source, so the published fingerprint can't be guessed from likely rules.",
  'scopes.rules': "The period's secret rules (1 to 10).",
  'scopes.rules.when': 'The condition (see "Conditions" in the rules reference).',
  'scopes.rules.times': "The multiplier: one of the contest's secretBonuses.multipliers.",
  'scopes.rules.label': 'A short name, shown once the rule is revealed.',
  'scopes.rules.description': 'What the reveal says, in plain words, for example "Fridays from 17:00 to 17:59 UTC".',
  'scopes.rules.template': 'The pool template the rule was drawn from (absent for a hand-written rule).',
};

/** Sets each property's description from SECRETS_DOCS, by its dotted path. */
function describeSecrets(node: Json, path: string): Json {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  const n = node as Record<string, Json>;
  if (n.items) n.items = describeSecrets(n.items, path);
  if (n.properties && typeof n.properties === 'object')
    for (const [k, v] of Object.entries(n.properties as Record<string, Json>)) {
      const child = path ? `${path}.${k}` : k;
      const doc = SECRETS_DOCS[child];
      (n.properties as Record<string, Json>)[k] = describeSecrets(doc && v && typeof v === 'object' ? { ...(v as object), description: doc } : v, child);
    }
  return n;
}

/** 023 (ADR-0024): the JSON Schema of the private secrets file, worked-all/secret-bonuses@1. */
export function secretsJsonSchema(): Json {
  const labels = Object.fromEntries(Object.values(FIELDS).map((f) => [f.name, f.label]));
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://worked-all.invalid/schema/secret-bonuses@1.schema.json',
    title: 'Worked All secret bonuses (worked-all/secret-bonuses@1)',
    ...(describeSecrets(convert(SECRETS_SPEC, '#secrets'), '') as Record<string, Json>),
    $defs: {
      predicate: predicateDef(Object.keys(FIELDS), labels, '#/$defs/predicate'),
      condition: conditionDef(),
      patterns: { enum: Object.keys(PATTERNS) },
    },
  };
}
