/** 003 T063: versions in force and the engine snapshot for a contest at any moment (FR-030, FR-031). */
import type { Contest } from '@worked-all/rules-engine';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { describe, expect, it, vi } from 'vitest';
import wac2015 from '../../../contests/presets/wac-2015.json';
import { clearCountryTableCache, listMembersAt, listSizes, refDataFor, registerContest, versionsInForce } from '../src/refdata/contest-policy.js';
import { addOverride } from '../src/refdata/lists.js';
import { runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { env } from 'cloudflare:test';
import { newerText, olderText, openContest, runUntilIdle, store } from './country-helpers.js';
import { DAY, HOUR, JAN_15 } from './helpers.js';
import { csv, runSync, sheet } from './members-helpers.js';

const ok = (body: string) => ({ status: 200, body });
const idle = Object.fromEntries(
  ['country-stage', 'country-check', 'members-sync', 'invited-sync', 'prune', 'scoring', 'snapshot'].map((j) => [
    j,
    async () => ({ outcome: 'ok', counts: {} }),
  ]),
) as unknown as JobHandlers;
const BASE = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE'];

async function seed() {
  // Members first: the sync helper postpones the other jobs, and the country check must stay due.
  await runSync(JAN_15 - 10 * DAY, csv(sheet(BASE)));
  const s = store();
  await s.batch([s.jobStateStmt({ job: 'country-check', nextRunAt: 0, lastRunAt: 0, lastStatus: 'ok' })]);
  await runUntilIdle(JAN_15 - 10 * DAY, fakeFetch([ok(olderText)]));
}

describe('versionsInForce', () => {
  it('gives the latest version applied at or before the moment asked', async () => {
    await seed();
    await openContest('wae', JAN_15);
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(newerText)]));
    await runSync(JAN_15 + DAY, csv(sheet([...BASE, 'G0FFF'])));
    const s = store();
    expect(await versionsInForce(s, 'wae', JAN_15)).toMatchObject({ country: '2026-11-30', lists: { members: 'members@1', invited: 'invited@0' } });
    expect(await versionsInForce(s, 'wae', JAN_15 + 2 * DAY)).toMatchObject({ country: '2027-01-15', lists: { members: 'members@2' } });
  });

  it('keeps a pinned contest on its pinned versions', async () => {
    await seed();
    await openContest('pinned', JAN_15, { referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30', lists: { members: 'pinned' } } });
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(newerText)]));
    await runSync(JAN_15 + DAY, csv(sheet([...BASE, 'G0FFF'])));
    expect(await versionsInForce(store(), 'pinned', JAN_15 + 2 * DAY)).toMatchObject({ country: '2026-11-30', lists: { members: 'members@1' } });
  });

  it('never moves a frozen contest past the versions in force when uploads closed', async () => {
    await seed();
    await openContest('closed', JAN_15, { period: { start: '2027-01-01T00:00:00Z', end: '2027-01-10T00:00:00Z', uploadsCloseAt: '2027-01-15T13:00:00Z' } });
    await runRefdataJobs({ ...env }, JAN_15 + 2 * HOUR, { jobs: idle });
    await runUntilIdle(JAN_15 + 6 * HOUR, fakeFetch([ok(newerText)]));
    const v = await versionsInForce(store(), 'closed', JAN_15 + 30 * DAY);
    expect(v).toMatchObject({ country: '2026-11-30', lists: { members: 'members@1' }, at: Date.UTC(2027, 0, 15, 13) / 1000 });
  });

  it('includes shipped lists at their recorded versions', async () => {
    await seed();
    await registerContest(store(), { contest: wac2015 as unknown as Contest, status: 'open', now: JAN_15 });
    const v = await versionsInForce(store(), 'wac-2015', JAN_15);
    expect(v.lists).toEqual({ members: 'members@1', 'uk-counties-2015': 'uk-counties-2015@1' });
    const ref = await refDataFor(store(), 'wac-2015', JAN_15);
    expect(ref.lists['uk-counties-2015']!.entries).toHaveLength(88);
  });
});

describe('refDataFor', () => {
  it('builds the engine snapshot at the recorded versions, members dated from their periods', async () => {
    await seed();
    await openContest('wae', JAN_15);
    await addOverride(store(), { list: 'members', call: 'M7NEW', from: JAN_15 + 5 * DAY, reason: 'joined', author: 'o', now: JAN_15 + 5 * DAY });
    const before = await refDataFor(store(), 'wae', JAN_15 + DAY);
    const after = await refDataFor(store(), 'wae', JAN_15 + 6 * DAY);
    expect(before.lists.members!.version).toBe('members@1');
    expect(before.lists.members!.entries.map((e) => e.value)).toEqual(BASE);
    expect(after.lists.members!.version).toBe('members@2');
    expect(after.lists.members!.entries.find((e) => e.value === 'M7NEW')).toEqual({ value: 'M7NEW', validFrom: JAN_15 + 5 * DAY });
    expect(after.countryVersion).toBe('2026-11-30');
  });

  it('loads each country table once per isolate', async () => {
    await seed();
    await openContest('wae', JAN_15);
    const s = store();
    const spy = vi.spyOn(s, 'getVersion');
    const a = await refDataFor(s, 'wae', JAN_15);
    const compiledReads = () => spy.mock.calls.filter((c) => c[1]?.compiled).length;
    const first = compiledReads();
    const b = await refDataFor(s, 'wae', JAN_15);
    expect(compiledReads()).toBe(first);
    expect(b.countryTable).toBe(a.countryTable);
  });

  it('reads a country table into a cold isolate in one query', async () => {
    await seed();
    await openContest('wae', JAN_15);
    clearCountryTableCache();
    const s = store();
    const spy = vi.spyOn(s, 'getVersion');
    await refDataFor(s, 'wae', JAN_15);
    expect(spy.mock.calls).toEqual([['2026-11-30', { compiled: true }]]);
  });

  it('refuses a contest with no country file applied', async () => {
    await openContest('empty', JAN_15);
    await expect(refDataFor(store(), 'empty', JAN_15)).rejects.toMatchObject({ code: 'REFDATA_VERSION_MISSING' });
  });
});

describe('list reads', () => {
  it('sizes for public pages, and members at a date for signed-in readers', async () => {
    await seed();
    await addOverride(store(), { list: 'members', call: 'M7NEW', from: JAN_15, reason: 'joined', author: 'o', now: JAN_15 });
    expect(await listSizes(store())).toMatchObject({
      members: 6,
      invited: 0,
      'uk-counties-2015': 88,
      'uk-ei-squares': 49,
      'parishes-2023': 20,
      'uk-postcode-areas': 121,
    });
    expect((await listMembersAt(store(), 'members', JAN_15 - DAY)).map((m) => m.value)).toEqual(BASE);
    expect((await listMembersAt(store(), 'members', JAN_15)).map((m) => m.value)).toContain('M7NEW');
    await expect(listMembersAt(store(), 'nonesuch', JAN_15)).rejects.toMatchObject({ code: 'REFDATA_LIST_NOT_FOUND' });
  });
});
