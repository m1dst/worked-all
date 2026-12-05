/**
 * 022: the rules reference as a structured model (`worked-all/reference@1`): one section per part of
 * a contest file, in a fixed order, each with its settings (path, type, required, allowed values,
 * description, examples) and one example taken from a named preset. The Markdown reference and the
 * site's /rules-reference page both render this model. Pure: the presets are passed in.
 */
import type { Spec } from '../schema/spec.js';
import { SPEC_DOCS } from '../schema/spec-docs.js';
import { walkSpec, type SpecVisit } from './walk.js';

export interface ReferenceSetting {
  path: string;
  type: string;
  required: boolean;
  allowed: string | null;
  description: string;
  examples: string[];
  /** The setting is described at another path (a reused part). */
  sameAs: string | null;
}

export interface ReferenceSection {
  id: string;
  title: string;
  description: string;
  settings: ReferenceSetting[];
  example: { preset: string; json: string } | null;
}

export interface ReferenceModel {
  schema: 'worked-all/reference@1';
  title: string;
  format: 'worked-all/contest@1';
  intro: string[];
  sections: ReferenceSection[];
}

/** Sections in reading order: the top-level settings each covers, and the preset its example comes from. */
const SECTIONS: { id: string; title: string; keys: string[]; preset: string; pick?: string[]; intro?: string }[] = [
  {
    id: 'file',
    title: 'The file',
    keys: ['$schema', 'schema', 'id', 'title', 'tagline'],
    preset: 'wae-2027',
    pick: ['schema', 'id', 'title', 'tagline'],
    intro: "The format, the contest's permanent id and the names people see.",
  },
  { id: 'period', title: 'Dates (period)', keys: ['period'], preset: 'monthly-2028' },
  { id: 'entry', title: 'Who can enter (entry)', keys: ['entry'], preset: 'wac-2015' },
  { id: 'contacts', title: 'Which contacts count (contacts)', keys: ['contacts'], preset: 'wae-2027' },
  { id: 'entity', title: 'What is collected (entity)', keys: ['entity'], preset: 'wae-2027' },
  { id: 'countOncePer', title: 'How often it counts (countOncePer)', keys: ['countOncePer'], preset: 'wam-2022' },
  { id: 'points', title: 'Points (points)', keys: ['points'], preset: 'wapa-2023' },
  { id: 'aggregate', title: 'The score (aggregate)', keys: ['aggregate'], preset: 'wae-2027' },
  { id: 'bonuses', title: 'Bonuses (bonuses)', keys: ['bonuses'], preset: 'parks-peaks-2028' },
  { id: 'dimensions', title: 'Your own classifications (dimensions)', keys: ['dimensions'], preset: 'wam-2022' },
  { id: 'customFields', title: 'Values entrants supply (customFields)', keys: ['customFields'], preset: 'wapa-2023' },
  { id: 'bingo', title: 'Callsign Bingo (bingo)', keys: ['bingo'], preset: 'bingo-2028' },
  { id: 'leaderboards', title: 'Leaderboards (leaderboards)', keys: ['leaderboards'], preset: 'wae-2021' },
  {
    id: 'awards',
    title: 'Awards (awards, awardPolicy)',
    keys: ['awards', 'awardPolicy'],
    preset: 'wae-2021',
    intro: 'Certificates for the top places on leaderboards, and a rule across all awards.',
  },
  { id: 'ranking', title: 'Tie-breaks (ranking)', keys: ['ranking'], preset: 'alphabet-2028' },
  { id: 'referenceData', title: 'Country file and lists (referenceData)', keys: ['referenceData'], preset: 'wae-2027' },
  { id: 'text', title: 'Your own words (text)', keys: ['text'], preset: 'alphabet-2028' },
];

function typeOf(s: Spec): string {
  switch (s.t) {
    case 'string':
      return s.time ? 'time (UTC, RFC 3339)' : 'text';
    case 'integer':
      return 'whole number';
    case 'number':
      return 'number';
    case 'boolean':
      return 'true or false';
    case 'const':
      return `"${s.value}"`;
    case 'scalar':
      return 'text, number or true/false';
    case 'array':
      return `list of ${typeOf(s.items).replace(/^list of /, 'lists of ')}`;
    case 'object':
      return 'object';
    case 'map':
      return 'object of named entries';
    case 'either':
      return s.options.map(typeOf).join(' or ');
    case 'keyed':
      return `one of: ${Object.keys(s.variants).join(', ')}`;
    case 'tagged':
      return `one of the kinds: ${Object.keys(s.variants).join(', ')}`;
    case 'predicate':
      return 'condition';
  }
}

