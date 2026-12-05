/**
 * 023 (ADR-0023, research R3): the engine keeps the earliest credit in each countOncePer slot. When
 * only the best credits count, a multiplier that depends on a field outside the slot could be
 * hidden behind an earlier, unmultiplied credit in the same slot. These helpers find such fields.
 */
import { isRecord } from './issues.js';

const COMBINATORS = new Set(['all', 'any', 'not']);

/** Fields derived from a slot field: if the slot holds the date, every credit in it shares these. */
const DERIVED: Record<string, readonly string[]> = {
  date: ['month', 'day', 'weekday', 'nthWeekdayOfMonth', 'dayFromMonthEnd', 'weekOfYear', 'segment'],
  day: ['month', 'day', 'weekday', 'nthWeekdayOfMonth', 'dayFromMonthEnd', 'weekOfYear', 'segment'],
  band: ['bandGroup'],
  mode: ['modeGroup'],
};

/** Every field a condition reads, in order of first use. */
export function fieldsOfPredicate(p: unknown, out: string[] = []): string[] {
  if (Array.isArray(p)) {
    for (const x of p) fieldsOfPredicate(x, out);
    return out;
  }
  if (!isRecord(p)) return out;
  for (const [k, v] of Object.entries(p)) {
    if (COMBINATORS.has(k)) fieldsOfPredicate(v, out);
    else if (!out.includes(k)) out.push(k);
  }
  return out;
}

/**
 * The fields a slot fixes: the slot's own, those derived from them, `entityOf` for "entity", and a
 * classification whose source field is in the slot (`dimensions.<name>.of`, default "mode").
 */
export function slotFields(slot: readonly string[], entityOf: string | undefined, dimensions: Record<string, unknown> = {}): Set<string> {
  const fixed = new Set<string>();
  for (const d of slot) {
    fixed.add(d);
    if (d === 'entity' && entityOf) fixed.add(entityOf);
    for (const x of DERIVED[d] ?? []) fixed.add(x);
  }
  for (const [name, dim] of Object.entries(dimensions))
    if (isRecord(dim) && isRecord(dim.map) && fixed.has(typeof dim.of === 'string' ? dim.of : 'mode')) fixed.add(name);
  return fixed;
}

/** The fields of `when` outside the slot. */
export function fieldsOutsideSlot(when: unknown, slot: readonly string[], entityOf: string | undefined, dimensions?: Record<string, unknown>): string[] {
  const fixed = slotFields(slot, entityOf, dimensions);
  return fieldsOfPredicate(when).filter((f) => !fixed.has(f));
}
