/**
 * 028 (contracts/cli.md): which entities of a country file have no row in radio-kit's flag table,
 * and so show the placeholder. The country-file import and `npm run doctor` report them, so a new
 * entity in AD1C's file is noticed and the table updated; nothing fails for it.
 */
import { loadCompiledTable, type CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import { unmappedEntities } from '@sdarc/radio-kit/flags';

/** The primary prefixes, sorted, of a stored (compiled) country file's entities without a flag. */
export function flaglessEntities(compiledJson: string): string[] {
  return unmappedEntities(loadCompiledTable(JSON.parse(compiledJson) as CompiledCountryTable));
}

/** The import report's line, or null when every entity has a flag. */
export function flaglessLine(prefixes: readonly string[]): string | null {
  return prefixes.length ? `Entities without a flag: ${prefixes.join(', ')}` : null;
}
