/** 010 T010: scoring runs off the main thread, reports progress, can be cancelled, and never fetches. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runExplain, runPlayground, throttled, type WorkerInput } from './run.js';

const input: WorkerInput = {
  document: { schema: 'worked-all/contest@1' },
  countryTable: {} as WorkerInput['countryTable'],
  countryVersion: 'v',
  lists: [],
  logs: [{ id: 'a', name: 'a.adi', callsign: 'G0TST', adif: '<CALL:4>DL1A<EOR>', aliases: [], group: null, declarations: {} }],
  now: 0,
};

class FakeWorker {
  static last: FakeWorker | null = null;
  static created = 0;
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  constructor() {
    FakeWorker.last = this;
    FakeWorker.created++;
  }
  postMessage(m: unknown) {
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  FakeWorker.last = null;
  FakeWorker.created = 0;
  vi.stubGlobal('Worker', FakeWorker);
  fetchSpy = vi.fn(() => Promise.reject(new Error('no fetch allowed')));
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

describe('runPlayground', () => {
  it('posts the logs to its own worker, never to fetch, and resolves with the result', async () => {
    const progress: [number, number][] = [];
    const run = runPlayground(input, (d, t) => progress.push([d, t]));
    const w = FakeWorker.last!;
    expect(w.posted).toEqual([{ type: 'score', input }]);
    w.emit({ type: 'progress', done: 5, total: 10 });
    w.emit({ type: 'result', result: { boards: [] } });
    await expect(run.promise).resolves.toEqual({ boards: [] });
    expect(progress).toEqual([[5, 10]]);
    expect(w.terminated).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects with the worker’s error message', async () => {
    const run = runPlayground(input, () => undefined);
    FakeWorker.last!.emit({ type: 'error', message: 'The rules document is not valid (1 error).' });
    await expect(run.promise).rejects.toThrow(/not valid/);
  });

  it('cancel() terminates the worker; a later run starts a new one', async () => {
    const run = runPlayground(input, () => undefined);
    const first = FakeWorker.last!;
    run.cancel();
    expect(first.terminated).toBe(true);
    await expect(run.promise).rejects.toThrow(/cancelled/i);
    runPlayground(input, () => undefined);
    expect(FakeWorker.created).toBe(2);
    expect(FakeWorker.last).not.toBe(first);
  });

  it('explanations come from a worker too', async () => {
    const p = runExplain(input, 'G0TST', 'fp');
    const w = FakeWorker.last!;
    expect(w.posted).toEqual([{ type: 'explain', input, callsign: 'G0TST', fingerprint: 'fp' }]);
    w.emit({ type: 'explanation', explanations: [{ board: 'overall', outcome: 'counted', code: 'COUNTED', message: 'ok' }] });
    await expect(p).resolves.toHaveLength(1);
  });

  it('without Worker, runs in this thread through a dynamic import', async () => {
    vi.stubGlobal('Worker', undefined);
    const run = runPlayground(input, () => undefined);
    await expect(run.promise).rejects.toThrow(/not valid/);
  });
});

describe('throttled', () => {
  it('passes progress at most once a second, plus the end', () => {
    let t = 0;
    const seen: number[] = [];
    const p = throttled(
      (d) => seen.push(d),
      () => t,
    );
    p(1, 10);
    t = 400;
    p(2, 10);
    t = 1100;
    p(3, 10);
    t = 1200;
    p(10, 10);
    expect(seen).toEqual([1, 3, 10]);
  });
});
