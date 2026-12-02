/** Shared fixtures for the country-file tests (synthetic files, never real AD1C data). */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import wae2027 from '../../../contests/presets/wae-2027.json';
import olderText from '../../../packages/refdata/test/fixtures/cty-older.dat?raw';
import newerText from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { registerContest } from '../src/refdata/contest-policy.js';
import { JOBS } from '../src/refdata/registry.js';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { HOUR } from './helpers.js';

export { newerText, olderText };
export const store = () => createD1RefStore(env.DB);

/** A copy of the newer file under a later version marker. */
export const withVersion = (text: string, marker: string) => text.replace(/=VER\d{8}/, `=${marker}`);

/** Runs the scheduled job hourly from `start` until staging is clear (max 10 runs); returns the job names run. */
export async function runUntilIdle(start: number, fetchFn: typeof fetch, cfg: Record<string, unknown> = {}): Promise<string[]> {
  const ran: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = await runRefdataJobs({ ...env, ...cfg }, start + i * HOUR, { fetch: fetchFn, jobs: JOBS });
    ran.push(`${r.job}:${r.outcome}`);
    if (r.job !== 'country-stage' && r.job !== 'country-check') break;
    if (r.job === 'country-check' && r.outcome !== 'staged') break;
    if (r.job === 'country-stage' && !['parsing', 'parsed', 'diffing', 'diffed'].includes(r.outcome)) break;
  }
  return ran;
}

/** A contest from the WAE 2027 preset under another id and country policy, registered open. */
export async function openContest(id: string, now: number, over: Partial<Contest> = {}): Promise<void> {
  const c = { ...(wae2027 as unknown as Contest), id, ...over };
  await registerContest(store(), { contest: c, status: 'open', now });
}
