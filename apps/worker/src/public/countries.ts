/**
 * 028 (ADR-0029): country names and flags for the lists that show a contest's entities. Only a
 * contest whose entities are DXCC countries carries flags; other lists have no flag field at all.
 */
import type { CompiledContest } from '@worked-all/rules-engine';
import { flagForEntity } from '@sdarc/radio-kit/flags';
import { lookup, type CountryTable } from '@sdarc/radio-kit/dxcc';

/** A list longer than this is not listed by name (the grid, "next" and the rules page agree). */
export const LISTABLE_UP_TO = 500;

/** True when the contest's entities are DXCC countries. */
export function countsCountries(cc: CompiledContest): boolean {
  return cc.entityIsCountry && cc.entityOf === 'country';
}

/** The entity's display name: the country's name in a country contest, else the value itself. */
export function entityLabel(cc: CompiledContest, v: string): string {
  if (countsCountries(cc)) return cc.ref.countryTable.entities.find((e) => e.primaryPrefix === v)?.name ?? v;
  return v;
}

/** `{ flag }` in a country contest, `{}` otherwise, for spreading into a list item. */
export function flagOf(cc: CompiledContest, id: string): { flag?: string } {
  return countsCountries(cc) ? { flag: flagForEntity(id) } : {};
}

export interface CountryItem {
  id: string;
  name: string;
  flag: string;
}

/**
 * The rules page's list of the countries that count, by name (en-GB), each with its flag: only for
 * a country contest with a short enough set; `undefined` otherwise. Pure: no statements.
 */
export function countriesList(cc: CompiledContest): CountryItem[] | undefined {
  const members = cc.validSet?.members;
  if (!countsCountries(cc) || !members || members.size > LISTABLE_UP_TO) return undefined;
  return [...members]
    .map(String)
    .map((id) => ({ id, name: entityLabel(cc, id), flag: flagForEntity(id) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB') || a.id.localeCompare(b.id));
}

/**
 * `{ flag }` for an entrant whose entry has a home country (`entries.home_entity`), `{}` otherwise,
 * for spreading beside their callsign.
 */
export function homeFlag(home: string | null | undefined): { flag?: string } {
  return home ? { flag: flagForEntity(home) } : {};
}

/** Joins the entrant's entry, aliased `he`, to a results row `r` (for `he.home_entity`). */
export const HOME_JOIN = 'LEFT JOIN entries he ON he.contest_id = r.contest_id AND he.player_id = r.player_id';

/** Any callsign's flag from a country table (the Hall of Fame's, a best contact's), or null. */
export function callsignFlag(table: CountryTable | null, call: string): string | null {
  if (!table) return null;
  const found = lookup(table, call);
  return found.kind === 'entity' ? (homeFlag(found.entity.primaryPrefix).flag ?? null) : null;
}
