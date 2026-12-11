/**
 * enrichQso (research R5): derives the field values a compiled contest needs, lazily and once
 * per QSO. Absent values are `undefined`, never placeholders.
 */
import { lookup, type CountryTable, type LookupResult } from '@sdarc/radio-kit/dxcc';
import type { CompiledContest } from '../compile/compile.js';
import { classify } from '../registry/dimensions.js';
import { CUSTOM_PREFIX, FIELDS } from '../registry/fields.js';
import { listMember } from '../registry/operators.js';
import type { FieldContext } from '../registry/registry.js';
import type { Scalar } from '../schema/types.js';
import type { EngineQso, EnrichedQso } from '../types.js';

/**
 * Country lookups memoised per country table (research R11): the same callsign is usually looked
 * up once per open contest, and a table never changes once loaded, so results are reused. Bounded
 * so a long-lived isolate can't grow without limit; lookup is pure, so this changes no result.
 */
const LOOKUP_CACHE_LIMIT = 20_000;
const lookupCache = new WeakMap<CountryTable, Map<string, LookupResult>>();

function cachedLookup(table: CountryTable, call: string): LookupResult {
  let cache = lookupCache.get(table);
  if (!cache) lookupCache.set(table, (cache = new Map()));
  let r = cache.get(call);
  if (r === undefined) {
    r = lookup(table, call);
    if (cache.size >= LOOKUP_CACHE_LIMIT) cache.clear();
    cache.set(call, r);
  }
  return r;
}

/** Per-QSO derivation context. A class, so no functions are created per QSO (research R11). */
class Enricher implements FieldContext {
  readonly values: Record<string, Scalar | undefined> = {};
  readonly approximations: string[] = [];
  readonly ref: CompiledContest['ref'];
  readonly contest: CompiledContest['contest'];
  private workedLookup: LookupResult | undefined;
  private ownLookup: LookupResult | undefined;

  constructor(
    private readonly cc: CompiledContest,
    readonly eq: EngineQso,
  ) {
    this.ref = cc.ref;
    this.contest = cc.contest;
  }

  worked(): LookupResult {
    return (this.workedLookup ??= cachedLookup(this.cc.ref.countryTable, this.eq.qso.workedCallsign));
  }

  own(): LookupResult {
    return (this.ownLookup ??= cachedLookup(this.cc.ref.countryTable, this.eq.qso.stationCallsign ?? this.eq.stationCall));
  }

  inListAt(name: string, value: string): boolean {
    return listMember(this.cc.ref.lists[name], value, this.eq.qso.qsoAt, this.cc.membershipAt);
  }

  segmentAt(t: number): string | undefined {
    return this.cc.segmentAt(t);
  }

  approximate(what: string): void {
    if (!this.approximations.includes(what)) this.approximations.push(what);
  }

  get(name: string): Scalar | undefined {
    const values = this.values;
    if (Object.hasOwn(values, name)) return values[name];
    values[name] = undefined; // guards against accidental cycles
    let v: Scalar | undefined;
    const cc = this.cc;
    const dim = Object.hasOwn(cc.dimensions, name) ? cc.dimensions[name] : undefined;
    if (dim?.firstOf) {
      // 016: the first member that has a value.
      for (const member of dim.firstOf) if ((v = this.get(member)) !== undefined) break;
    } else if (dim) v = classify(dim, this.get(dim.of));
    else if (name.startsWith(CUSTOM_PREFIX)) {
      const id = name.slice(CUSTOM_PREFIX.length);
      const raw = this.eq.custom?.[id]?.trim().toUpperCase();
      const allowed = cc.customFields.find((c) => c.id === id)?.members;
      // A value outside the field's set is treated as missing (the explanation asks for a valid one).
      v = raw && (!allowed || allowed.has(raw)) ? raw : undefined;
    } else v = Object.hasOwn(FIELDS, name) ? FIELDS[name]!.derive(this) : undefined;
    values[name] = v;
    return v;
  }
}

export function enrichQso(cc: CompiledContest, eq: EngineQso): EnrichedQso {
  const e = new Enricher(cc, eq);
  for (const name of cc.needs) e.get(name);
  return { source: eq, qsoAt: eq.qso.qsoAt, fingerprint: eq.fingerprint, values: e.values, approximations: e.approximations };
}

/**
 * 026 (research R1): as `enrichQso`, plus the named fields, which the contest's own rules may not
 * need (fun awards read CQ zone, IOTA, power, membership and distance). Same derivations, still pure.
 */
export function enrichFields(cc: CompiledContest, eq: EngineQso, names: readonly string[]): EnrichedQso {
  const e = new Enricher(cc, eq);
  for (const name of cc.needs) e.get(name);
  for (const name of names) e.get(name);
  return { source: eq, qsoAt: eq.qso.qsoAt, fingerprint: eq.fingerprint, values: e.values, approximations: e.approximations };
}
