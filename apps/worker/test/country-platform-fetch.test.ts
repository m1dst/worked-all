/**
 * The live country check failed every run with "unreachable (TypeError)": the kit calls
 * `opts.fetch(...)`, and on Cloudflare the platform fetch throws "Illegal invocation" when it
 * runs with another `this` (confirmed on Cloudflare with a throwaway Worker, 2026-12-07).
 * Node and the fake fetch don't care, so this stands in a fetch that does.
 */
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOBS } from '../src/refdata/registry.js';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { olderText, store } from './country-helpers.js';
import { JAN_15 } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

describe('scheduled jobs and the platform fetch', () => {
  it('the country check reaches the server when fetch insists on its own `this`', async () => {
    vi.stubGlobal('fetch', function (this: unknown, _input: RequestInfo | URL) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation: function called with incorrect `this` reference.');
      return Promise.resolve(new Response(olderText, { status: 200 }));
    });
    const r = await runRefdataJobs({ ...env }, JAN_15, { jobs: JOBS });
    expect(r.job).toBe('country-check');
    expect(r.outcome).toBe('staged');
    expect(await store().listRefusals()).toEqual([]);
  });
});
