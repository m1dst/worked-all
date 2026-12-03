/**
 * Runs the playground's scoring off the main thread (010 research R1; FR-010). Logs go only to
 * the playground's own Web Worker by `postMessage`, never to the network (FR-017). Each run has
 * its own worker, so cancelling is terminating it. Where Web Workers are unavailable (jsdom
 * tests), the same core runs in this thread through a dynamic import.
 */
import type { CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import type { Explanation } from '@worked-all/rules-engine';
import type { PlaygroundResult, ScoreInput } from './score.js';

export type WorkerInput = Omit<ScoreInput, 'countryTable' | 'onProgress'> & { countryTable: CompiledCountryTable };

export type WorkerRequest = { type: 'score'; input: WorkerInput } | { type: 'explain'; input: WorkerInput; callsign: string; fingerprint: string };

export type WorkerMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'result'; result: PlaygroundResult }
  | { type: 'explanation'; explanations: Explanation[] }
  | { type: 'error'; message: string };

export class Cancelled extends Error {
  constructor() {
    super('Scoring was cancelled.');
  }
}

/** Progress at most once a second, plus the end. */
export function throttled(fn: (done: number, total: number) => void, now: () => number = () => Date.now()): (done: number, total: number) => void {
  let last = -Infinity;
  return (done, total) => {
    const t = now();
    if (done >= total || t - last >= 1000) {
      last = t;
      fn(done, total);
    }
  };
}

function start(req: WorkerRequest, onProgress: (done: number, total: number) => void): { promise: Promise<WorkerMessage>; cancel(): void } {
  if (typeof Worker === 'undefined') {
    let cancelled = false;
    const promise = import('./worker-core.js').then((core) => {
      if (cancelled) throw new Cancelled();
      const m = core.handle(req, onProgress);
      if (m.type === 'error') throw new Error(m.message);
      return m;
    });
    return {
      promise,
      cancel: () => {
        cancelled = true;
      },
    };
  }
  const worker = new Worker(new URL('./playground.worker.ts', import.meta.url), { type: 'module' });
  let reject: (e: Error) => void = () => undefined;
  const promise = new Promise<WorkerMessage>((resolve, rej) => {
    reject = rej;
    worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const m = e.data;
      if (m.type === 'progress') return onProgress(m.done, m.total);
      worker.terminate();
      if (m.type === 'error') rej(new Error(m.message));
      else resolve(m);
    };
    worker.onerror = (e) => {
      worker.terminate();
      rej(new Error(e.message || 'Scoring stopped unexpectedly.'));
    };
  });
  worker.postMessage(req);
  return {
    promise,
    cancel: () => {
      worker.terminate();
      reject(new Cancelled());
    },
  };
}

export interface PlaygroundRun {
  promise: Promise<PlaygroundResult>;
  cancel(): void;
}

export function runPlayground(input: WorkerInput, onProgress: (done: number, total: number) => void): PlaygroundRun {
  const r = start({ type: 'score', input }, throttled(onProgress));
  return {
    promise: r.promise.then((m) => {
      if (m.type !== 'result') throw new Error('Unexpected reply from the scoring worker.');
      return m.result;
    }),
    cancel: r.cancel,
  };
}

export async function runExplain(input: WorkerInput, callsign: string, fingerprint: string): Promise<Explanation[]> {
  const m = await start({ type: 'explain', input, callsign, fingerprint }, () => undefined).promise;
  if (m.type !== 'explanation') throw new Error('Unexpected reply from the scoring worker.');
  return m.explanations;
}
