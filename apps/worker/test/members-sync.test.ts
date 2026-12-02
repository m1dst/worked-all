/** 003 T038: the daily members sync (US2; FR-010, FR-013, FR-015, FR-016, FR-018). */
import type { Contest } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { snapshotAt, memberAt } from '@worked-all/refdata';
import { confirmSync } from '../src/refdata/sync-job.js';
import { openContest } from './country-helpers.js';
import { DAY, JAN_15 } from './helpers.js';
import { csv, runSync, sheet, store } from './members-helpers.js';

const BASE = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE', 'G0FFF', 'G0GGG', 'G0HHH', 'G0III', 'G0JJJ'];

describe('members sync', () => {
  it('first sync: every callsign a member from the start of history, with a report', async () => {
    const r = await runSync(JAN_15, csv(sheet([...BASE, 'MOIEP', 'G4AJA/M0PBZ'])));
    expect(r).toMatchObject({ job: 'members-sync', outcome: 'applied' });
    const s = store();
    expect(await s.getList('members')).toMatchObject({ revision: 1 });
    const periods = await s.periods('members');
    expect(periods.map((p) => p.value)).toEqual([...BASE, 'G4AJA'].sort());
    expect(periods.every((p) => p.validFrom === 0 && p.validTo === null && p.openedRev === 1)).toBe(true);
    const [run] = await s.syncRuns('members');
    expect(run).toMatchObject({ status: 'applied', rowsRead: 12, added: 11, removed: 0, rejected: 1, normalised: 1, unchanged: 0 });
    const report = JSON.parse(run!.reportJson!);
    expect(report.rejected).toEqual([{ row: 12, value: 'MOIEP', reason: 'invalid-callsign' }]);
    expect(report.normalised).toEqual([{ row: 13, from: 'G4AJA/M0PBZ', to: 'G4AJA' }]);
  });

  it('dates later joiners and leavers by the sync that found them (scenario 4)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const jun20 = Date.UTC(2027, 5, 20, 3, 23) / 1000;
    await runSync(jun20, csv(sheet([...BASE.slice(1), 'G0ABC'])));
    const periods = await store().periods('members');
    expect(memberAt(periods, 'G0ABC', Date.UTC(2027, 5, 1) / 1000)).toBe(false);
    expect(memberAt(periods, 'G0ABC', Date.UTC(2027, 5, 21) / 1000)).toBe(true);
    expect(memberAt(periods, 'G0AAA', Date.UTC(2027, 5, 1) / 1000)).toBe(true);
    expect(memberAt(periods, 'G0AAA', Date.UTC(2027, 7, 1) / 1000)).toBe(false);
    // Revision 1 still reads as it was.
    expect(snapshotAt('members', periods, 1).entries.map((e) => e.value)).toEqual(BASE);
  });

  it('changes nothing for an unchanged sheet', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await runSync(JAN_15 + DAY, csv(sheet(BASE)));
    expect(await store().getList('members')).toMatchObject({ revision: 1 });
    expect((await store().syncRuns('members'))[0]).toMatchObject({ status: 'applied', added: 0, removed: 0, unchanged: 10 });
  });

  it('holds a sync removing more than a fifth, keeps the list in force, and applies it on confirmation (scenario 6)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const r = await runSync(JAN_15 + DAY, csv(sheet(BASE.slice(0, 7))));
    expect(r.outcome).toBe('held');
    const s = store();
    expect(await s.countOpen('members')).toBe(10);
    const [held] = await s.syncRuns('members');
    expect(held).toMatchObject({ status: 'held', reason: 'too-many-removals', removed: 3 });
    await confirmSync(s, { runId: held!.id, actor: 'organiser@club', reason: 'Three members left in January', now: JAN_15 + 2 * DAY });
    expect(await s.countOpen('members')).toBe(7);
    expect((await s.getSyncRun(held!.id))?.status).toBe('confirmed');
    expect((await s.audit())[0]).toMatchObject({ action: 'sync.confirm', actor: 'organiser@club' });
  });

  it('supersedes a held run when a later sync applies, and refuses to confirm it', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await runSync(JAN_15 + DAY, csv(sheet(BASE.slice(0, 5))));
    const held = (await store().syncRuns('members'))[0]!;
    await runSync(JAN_15 + 2 * DAY, csv(sheet([...BASE, 'G0ZZZ'])));
    expect((await store().getSyncRun(held.id))?.status).toBe('superseded');
    await expect(confirmSync(store(), { runId: held.id, actor: 'o', reason: 'r', now: JAN_15 + 3 * DAY })).rejects.toMatchObject({ code: 'REFDATA_INVALID' });
  });

  it('runs daily, first after 03:00 UTC', async () => {
    const s = store();
    await runSync(JAN_15, csv(sheet(BASE)));
    expect((await s.jobStates()).get('members-sync')?.nextRunAt).toBe(Date.UTC(2027, 0, 16, 3) / 1000);
  });

  it('tells following open contests: list version, changelog (counts only) and a rescore request (FR-018)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await openContest('wae', JAN_15);
    await openContest('pinned', JAN_15, { referenceData: { countryFile: 'follow', lists: { members: 'pinned' } } });
    await runSync(JAN_15 + DAY, csv(sheet([...BASE.slice(1), 'G0ABC'])));
    const s = store();
    expect((await s.applied('wae')).filter((a) => a.name === 'members').map((a) => a.version)).toEqual(['members@1', 'members@2']);
    const [entry] = await s.changelog('wae');
    expect(entry!.text).toBe('The members list was updated (members@2): 1 added, 1 removed.');
    expect(entry!.text + entry!.detailJson).not.toMatch(/G0ABC|G0AAA/);
    const [req] = await s.rescoreRequests({ contestId: 'wae' });
    expect(JSON.parse(req!.detailJson)).toEqual({ list: 'members', revision: 2, values: ['G0AAA', 'G0ABC'] });
    expect(await s.changelog('pinned')).toEqual([]);
    expect(await s.rescoreRequests({ contestId: 'pinned' })).toEqual([]);
  });

  it('leaves a frozen contest untouched (edge case "After close")', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await openContest('closed', JAN_15, { period: { start: '2027-01-01T00:00:00Z', end: '2027-01-10T00:00:00Z', uploadsCloseAt: '2027-01-15T13:00:00Z' } });
    await runSync(JAN_15 + DAY, csv(sheet([...BASE, 'G0ABC'])));
    expect(await store().changelog('closed')).toEqual([]);
    expect(await store().rescoreRequests({ contestId: 'closed' })).toEqual([]);
  });

  it('says so in the changelog when a contest judges membership now', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const entry = (wae2027 as unknown as Contest).entry;
    await openContest('now', JAN_15, { entry: { ...entry, membershipAt: 'now' } });
    await runSync(JAN_15 + DAY, csv(sheet([...BASE, 'G0ABC'])));
    expect((await store().changelog('now'))[0]!.text).toBe(
      'The members list was updated (members@2): 1 added. Membership is judged now in this contest, so results can change.',
    );
  });
});
