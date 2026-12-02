/// <reference lib="webworker" />
/** The preview Web Worker (005 T025): parsing and scoring a large log never blocks the page. */
import { previewInWorker } from './preview-core.js';
import type { PreviewMessage, PreviewWorkerInput } from './run-preview.js';

const post = (m: PreviewMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = (e: MessageEvent<PreviewWorkerInput>) => {
  try {
    post({ type: 'progress', done: 0, total: 1 });
    post({ type: 'result', result: previewInWorker(e.data, (done, total) => post({ type: 'progress', done, total })) });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : 'The preview failed.' });
  }
};
