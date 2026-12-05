/**
 * 022: what isn't described yet. Every setting of a contest file must have an entry in SPEC_DOCS
 * (reused parts once, at their first path), and every entry must name a setting that exists; every
 * vocabulary entry must have its description. docs.test.ts expects both lists empty.
 */
import { FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import { PATTERNS } from '../registry/patterns.js';
import { DEFAULT_DIMENSIONS } from '../registry/dimensions.js';
import { TIE_BREAKS, TIE_BREAK_DOCS } from '../registry/tiebreaks.js';
import { SPEC_DOCS } from '../schema/spec-docs.js';
import { walkSpec } from './walk.js';

export function undescribedSettings(): { missing: string[]; unknown: string[] } {
  const visits = walkSpec();
  const own = visits.filter((v) => v.ref === null).map((v) => v.path);
  const all = new Set(visits.map((v) => v.path));
  return {
    missing: own.filter((p) => !SPEC_DOCS[p]?.d?.trim()),
    unknown: Object.keys(SPEC_DOCS).filter((k) => !all.has(k)),
  };
}

export function undescribedVocabulary(): string[] {
  const out: string[] = [];
  for (const f of Object.values(FIELDS)) if (!f.label.trim()) out.push(`field ${f.name}`);
  for (const o of Object.values(OPERATORS)) if (!o.operand?.description?.trim()) out.push(`operator ${o.name}`);
  for (const p of Object.values(PATTERNS)) if (!p.describe.trim()) out.push(`pattern ${p.name}`);
  for (const d of Object.values(DEFAULT_DIMENSIONS)) if (!d.label.trim()) out.push(`dimension ${d.name}`);
  for (const k of Object.keys(TIE_BREAKS)) if (!TIE_BREAK_DOCS[k as keyof typeof TIE_BREAK_DOCS]?.trim()) out.push(`tie-break ${k}`);
  return out;
}
