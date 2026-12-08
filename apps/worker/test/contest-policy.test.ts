/** 003 T022: contest registration, freezing and the open check (FR-005, FR-006). */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { assertCanOpen, registerContest } from '../src/refdata/contest-policy.js';
import { runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { JAN_15 } from './helpers.js';

const store = () => createD1RefStore(env.DB);
const contest = (over: Partial<Contest> = {}): Contest => ({ ...(wae2027 as unknown as Contest), ...over });
const idle: JobHandlers = Object.fromEntries(
  ['country-stage', 'country-check', 'members-sync', 'invited-sync', 'prune', 'scoring', 'snapshot'].map((j) => [
    j,
    async () => ({ outcome: 'ok', counts: {} }),
  ]),
) as unknown as JobHandlers;

const addVersion = (id: string) => {
  const s = store();
  return s.batch([
    s.insertVersionStmt({
      id,
      marker: `VER${id.replaceAll('-', '')}`,
      sourceUrl: 'u',
      retrievedAt: 1,
      sha256: 'h',
      entityCount: 1,
      prefixCount: 1,
      exactCount: 0,
      compiledJson: '{}',
      summaryJson: null,
      previousId: null,
    }),
  ]);
};

describe('registerContest', () => {
  it('stores the policy a rules document declares, with defaults', async () => {
    await registerContest(store(), { contest: contest(), status: 'draft', now: JAN_15 });
    expect(await store().getPolicy('wae-2027')).toEqual({
      contestId: 'wae-2027',
      countryPolicy: 'follow',
      pinnedVersion: null,
      membershipAt: 'qso',
      listPolicies: { invited: { policy: 'follow' }, members: { policy: 'follow' } },
      uploadsCloseAt: Date.UTC(2027, 11, 5) / 1000,
      status: 'draft',
      frozenAt: null,
    });
  });

  it('records a pinned country version, membership judged now, and pinned lists at their current revision', async () => {
    const s = store();
    await s.batch([s.bumpRevisionStmt('members', 1, 1), s.bumpRevisionStmt('members', 2, 2)]);
    await registerContest(s, {
      contest: contest({
        referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30', lists: { members: 'pinned' } },
        entry: { ...contest().entry, membershipAt: 'now' },
      }),
      status: 'draft',
      now: JAN_15,
    });
    expect(await s.getPolicy('wae-2027')).toMatchObject({
      countryPolicy: 'pinned',
      pinnedVersion: '2026-11-30',
      membershipAt: 'now',
      listPolicies: { members: { policy: 'pinned', version: 'members@2' }, invited: { policy: 'follow' } },
    });
  });

  it('replaces a draft’s policy when it is amended', async () => {
    await registerContest(store(), { contest: contest(), status: 'draft', now: JAN_15 });
    await registerContest(store(), { contest: contest({ entry: { ...contest().entry, membershipAt: 'now' } }), status: 'draft', now: JAN_15 });
    expect((await store().getPolicy('wae-2027'))?.membershipAt).toBe('now');
  });

  it('refuses a pinned country file without a version, and an unknown list', async () => {
    await expect(
      registerContest(store(), { contest: contest({ referenceData: { countryFile: 'pinned' } }), status: 'draft', now: JAN_15 }),
    ).rejects.toMatchObject({ code: 'REFDATA_INVALID' });
    const unknown = contest({ entry: { ...contest().entry, entrants: { callsign: { inList: 'nonesuch' } } as Contest['entry']['entrants'] } });
    await expect(registerContest(store(), { contest: unknown, status: 'draft', now: JAN_15 })).rejects.toMatchObject({ code: 'REFDATA_LIST_NOT_FOUND' });
  });

  it('refuses to open a contest pinned to a missing country version, and records versions in force when it opens', async () => {
    const pinned = contest({ referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30' } });
    await expect(registerContest(store(), { contest: pinned, status: 'open', now: JAN_15 })).rejects.toMatchObject({ code: 'REFDATA_VERSION_MISSING' });
    await addVersion('2026-11-30');
    await addVersion('2027-01-15');
    await registerContest(store(), { contest: pinned, status: 'open', now: JAN_15 });
    expect(await store().applied('wae-2027')).toEqual([
      { contestId: 'wae-2027', kind: 'country', name: 'country', version: '2026-11-30', appliedAt: JAN_15 },
      { contestId: 'wae-2027', kind: 'list', name: 'invited', version: 'invited@0', appliedAt: JAN_15 },
      { contestId: 'wae-2027', kind: 'list', name: 'members', version: 'members@0', appliedAt: JAN_15 },
    ]);
  });

  it('applies the latest country version to a following contest when it opens', async () => {
    await addVersion('2026-11-30');
    await addVersion('2027-01-15');
    await registerContest(store(), { contest: contest(), status: 'open', now: JAN_15 });
    expect((await store().applied('wae-2027')).find((a) => a.kind === 'country')?.version).toBe('2027-01-15');
  });

  it('refuses changes to a frozen contest', async () => {
    await registerContest(store(), { contest: contest(), status: 'open', now: JAN_15 });
    await runRefdataJobs({ ...env }, Date.UTC(2027, 11, 6) / 1000, { jobs: idle });
    await expect(registerContest(store(), { contest: contest(), status: 'open', now: JAN_15 })).rejects.toMatchObject({ code: 'REFDATA_FROZEN' });
  });
});

describe('freeze', () => {
  it('sets frozen_at once uploads have closed and never clears it', async () => {
    await registerContest(store(), { contest: contest(), status: 'open', now: JAN_15 });
    const close = Date.UTC(2027, 11, 5) / 1000;
    await runRefdataJobs({ ...env }, close - 1, { jobs: idle });
    expect((await store().getPolicy('wae-2027'))?.frozenAt).toBeNull();
    await runRefdataJobs({ ...env }, close + 3600, { jobs: idle });
    expect((await store().getPolicy('wae-2027'))?.frozenAt).toBe(close);
    await runRefdataJobs({ ...env }, close + 7200, { jobs: idle });
    expect((await store().getPolicy('wae-2027'))?.frozenAt).toBe(close);
  });
});

describe('assertCanOpen', () => {
  it('passes a following contest and refuses missing pinned country or list versions', async () => {
    await registerContest(store(), { contest: contest(), status: 'draft', now: JAN_15 });
    await expect(assertCanOpen(store(), 'wae-2027')).resolves.toBeUndefined();

    const s = store();
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'x',
        countryPolicy: 'pinned',
        pinnedVersion: '2020-01-01',
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 1,
        status: 'draft',
      }),
    ]);
    await expect(assertCanOpen(s, 'x')).rejects.toMatchObject({ code: 'REFDATA_VERSION_MISSING', message: expect.stringContaining('2020-01-01') });

    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'y',
        countryPolicy: 'follow',
        pinnedVersion: null,
        membershipAt: 'qso',
        listPolicies: { members: { policy: 'pinned', version: 'members@7' } },
        uploadsCloseAt: 1,
        status: 'draft',
      }),
    ]);
    await expect(assertCanOpen(s, 'y')).rejects.toMatchObject({ code: 'REFDATA_VERSION_MISSING', message: expect.stringContaining('members@7') });
    await expect(assertCanOpen(s, 'nope')).rejects.toMatchObject({ code: 'REFDATA_NOT_FOUND' });
  });
});
