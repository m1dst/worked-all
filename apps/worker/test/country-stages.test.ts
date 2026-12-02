/** 003 T027: the staged country-file update applies to following open contests only (US1 scenarios 1–4). */
import { env } from 'cloudflare:test';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { loadCompiledTable, lookup } from '@sdarc/radio-kit/dxcc';
import { describe, expect, it } from 'vitest';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';
import { newerText, olderText, openContest, runUntilIdle, store } from './country-helpers.js';
import { HOUR, JAN_15 } from './helpers.js';

const ok = (body: string, headers: Record<string, string> = {}) => ({ status: 200, body, headers });

async function seedOlder(at: number) {
  await runUntilIdle(at, fakeFetch([ok(olderText, { ETag: '"v1"', 'Last-Modified': 'Mon, 30 Nov 2026 10:00:00 GMT' })]));
}

describe('country-file stages', () => {
  it('accepts the first file and stores it with source, time, hash, counts and compiled table', async () => {
    const ran = await runUntilIdle(JAN_15, fakeFetch([ok(olderText)]));
    expect(ran).toEqual([
      'country-check:staged',
      'country-stage:parsing',
      'country-stage:parsing',
      'country-stage:parsed',
      'country-stage:diffing',
      'country-stage:diffed',
      'country-stage:applied',
    ]);
    const v = await store().getVersion('2026-11-30', { compiled: true });
    expect(v).toMatchObject({
      marker: 'VER20261130',
      sourceUrl: 'https://www.country-files.com/cty/cty.dat',
      retrievedAt: JAN_15,
      entityCount: 16,
      previousId: null,
    });
    expect(v!.sha256).toMatch(/^[0-9a-f]{64}$/);
    const table = loadCompiledTable(JSON.parse(v!.compiledJson!));
    expect(lookup(table, 'DL1ABC')).toMatchObject({ kind: 'entity', continent: 'EU' });
    expect(await store().getStaging()).toBeNull();
  });

  it('runs one stage per invocation, persisting each before the next', async () => {
    await runRefdataJobs({ ...env }, JAN_15, { fetch: fakeFetch([ok(olderText)]), jobs: JOBS });
    expect((await store().getStaging())?.stage).toBe('fetched');
    await runRefdataJobs({ ...env }, JAN_15 + HOUR, { jobs: JOBS });
    expect(await store().getStaging()).toMatchObject({ stage: 'fetched', cursor: expect.stringContaining('cty-compiled') });
    await runRefdataJobs({ ...env }, JAN_15 + HOUR, { jobs: JOBS });
    expect((await store().getStaging())?.cursor?.split('\n')).toHaveLength(2);
    await runRefdataJobs({ ...env }, JAN_15 + HOUR, { jobs: JOBS });
    expect(await store().getStaging()).toMatchObject({ stage: 'parsed', versionId: '2026-11-30', rawText: null, cursor: null });
    await runRefdataJobs({ ...env }, JAN_15 + 2 * HOUR, { jobs: JOBS });
    expect(await store().getStaging()).toMatchObject({ stage: 'parsed', cursor: expect.stringContaining('affectedPrefixes') });
    await runRefdataJobs({ ...env }, JAN_15 + 3 * HOUR, { jobs: JOBS });
    expect((await store().getStaging())?.stage).toBe('diffed');
    await runRefdataJobs({ ...env }, JAN_15 + 4 * HOUR, { jobs: JOBS });
    expect(await store().getStaging()).toBeNull();
  });

  it('sends the previous ETag and Last-Modified, and records not-modified without a refusal', async () => {
    await seedOlder(JAN_15);
    const f = fakeFetch([{ status: 304 }]);
    const r = await runRefdataJobs({ ...env }, JAN_15 + 6 * HOUR, { fetch: f, jobs: JOBS });
    expect(r).toMatchObject({ job: 'country-check', outcome: 'not-modified' });
    expect(f.calls[0]!.headers.get('If-None-Match')).toBe('"v1"');
    expect(f.calls[0]!.headers.get('If-Modified-Since')).toBe('Mon, 30 Nov 2026 10:00:00 GMT');
    expect(await store().listRefusals()).toEqual([]);
  });

  it('stores a newer version with its change summary (scenario 1)', async () => {
    await seedOlder(JAN_15);
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(newerText)]));
    const v = await store().getVersion('2027-01-15');
    expect(v).toMatchObject({ previousId: '2026-11-30', retrievedAt: JAN_15 + 6 * HOUR });
    const summary = JSON.parse(v!.summaryJson!);
    expect(summary).toMatchObject({
      from: '2026-11-30',
      to: '2027-01-15',
      entitiesAdded: [{ primaryPrefix: 'Z6', name: 'Kosovo' }],
      entitiesRemoved: [{ primaryPrefix: 'IT9', name: 'Sicily' }],
      exactAdded: ['G4XYZ'],
      exactRemoved: ['MM0ZET'],
    });
    expect(summary.continentMoves[0]).toMatchObject({ match: 'R9X', fromContinent: 'AS', toContinent: 'EU' });
  });

  it('applies the update to open following contests: version, changelog and rescore request (scenario 2)', async () => {
    await seedOlder(JAN_15);
    await openContest('follow', JAN_15);
    const t = JAN_15 + 6 * HOUR;
    await runUntilIdle(t, fakeFetch([ok(newerText)]));
    const s = store();
    expect((await s.applied('follow')).filter((a) => a.kind === 'country').map((a) => a.version)).toEqual(['2026-11-30', '2027-01-15']);
    const [entry] = await s.changelog('follow');
    expect(entry).toMatchObject({ kind: 'country-file' });
    expect(entry!.text).toMatch(/^Country file updated to 2027-01-15 \(from 2026-11-30\): .*R9X now Europe/);
    expect(JSON.parse(entry!.detailJson!)).toMatchObject({ from: '2026-11-30', to: '2027-01-15' });
    const [req] = await s.rescoreRequests({ contestId: 'follow' });
    expect(JSON.parse(req!.detailJson)).toEqual({
      from: '2026-11-30',
      to: '2027-01-15',
      prefixes: ['IT9', 'IW9', 'PA', 'PB', 'R9X', 'Z6'],
      exact: ['G4XYZ', 'MM0ZET'],
    });
  });

  it('leaves pinned contests, frozen contests and drafts alone (scenarios 3 and 4)', async () => {
    await seedOlder(JAN_15);
    await openContest('pinned', JAN_15, { referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30' } });
    await openContest('closed', JAN_15, { period: { start: '2027-01-01T00:00:00Z', end: '2027-01-10T00:00:00Z', uploadsCloseAt: '2027-01-15T13:00:00Z' } });
    const draft = {
      ...(await store().getPolicy('pinned'))!,
      contestId: 'draft',
      countryPolicy: 'follow' as const,
      pinnedVersion: null,
      status: 'draft' as const,
    };
    await store().batch([store().upsertPolicyStmt(draft)]);
    // Uploads for "closed" close at 13:00; the newer file arrives at 18:00.
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(newerText)]));
    for (const id of ['pinned', 'closed', 'draft']) {
      expect(
        (await store().applied(id)).filter((a) => a.version === '2027-01-15'),
        id,
      ).toEqual([]);
      expect(await store().changelog(id), id).toEqual([]);
      expect(await store().rescoreRequests({ contestId: id }), id).toEqual([]);
    }
    expect((await store().getPolicy('closed'))?.frozenAt).toBe(Date.UTC(2027, 0, 15, 13) / 1000);
  });
});
