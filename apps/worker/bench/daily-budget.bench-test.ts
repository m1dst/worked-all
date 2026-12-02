/**
 * 003 T075 (SC-006, FR-050): a day of scheduled reference-data work against the Free plan's D1
 * limits. A normal day must write at most 10,000 rows (10% of the 100,000 daily allowance), and no
 * invocation may exceed 45 queries (D1 allows 50; a batch counts as one). Rows written are D1's
 * own `rows_written` figures, which include index updates.
 */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import olderText from '../../../packages/refdata/test/fixtures/cty-older.dat?raw';
import newerText from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { registerContest } from '../src/refdata/contest-policy.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';
import { countingDb } from '../test/helpers.js';

const HOUR = 3_600;
const DAY0 = Date.UTC(2027, 2, 1) / 1000; // 00:00 UTC
const calls = (n: number, offset = 0) =>
  Array.from(
    { length: n },
    (_, i) =>
      `G${(i + offset) % 10}${String.fromCharCode(65 + ((i + offset) % 26), 65 + (Math.floor((i + offset) / 26) % 26), 65 + (Math.floor((i + offset) / 676) % 26))}`,
  );
const sheet = (cs: string[]) => `Name,Callsign,Email\n${cs.map((c, i) => `Person ${i},${c},p${i}@example.test`).join('\n')}\n`;

/** Runs 24 hourly invocations from `start`, answering each fetch with `respond(url)`. */
async function day(start: number, respond: (url: string) => { status: number; body?: string }) {
  const c = countingDb(env.DB);
  const cfg = {
    ...env,
    DB: c.db,
    MEMBERS_CSV_URL: 'https://sheet.example.test/members.csv',
    INVITED_CSV_URLS: JSON.stringify({ ANDOVER: 'https://andover.example.test/list.csv' }),
  };
  const fetchFn = (async (input: RequestInfo | URL) => {
    const r = respond(String(input instanceof Request ? input.url : input));
    return new Response(r.body ?? null, { status: r.status });
  }) as typeof fetch;
  const perInvocation: number[] = [];
  for (let h = 0; h < 24; h++) {
    const before = c.queries();
    await runRefdataJobs(cfg, start + h * HOUR + 23 * 60, { fetch: fetchFn, jobs: JOBS });
    perInvocation.push(c.queries() - before);
  }
  return { rowsWritten: c.rowsWritten(), maxQueries: Math.max(...perInvocation) };
}

describe('daily D1 budget', () => {
  it('a heavy first day and a normal day stay within the Free plan', async () => {
    const s = createD1RefStore(env.DB);
    // 20 open contests following everything.
    for (let i = 0; i < 20; i++)
      await registerContest(s, { contest: { ...(wae2027 as unknown as Contest), id: `wae-${i}` }, status: 'open', now: DAY0 - 2 * 86_400 });

    // Heavy day: first country file, first members sync of 5,000, first invited sync.
    const members5000 = calls(5_000);
    const heavy = await day(DAY0 - 86_400, (url) =>
      url.includes('country-files')
        ? { status: 200, body: olderText }
        : url.includes('andover')
          ? { status: 200, body: sheet(calls(50, 9_000)) }
          : { status: 200, body: sheet(members5000) },
    );

    // Heavy day 2: a new country file applied to all 20 contests (and the sheet unchanged).
    const update = await day(DAY0, (url) =>
      url.includes('country-files')
        ? { status: 200, body: newerText }
        : url.includes('andover')
          ? { status: 200, body: sheet(calls(50, 9_000)) }
          : { status: 200, body: sheet(members5000) },
    );

    // Normal day: country file unchanged (304), 10 members change, the invited list unchanged.
    const normal = await day(DAY0 + 86_400, (url) =>
      url.includes('country-files')
        ? { status: 304 }
        : url.includes('andover')
          ? { status: 200, body: sheet(calls(50, 9_000)) }
          : { status: 200, body: sheet([...members5000.slice(5), ...calls(5, 20_000)]) },
    );

    console.log(
      `[budget] rows written: first day ${heavy.rowsWritten}, update day ${update.rowsWritten}, normal day ${normal.rowsWritten}; max queries per invocation ${Math.max(heavy.maxQueries, update.maxQueries, normal.maxQueries)}`,
    );
    expect(normal.rowsWritten).toBeLessThanOrEqual(10_000);
    expect(update.rowsWritten).toBeLessThanOrEqual(10_000);
    expect(heavy.rowsWritten).toBeLessThan(100_000);
    for (const d of [heavy, update, normal]) expect(d.maxQueries).toBeLessThanOrEqual(45);
    expect(await s.countOpen('members')).toBe(5_000);
  });
});