function allowedOf(s: Spec): string | null {
  const range = (min?: number, max?: number) =>
    min !== undefined && max !== undefined ? `${min} to ${max}` : min !== undefined ? `at least ${min}` : max !== undefined ? `at most ${max}` : null;
  switch (s.t) {
    case 'string':
      if (s.enum) return s.enum.map((v) => `"${v}"`).join(', ');
      if (s.patternText) return `pattern ${s.patternText}`;
      return s.min !== undefined || s.max !== undefined ? `${range(s.min, s.max)} characters` : null;
    case 'integer':
    case 'number':
      return range(s.min, s.max);
    case 'array':
      return s.min !== undefined || s.max !== undefined ? `${range(s.min, s.max)} items` : null;
    default:
      return null;
  }
}

/** A preset's value at a top-level key, long lists cut to three items. */
function trimmed(v: unknown, depth = 0): unknown {
  if (Array.isArray(v)) {
    const head = v.slice(0, 3).map((x) => trimmed(x, depth + 1));
    return v.length > 3 ? [...head, `… ${v.length - 3} more`] : head;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trimmed(x, depth + 1)]));
  return v;
}

function setting(v: SpecVisit): ReferenceSetting {
  const doc = SPEC_DOCS[v.ref ?? v.path];
  return {
    path: v.path,
    type: typeOf(v.node),
    required: v.required,
    allowed: allowedOf(v.node),
    description: doc?.d ?? '',
    examples: (doc?.e ?? []).map((x) => JSON.stringify(x)),
    sameAs: v.ref,
  };
}

export function referenceModel(presets: Record<string, Record<string, unknown>>): ReferenceModel {
  const visits = walkSpec();
  const sections = SECTIONS.map((sec) => {
    const settings = visits
      .filter((v) =>
        sec.keys.some(
          (k) => v.path === k || v.path.startsWith(`${k}.`) || v.path.startsWith(`${k}[`) || v.path.startsWith(`${k}{`) || v.path.startsWith(`${k}<`),
        ),
      )
      .map(setting);
    const preset = presets[sec.preset];
    if (!preset) throw new Error(`The reference's example for "${sec.id}" needs the preset ${sec.preset}, which isn't there.`);
    const keys = sec.pick ?? sec.keys;
    const missing = keys.filter((k) => !(k in preset) && !sec.pick);
    if (missing.length) throw new Error(`The preset ${sec.preset} has no ${missing.join(', ')} for the reference's "${sec.id}" example.`);
    const value = Object.fromEntries(keys.filter((k) => k in preset).map((k) => [k, trimmed(preset[k])]));
    const head = sec.intro ?? (sec.keys.length === 1 ? SPEC_DOCS[sec.keys[0]!]?.d : undefined);
    return {
      id: sec.id,
      title: sec.title,
      description:
        head ??
        settings
          .filter((s) => !s.path.includes('.'))
          .map((s) => s.description)
          .join(' '),
      settings,
      example: { preset: sec.preset, json: JSON.stringify(value, null, 2) },
    };
  });
  return {
    schema: 'worked-all/reference@1',
    title: 'Worked All contest rules reference',
    format: 'worked-all/contest@1',
    intro: [
      'A Worked All contest is one JSON file in the worked-all/contest@1 format. The engine checks it, scores every upload with it and writes its rules page from it, so the file is the whole contest: there is no code to change.',
      'A file has a few required parts (schema, id, title, period, entry, contacts, entity, countOncePer, points, aggregate, leaderboards) and some optional ones. Conditions, used in several places, are explained under "Conditions", and every name they can use is listed under "Vocabulary".',
      'Start from the preset nearest what you want (npm run admin -- contest new --from <preset> --id <new-id>), change it, and check it with npm run contest -- validate <file>.',
    ],
    sections,
  };
}
