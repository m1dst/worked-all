/** The reference snapshot the rules engine consumes (FR-030): a country table and list snapshots, with versions. */
import type { CountryTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot, RefData } from '@worked-all/rules-engine';
import { RefdataError } from './errors.js';

export function assembleRefData(input: { countryTable: CountryTable; countryVersion: string; lists: readonly ListSnapshot[] }): RefData {
  const lists: Record<string, ListSnapshot> = {};
  for (const l of input.lists) {
    if (lists[l.name]) throw new RefdataError('REFDATA_INVALID', `List "${l.name}" was supplied twice.`);
    lists[l.name] = l;
  }
  return { countryTable: input.countryTable, countryVersion: input.countryVersion, lists };
}
