/** What the playground's worker does with a request (010 T011): pure, shared by the worker and the in-thread fallback. */
import { loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import type { WorkerMessage, WorkerRequest } from './run.js';
import { explain, scorePlayground, validDocument, type ScoreInput } from './score.js';

export function handle(req: WorkerRequest, onProgress: (done: number, total: number) => void): WorkerMessage {
  try {
    // An invalid draft fails before the country table is loaded.
    validDocument(req.input.document);
    const input: ScoreInput = { ...req.input, countryTable: loadCompiledTable(req.input.countryTable), onProgress };
    if (req.type === 'explain') return { type: 'explanation', explanations: explain(input, req.callsign, req.fingerprint) };
    return { type: 'result', result: scorePlayground(input) };
  } catch (err) {
    return { type: 'error', message: err instanceof Error ? err.message : 'Scoring failed.' };
  }
}
