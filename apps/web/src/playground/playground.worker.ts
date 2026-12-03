/// <reference lib="webworker" />
/** The playground's Web Worker (010 T011): parsing and scoring logs never block the page. */
import type { WorkerMessage, WorkerRequest } from './run.js';
import { handle } from './worker-core.js';

const post = (m: WorkerMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  post({ type: 'progress', done: 0, total: 1 });
  post(handle(e.data, (done, total) => post({ type: 'progress', done, total })));
};
