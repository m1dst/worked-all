/**
 * 022: the rule vocabulary as structured data (`worked-all/registry@1`), for AI assistants and
 * tools: every field, operator, callsign pattern, default dimension, total kind, bonus kind and
 * tie-break, with descriptions. Sorted, so the output is deterministic.
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { PATTERNS } from '../registry/patterns.js';
import { DEFAULT_DIMENSIONS } from '../registry/dimensions.js';
import { TIE_BREAKS, TIE_BREAK_DOCS, type TieBreakKey } from '../registry/tiebreaks.js';
import { CONTEST_SPEC, type Spec } from '../schema/spec.js';
import { SPEC_DOCS } from '../schema/spec-docs.js';

/** Values and behaviour worth knowing beyond a field's label (the label is also used on rules pages, so it stays short). */
const FIELD_NOTES: Record<string, string> = {
  propPath: 'the ADIF PROP_MODE code, or "DIRECT" when the log has none (so repeater contacts are "RPT", internet ones "INTERNET")',
  propMode: 'the ADIF PROP_MODE code (RPT, INTERNET, ECH, EME, SAT, MS, ES, TR, F2 and so on); absent when the log has none',
  mode: 'as the logger records it (SSB, CW, FM, FT8, RTTY and so on); for CW only use { "mode": { "eq": "CW" } }, for all voice modes use modeGroup',
  band: 'the ADIF band name, such as 20m, 2m or 70cm',
  date: 'YYYY-MM-DD',
  weekday: 'MON, TUE, WED, THU, FRI, SAT or SUN',
};

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byName = <T extends { name: string }>(a: T, b: T) => byCode(a.name, b.name);
const show = (v: unknown) => JSON.stringify(v);

function variants(path: 'aggregate' | 'bonuses'): { kind: string; description: string; settings: string[]; required: string[] }[] {
  const node = CONTEST_SPEC.props[path]!;
  const tagged = (node.t === 'array' ? node.items : node) as Extract<Spec, { t: 'tagged' }>;
  const base = path === 'bonuses' ? 'bonuses[]' : 'aggregate';
  return Object.entries(tagged.variants)
    .map(([kind, v]) => ({
      kind,
      description: SPEC_DOCS[`${base}<${kind}>`]?.d ?? '',
      settings: Object.keys(v.props).filter((k) => k !== 'kind'),
      required: (v.required ?? []).filter((k) => k !== 'kind'),
    }))
    .sort((a, b) => byCode(a.kind, b.kind));
}

export function vocabulary() {
  return {
    schema: 'worked-all/registry@1',
    description:
      'The names a Worked All contest file (worked-all/contest@1) may use in conditions, countOncePer, aggregate, breakdown and bonuses. Anything not listed here is refused by the engine.',
    predicates: {
      description:
        'A condition is { "<field>": { "<operator>": operand } }, or { "all": [conditions] }, { "any": [conditions] }, { "not": condition }. Several fields in one object must all match. A test on a field the contact doesn\'t have is false, even "ne", so { "propMode": { "ne": "RPT" } } doesn\'t match a contact with no PROP_MODE; use { "not": { "propMode": { "eq": "RPT" } } }, or the "absent" operator. Contact conditions use the fields below, "custom.<id>" (custom fields), "declaration.<id>" (entrant declarations) and your own classifications; entrant conditions use "callsign" and "group".',
      combinators: ['all', 'any', 'not'],
      example: { all: [{ band: { in: ['2m', '70cm'] } }, { not: { propMode: { eq: 'RPT' } } }] },
    },
    fields: Object.values(FIELDS)
      .map((f) => ({
        name: f.name,
        type: f.type,
        group: f.group,
        description: FIELD_NOTES[f.name] ? `${f.label}: ${FIELD_NOTES[f.name]}` : f.label,
        ...(f.adif ? { adif: f.adif } : { derived: true }),
      }))
      .sort(byName),
    operators: Object.values(OPERATORS)
      .map((o) => ({
        name: o.name,
        accepts: [...o.accepts],
        operand: o.operand,
        reads: o.describe(o.example.subject, o.example.operand),
        example: `{ "<field>": { "${o.name}": ${show(o.example.operand)} } }`,
      }))
      .sort(byName),
    patterns: Object.values(PATTERNS)
      .map((p) => ({ name: p.name, description: p.describe, ...(p.examples?.length ? { examples: [...p.examples] } : {}) }))
      .sort(byName),
    dimensions: Object.values(DEFAULT_DIMENSIONS)
      .map((d) => ({
        name: d.name,
        description: d.label,
        of: d.of,
        ...(d.firstOf ? { firstOf: [...d.firstOf] } : { values: { ...d.map }, else: d.else }),
      }))
      .sort(byName),
    aggregates: variants('aggregate'),
    bonuses: variants('bonuses'),
    tieBreaks: (Object.keys(TIE_BREAKS) as TieBreakKey[]).map((key) => ({ key, description: TIE_BREAK_DOCS[key] })),
  };
}
