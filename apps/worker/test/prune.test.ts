/** 003 T065 (FR-033): the weekly prune never deletes versions a contest uses. */
import { describe, expect, it } from 'vitest';
import { pruneJob } from '../src/refdata/prune.js';
import { openContest, store } from './country-helpers.js';
import { DAY, JAN_15 } from './helpers.js';

const addVersion = async (id: string, retrievedAt: number, previousId: string | null = null) => {
  const s = store();
  await s.batch([
    s.insertVersionStmt({
      id,
      marker: `VER${id.replaceAll('-', '')}`,
      sourceUrl: 'u',
      retrievedAt,
      sha256: 'h',
      entityCount: 1,
      prefixCount: 1,
      exactCount: 0,
      compiledJson: '{}',
      summaryJson: '{"from":"x"}',
      previousId,
    }),
  ]);
};

describe('prune', () => {
  it('deletes old unused versions, never used, pinned or latest ones', async () => {
    const NOW = JAN_15 + 400 * DAY;
    await addVersion('2026-01-01', JAN_15 - 300 * DAY);
    await addVersion('2026-02-01', JAN_15 - 270 * DAY, '2026-01-01');
    await addVersion('2026-03-01', JAN_15 - 240 * DAY, '2026-02-01');
    await addVersion('2026-04-01', JAN_15 - 210 * DAY, '2026-03-01');
    await addVersion('2027-12-01', NOW - 10 * DAY, '2026-04-01');
    const s = store();
    // A contest that used 2026-02-01, and one pinned to 2026-03-01.
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'used',
        countryPolicy: 'follow',
        pinnedVersion: null,
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 1,
        status: 'closed',
      }),
      s.appliedStmt({ contestId: 'used', kind: 'country', name: 'country', version: '2026-02-01', appliedAt: 1 }),
    ]);
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'pinned',
        countryPolicy: 'pinned',
        pinnedVersion: '2026-03-01',
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 1,
        status: 'draft',
      }),
    ]);
    const r = await pruneJob({ store: s, now: NOW });
    expect(r.counts.versions).toBe(2);
    expect((await s.listVersions()).map((v) => v.id)).toEqual(['2026-02-01', '2026-03-01', '2027-12-01']);
    // A kept version whose predecessor was pruned keeps its summary.
    expect(await s.getVersion('2027-12-01')).toMatchObject({ previousId: null, summaryJson: '{"from":"x"}' });
  });

  it('keeps recent versions even when unused', async () => {
    await addVersion('2027-01-01', JAN_15 - 100 * DAY);
    await addVersion('2027-01-15', JAN_15);
    await pruneJob({ store: store(), now: JAN_15 });
    expect((await store().listVersions()).map((v) => v.id)).toEqual(['2027-01-01', '2027-01-15']);
  });

  it('deletes rescore requests done more than 90 days ago, and staging stuck for a week', async () => {
    await openContest('wae', JAN_15);
    const s = store();
    await s.batch([
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.putStagingStmt({
        marker: 'VER20270101',
        sourceUrl: 'u',
        retrievedAt: JAN_15,
        etag: null,
        lastModified: null,
        rawText: 'x',
        sha256: null,
        stage: 'fetched',
        versionId: null,
        cursor: null,
      }),
    ]);
    const [a, b] = await s.rescoreRequests();
    await s.batch([s.markRescoreDoneStmt(a!.id, JAN_15), s.markRescoreDoneStmt(b!.id, JAN_15 + 95 * DAY)]);
    await pruneJob({ store: s, now: JAN_15 + 100 * DAY });
    expect((await s.rescoreRequests()).map((r) => r.doneAt)).toEqual([JAN_15 + 95 * DAY, null]);
    expect(await s.getStaging()).toBeNull();
  });
});
