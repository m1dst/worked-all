/**
 * reclassify (FR-032): when reference data changes (a new country file under the "follow"
 * policy), does this QSO's set of candidate credits change? Only those QSOs need re-mapping, so a
 * country-file update rebuilds just what changed. Takes the raw QSO because enrichment itself
 * depends on the reference data.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import type { CompiledContest } from '../compile/compile.js';
import { enrichQso } from '../enrich/enrich.js';
import type { EngineQso, EntrantContext } from '../types.js';
import { mapQso } from './map.js';

export function reclassify(before: CompiledContest, after: CompiledContest, eq: EngineQso, entrant: EntrantContext): boolean {
  const view = (cc: CompiledContest) =>
    canonicalJson(
      mapQso(cc, enrichQso(cc, eq), entrant).map((c) => ({ board: c.board, key: c.key, points: c.points, dims: c.dims, bucket: c.bucket ?? null })),
    );
  return view(before) !== view(after);
}
