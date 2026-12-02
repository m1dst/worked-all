/** 003 T018: the D1 store round-trips every record and applies batches atomically. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { countingDb } from './helpers.js';

const store = () => createD1RefStore(env.DB);

const version = (id: string, previousId: string | null = null) => ({
  id,
  marker: `VER${id.replaceAll('-', '')}`,
  sourceUrl: 'https://example.test/cty.dat',
  retrievedAt: 1_000,
  sha256: 'ab'.repeat(32),
  entityCount: 346,
  prefixCount: 4_819,
  exactCount: 2_783,
  compiledJson: '{"format":"radio-kit/cty-compiled@1"}',
  summaryJson: null,
  previousId,
});

describe('D1 store', () => {
  it('stores country versions; compiled JSON only when asked for', async () => {
    const s = store();
    await s.batch([s.insertVersionStmt(version('2026-11-30')), s.insertVersionStmt(version('2027-01-15', '2026-11-30'))]);
    expect((await s.latestVersion())?.id).toBe('2027-01-15');
    expect((await s.latestVersion())?.compiledJson).toBeUndefined();
    expect((await s.getVersion('2026-11-30', { compiled: true }))?.compiledJson).toContain('cty-compiled');
    await s.batch([s.setSummaryStmt('2027-01-15', '{"x":1}', '2026-11-30')]);
    expect(await s.getVersion('2027-01-15')).toMatchObject({ summaryJson: '{"x":1}', previousId: '2026-11-30', entityCount: 346 });
    expect((await s.listVersions()).map((v) => v.id)).toEqual(['2026-11-30', '2027-01-15']);
  });

  it('stores a compiled table larger than D1’s 100 KB statement limit as a bound value', async () => {
    const s = store();
    const big = `{"pad":"${'x'.repeat(300_000)}"}`;
    await s.batch([s.insertVersionStmt({ ...version('2026-11-30'), compiledJson: big })]);
    expect((await s.getVersion('2026-11-30', { compiled: true }))?.compiledJson?.length).toBe(big.length);
  });

  it('keeps one staging row and advances it', async () => {
    const s = store();
    await s.batch([
      s.putStagingStmt({
        marker: 'VER20270115',
        sourceUrl: 'u',
        retrievedAt: 5,
        etag: '"e"',
        lastModified: null,
        rawText: 'raw',
        sha256: null,
        stage: 'fetched',
        versionId: null,
        cursor: null,
      }),
    ]);
    await s.batch([s.advanceStagingStmt('parsed', { versionId: '2027-01-15', dropRaw: true })]);
    expect(await s.getStaging()).toMatchObject({ stage: 'parsed', versionId: '2027-01-15', rawText: null, etag: '"e"' });
    await s.batch([s.deleteStagingStmt()]);
    expect(await s.getStaging()).toBeNull();
  });

  it('records refusals, truncating detail to 300 characters', async () => {
    const s = store();
    await s.batch([s.addRefusalStmt({ at: 10, reason: 'not-newer', seenMarker: 'VER20261130', detail: 'y'.repeat(400) })]);
    const [r] = await s.listRefusals();
    expect(r).toMatchObject({ reason: 'not-newer', seenMarker: 'VER20261130' });
    expect(r!.detail).toHaveLength(300);
  });

  it('opens and closes periods with revisions, and bumps revisions only from the expected one', async () => {
    const s = store();
    await s.batch([
      s.bumpRevisionStmt('members', 1, 100),
      s.openPeriodStmt({ list: 'members', value: 'G0ABC', grp: '', validFrom: 0, openedRev: 1, openedBy: 'sync:1' }),
    ]);
    const [open] = await s.openPeriods('members');
    expect(open).toMatchObject({ value: 'G0ABC', grp: '', validFrom: 0 });
    await s.batch([s.bumpRevisionStmt('members', 2, 200), s.closePeriodStmt({ id: open!.id, at: 200, closedRev: 2, closedBy: 'sync:2' })]);
    expect(await s.periods('members', 'G0ABC')).toEqual([
      expect.objectContaining({ validFrom: 0, validTo: 200, openedRev: 1, closedRev: 2, openedBy: 'sync:1', closedBy: 'sync:2' }),
    ]);
    expect(await s.getList('members')).toMatchObject({ revision: 2, updatedAt: 200 });
    expect(await s.countOpen('members')).toBe(0);
  });

  it('applies a batch atomically: one failing statement leaves nothing written', async () => {
    const s = store();
    const dup = { list: 'members', value: 'G0ABC', grp: '', validFrom: 0, openedRev: 1, openedBy: 't' };
    await expect(s.batch([s.bumpRevisionStmt('members', 1, 1), s.openPeriodStmt(dup), s.openPeriodStmt(dup)])).rejects.toThrow();
    expect(await s.getList('members')).toMatchObject({ revision: 0 });
    expect(await s.periods('members')).toEqual([]);
  });

  it('stores overrides and withdraws them', async () => {
    const s = store();
    const id = await s.insertOverride({
      list: 'members',
      value: 'M7NEW',
      grp: '',
      action: 'add',
      effectiveFrom: 50,
      reason: 'joined 3 March',
      author: 'organiser@club',
      createdAt: 60,
    });
    expect(await s.activeOverrides('members')).toEqual([
      expect.objectContaining({ id, value: 'M7NEW', action: 'add', effectiveFrom: 50, reason: 'joined 3 March' }),
    ]);
    await s.batch([s.withdrawOverrideStmt(id, 70, 'organiser@club')]);
    expect(await s.activeOverrides('members')).toEqual([]);
    expect(await s.getOverride(id)).toMatchObject({ withdrawnAt: 70, withdrawnBy: 'organiser@club' });
  });

  it('records sync runs through their states', async () => {
    const s = store();
    const id = await s.insertSyncRun({ list: 'members', source: 'members-csv', startedAt: 1 });
    await s.batch([
      s.finishSyncRunStmt(id, { status: 'held', finishedAt: 2, reason: 'too-many-removals', counts: { rowsRead: 10, removed: 5 }, planJson: '{}' }),
    ]);
    expect(await s.getSyncRun(id)).toMatchObject({ status: 'held', rowsRead: 10, removed: 5, reason: 'too-many-removals', planJson: '{}' });
    await s.batch([s.supersedeHeldStmt('members', 'members-csv')]);
    expect((await s.syncRuns('members'))[0]).toMatchObject({ id, status: 'superseded' });
  });

  it('stores contest policies, freezes at the close time, and lists live contests', async () => {
    const s = store();
    const base = {
      countryPolicy: 'follow' as const,
      pinnedVersion: null,
      membershipAt: 'qso' as const,
      listPolicies: { members: { policy: 'follow' as const } },
      status: 'open' as const,
    };
    await s.batch([s.upsertPolicyStmt({ ...base, contestId: 'a', uploadsCloseAt: 100 }), s.upsertPolicyStmt({ ...base, contestId: 'b', uploadsCloseAt: 500 })]);
    await s.batch([s.freezeStmt(200)]);
    expect((await s.getPolicy('a'))?.frozenAt).toBe(100);
    expect((await s.getPolicy('b'))?.frozenAt).toBeNull();
    expect((await s.liveContests()).map((p) => p.contestId)).toEqual(['b']);
    expect((await s.getPolicy('b'))?.listPolicies).toEqual({ members: { policy: 'follow' } });
  });

  it('records applied versions, changelog entries, rescore requests, job state and audit', async () => {
    const s = store();
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'a',
        countryPolicy: 'follow',
        pinnedVersion: null,
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 100,
        status: 'open',
      }),
      s.appliedStmt({ contestId: 'a', kind: 'country', name: 'country', version: '2027-01-15', appliedAt: 5 }),
      s.changelogStmt({ contestId: 'a', at: 5, kind: 'country-file', text: 'Country file updated', detail: { from: 'x' } }),
      s.rescoreStmt({ contestId: 'a', kind: 'country', detail: { from: 'x', to: 'y' }, createdAt: 5 }),
      s.jobStateStmt({ job: 'country-check', nextRunAt: 99, lastRunAt: 5, lastStatus: 'ok' }),
      s.auditStmt({ at: 5, actor: 'system', action: 'country.check', target: 'country', detail: { n: 1 } }),
    ]);
    expect(await s.applied('a')).toEqual([{ contestId: 'a', kind: 'country', name: 'country', version: '2027-01-15', appliedAt: 5 }]);
    expect((await s.changelog('a'))[0]).toMatchObject({ kind: 'country-file', detailJson: '{"from":"x"}' });
    expect((await s.rescoreRequests({ pendingOnly: true }))[0]).toMatchObject({ contestId: 'a', detailJson: '{"from":"x","to":"y"}', doneAt: null });
    expect((await s.jobStates()).get('country-check')).toMatchObject({ nextRunAt: 99, lastStatus: 'ok' });
    expect((await s.audit())[0]).toMatchObject({ actor: 'system', action: 'country.check', detailJson: '{"n":1}' });
    expect(await s.versionsInUse()).toEqual(new Set(['2027-01-15']));
  });

  it('counts a batch as one query and reads as one each', async () => {
    const c = countingDb(env.DB);
    const s = createD1RefStore(c.db);
    await s.batch([
      s.bumpRevisionStmt('members', 1, 1),
      s.openPeriodStmt({ list: 'members', value: 'G0ABC', grp: '', validFrom: 0, openedRev: 1, openedBy: 't' }),
      s.openPeriodStmt({ list: 'members', value: 'G0ABD', grp: '', validFrom: 0, openedRev: 1, openedBy: 't' }),
    ]);
    expect(c.queries()).toBe(1);
    // D1's rows_written includes index updates, so three inserts count at least three rows.
    expect(c.rowsWritten()).toBeGreaterThanOrEqual(3);
    await s.openPeriods('members');
    await s.getList('members');
    expect(c.queries()).toBe(3);
  });
});
