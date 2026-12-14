/** The preview chunk's entry (005 T025): loads the compiled country table and runs `previewLog`. */
import { loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import { previewLog, previewRecords, type PreviewInput, type PreviewResult } from './preview.js';
import type { PreviewWorkerInput } from './run-preview.js';

/** Runs the preview, reporting progress at most once a second (plus the end). */
export function previewInWorker(input: PreviewWorkerInput, onProgress: (done: number, total: number) => void): PreviewResult {
  let last = 0;
  const options: PreviewInput = {
    callsign: input.callsign,
    aliases: input.aliases,
    bootstrap: input.bootstrap,
    countryTable: loadCompiledTable(input.countryTable),
    lists: input.lists,
    now: input.now,
    ...(input.replace ? { replace: input.replace } : {}),
    ...(input.custom ? { custom: input.custom } : {}),
    onProgress(done, total) {
      const t = Date.now();
      if (t - last >= 1000 || done === total) {
        last = t;
        onProgress(done, total);
      }
    },
  };
  if (input.records) return previewRecords(input.records, options);
  if (!input.file) throw new Error('Nothing to preview.');
  return previewLog(new Uint8Array(input.file), options);
}
