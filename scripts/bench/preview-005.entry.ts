/**
 * Browser entry for the 005 preview bench (T051): the upload page's real preview path
 * (`loadCompiledTable` + `previewLog`), bundled by scripts/bench-preview.ts.
 */
import { loadCompiledTable, type CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { previewLog, type Bootstrap } from '../../apps/web/src/upload/preview.js';

export interface Job005 {
  adif: string;
  table: CompiledCountryTable;
  bootstrap: Bootstrap;
  lists: Record<string, ListSnapshot>;
  now: number;
}

export function runPreview005(job: Job005) {
  const t0 = performance.now();
  const countryTable = loadCompiledTable(job.table);
  const t1 = performance.now();
  const r = previewLog(job.adif, { callsign: 'G0TST', aliases: [], bootstrap: job.bootstrap, countryTable, lists: job.lists, now: job.now });
  const t2 = performance.now();
  return {
    records: r.records,
    toSend: r.toSend.length,
    newCredits: Object.fromEntries(r.contests.map((c) => [c.id, c.newCredits])),
    ms: { loadTable: t1 - t0, preview: t2 - t1, total: t2 - t0 },
  };
}
