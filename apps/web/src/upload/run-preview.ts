/**
 * Runs the upload preview off the main thread (005 T025). The engine, dxcc and ADIF code load only
 * in the preview chunk: this module imports their types, never their code. Where Web Workers are
 * unavailable (jsdom tests), the same module runs in-thread through a dynamic import.
 *
 * Reference data is cached for the page's lifetime (FR-005): a second preview fetches nothing
 * again, and the browser's HTTP cache keeps the immutable responses across visits.
 */
import type { CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { api } from '../lib/site.js';
import type { QsoInput } from '@sdarc/radio-kit/ham';
import type { Bootstrap, CustomValues, PreviewResult } from './preview.js';

export interface PreviewRequest {
  /** An ADIF file, or (032) records already read, such as a QRZ pull. */
  file?: ArrayBuffer;
  records?: QsoInput[];
  bootstrap: Bootstrap;
  callsign: string;
  aliases: string[];
  now: number;
  replace?: Record<string, string[]>;
  custom?: CustomValues;
}

export interface PreviewWorkerInput extends PreviewRequest {
  countryTable: CompiledCountryTable;
  lists: Record<string, ListSnapshot>;
}

export type PreviewMessage = { type: 'progress'; done: number; total: number } | { type: 'result'; result: PreviewResult } | { type: 'error'; message: string };

const countryCache = new Map<string, Promise<CompiledCountryTable>>();
const listCache = new Map<string, Promise<ListSnapshot>>();

function countryTable(version: string): Promise<CompiledCountryTable> {
  let p = countryCache.get(version);
  if (!p) {
    p = api.get<{ table: CompiledCountryTable }>(`/refdata/country/${encodeURIComponent(version)}`).then((r) => r.table);
    p.catch(() => countryCache.delete(version));
    countryCache.set(version, p);
  }
  return p;
}

function listSnapshot(version: string): Promise<ListSnapshot> {
  let p = listCache.get(version);
  if (!p) {
    const at = version.lastIndexOf('@');
    p = api.get<ListSnapshot>(`/refdata/lists/${encodeURIComponent(version.slice(0, at))}/${encodeURIComponent(version.slice(at + 1))}`);
    p.catch(() => listCache.delete(version));
    listCache.set(version, p);
  }
  return p;
}

/** For tests: forget cached reference data. */
export function clearPreviewCache(): void {
  countryCache.clear();
  listCache.clear();
}

async function inputFor(req: PreviewRequest): Promise<PreviewWorkerInput> {
  const versions = [...new Set(req.bootstrap.contests.map((c) => c.versions.country).filter((v): v is string => !!v))];
  if (versions.length > 1) throw new Error('Open contests use different country files; preview them one at a time.');
  const listVersions = [...new Set(req.bootstrap.contests.flatMap((c) => Object.values(c.versions.lists)))];
  const [table, ...lists] = await Promise.all([
    versions[0] ? countryTable(versions[0]) : Promise.reject(new Error('No country file is applied yet.')),
    ...listVersions.map(listSnapshot),
  ]);
  return { ...req, countryTable: table, lists: Object.fromEntries(listVersions.map((v, i) => [v, lists[i]!])) };
}

/** Previews a log, reporting progress at least every second. */
export async function runPreview(req: PreviewRequest, onProgress: (done: number, total: number) => void): Promise<PreviewResult> {
  const input = await inputFor(req);
  if (typeof Worker === 'undefined') {
    const { previewInWorker } = await import('./preview-core.js');
    return previewInWorker(input, onProgress);
  }
  const worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<PreviewResult>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<PreviewMessage>) => {
        const m = e.data;
        if (m.type === 'progress') onProgress(m.done, m.total);
        else if (m.type === 'result') resolve(m.result);
        else reject(new Error(m.message));
      };
      worker.onerror = (e) => reject(new Error(e.message || 'The preview stopped unexpectedly.'));
      worker.postMessage(input, input.file ? [input.file] : []);
    });
  } finally {
    worker.terminate();
  }
}
