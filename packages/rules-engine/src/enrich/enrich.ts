/**
 * enrichQso (research R5): derives the field values a compiled contest needs, lazily and once
 * per QSO. Absent values are `undefined`, never placeholders.
 */
import { lookup, type LookupResult } from '@sdarc/radio-kit/dxcc';
import type { CompiledContest } from '../compile/compile.js';
import { classify } from '../registry/dimensions.js';
import { CUSTOM_PREFIX, FIELDS } from '../registry/fields.js';
import { listMember } from '../registry/operators.js';
import type { FieldContext } from '../registry/registry.js';
import type { Scalar } from '../schema/types.js';
import type { EngineQso, EnrichedQso } from '../types.js';

export function enrichQso(cc: CompiledContest, eq: EngineQso): EnrichedQso {
  const values: Record<string, Scalar | undefined> = {};
  const approximations: string[] = [];
  let workedLookup: LookupResult | undefined;
  let ownLookup: LookupResult | undefined;
  const t = eq.qso.qsoAt;

  const get = (name: string): Scalar | undefined => {
    if (Object.hasOwn(values, name)) return values[name];
    values[name] = undefined; // guards against accidental cycles
    let v: Scalar | undefined;
    const dim = Object.hasOwn(cc.dimensions, name) ? cc.dimensions[name] : undefined;
    if (dim) v = classify(dim, get(dim.of));
    else if (name.startsWith(CUSTOM_PREFIX)) {
      const id = name.slice(CUSTOM_PREFIX.length);
      const raw = eq.custom?.[id]?.trim().toUpperCase();
      const allowed = cc.customFields.find((c) => c.id === id)?.members;
      // A value outside the field's set is treated as missing (the explanation asks for a valid one).
      v = raw && (!allowed || allowed.has(raw)) ? raw : undefined;
    } else v = Object.hasOwn(FIELDS, name) ? FIELDS[name]!.derive(ctx) : undefined;
    values[name] = v;
    return v;
  };

  const ctx: FieldContext = {
    eq,
    ref: cc.ref,
    contest: cc.contest,
    worked: () => (workedLookup ??= lookup(cc.ref.countryTable, eq.qso.workedCallsign)),
    own: () => (ownLookup ??= lookup(cc.ref.countryTable, eq.qso.stationCallsign ?? eq.stationCall)),
    inListAt: (name, value) => listMember(cc.ref.lists[name], value, t, cc.membershipAt),
    segmentAt: cc.segmentAt,
    approximate: (what) => {
      if (!approximations.includes(what)) approximations.push(what);
    },
    get,
  };

  for (const name of cc.needs) get(name);
  return { source: eq, qsoAt: t, fingerprint: eq.fingerprint, values, approximations };
}
