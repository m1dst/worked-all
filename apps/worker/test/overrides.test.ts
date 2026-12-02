/** 003 T041: organiser additions and removals (FR-014, FR-018, SC-003; US2 scenarios 4–5, US6 scenario 2). */
import { describe, expect, it } from 'vitest';
import { memberAt } from '@worked-all/refdata';
import { addOverride, removeOverride, withdrawOverride } from '../src/refdata/lists.js';
import { openContest } from './country-helpers.js';
import { DAY, JAN_15 } from './helpers.js';
import { csv, runSync, sheet, store } from './members-helpers.js';

const BASE = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE', 'G9XYZ'];
const MAR_3 = Date.UTC(2027, 2, 3) / 1000;
const ORG = 'organiser@club';

describe('overrides', () => {
  it('adds a callsign the sheet lacks, from its date, at once (US6 scenario 2)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const r = await addOverride(store(), {
      list: 'members',
      call: 'm7new',
      from: MAR_3,
      reason: 'joined 3 March, sheet not yet updated',
      author: ORG,
      now: MAR_3 + DAY,
    });
    expect(r).toMatchObject({ value: 'M7NEW', revision: 2 });
    const s = store();
    expect(memberAt(await s.periods('members'), 'M7NEW', MAR_3)).toBe(true);
    expect((await s.audit())[0]).toMatchObject({ action: 'list.add', actor: ORG, target: 'members/M7NEW', reason: 'joined 3 March, sheet not yet updated' });
  });

  it('survives later syncs that still lack it, and is reported redundant once the sheet has it', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await addOverride(store(), { list: 'members', call: 'M7NEW', from: MAR_3, reason: 'new member', author: ORG, now: MAR_3 });
    await runSync(MAR_3 + DAY, csv(sheet(BASE)));
    expect((await store().openPeriods('members')).map((p) => p.value)).toContain('M7NEW');
    await runSync(MAR_3 + 2 * DAY, csv(sheet([...BASE, 'M7NEW'])));
    const s = store();
    expect((await s.periods('members', 'M7NEW')).filter((p) => p.validTo === null)).toHaveLength(1);
    expect(JSON.parse((await s.syncRuns('members'))[0]!.reportJson!).notes).toEqual([expect.objectContaining({ value: 'M7NEW', note: 'redundant-override' })]);
  });

  it('keeps a removed callsign removed while the sheet lists it, until withdrawn (scenario 5)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const r = await removeOverride(store(), { list: 'members', call: 'G9XYZ', reason: 'not a member: listed by mistake', author: ORG, now: JAN_15 + DAY });
    for (let d = 2; d < 5; d++) await runSync(JAN_15 + d * DAY, csv(sheet(BASE)));
    expect((await store().openPeriods('members')).map((p) => p.value)).not.toContain('G9XYZ');
    await withdrawOverride(store(), { id: r.id, reason: 'confirmed a member after all', author: ORG, now: JAN_15 + 5 * DAY });
    await runSync(JAN_15 + 6 * DAY, csv(sheet(BASE)));
    expect((await store().openPeriods('members')).map((p) => p.value)).toContain('G9XYZ');
    expect((await store().audit()).map((a) => a.action)).toEqual(['list.withdraw', 'list.remove']);
  });

  it('re-dates membership to an earlier joining date (scenario 4)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    const jun20 = Date.UTC(2027, 5, 20) / 1000;
    await runSync(jun20, csv(sheet([...BASE, 'G0ABC'])));
    const jun1 = Date.UTC(2027, 5, 1) / 1000;
    expect(memberAt(await store().periods('members'), 'G0ABC', jun1)).toBe(false);
    await addOverride(store(), { list: 'members', call: 'G0ABC', from: jun1, reason: 'joined 1 June, sheet updated late', author: ORG, now: jun20 + DAY });
    expect(memberAt(await store().periods('members'), 'G0ABC', jun1)).toBe(true);
  });

  it('requests re-scoring of following open contests (FR-018)', async () => {
    await runSync(JAN_15, csv(sheet(BASE)));
    await openContest('wae', JAN_15);
    await addOverride(store(), { list: 'members', call: 'M7NEW', from: MAR_3, reason: 'new member', author: ORG, now: MAR_3 });
    const s = store();
    expect(JSON.parse((await s.rescoreRequests({ contestId: 'wae' }))[0]!.detailJson)).toEqual({ list: 'members', revision: 2, values: ['M7NEW'] });
    expect((await s.changelog('wae'))[0]!.text).toBe('The members list was updated (members@2): 1 added.');
  });

  it('refuses invalid callsigns, missing reasons and unknown lists, leaving nothing behind', async () => {
    const s = store();
    await expect(addOverride(s, { list: 'members', call: 'MOIEP', reason: 'x', author: ORG, now: 1 })).rejects.toMatchObject({
      code: 'REFDATA_INVALID_CALLSIGN',
    });
    await expect(addOverride(s, { list: 'members', call: 'G0ABC', reason: ' ', author: ORG, now: 1 })).rejects.toMatchObject({ code: 'REFDATA_INVALID' });
    await expect(addOverride(s, { list: 'members', call: 'G0ABC', reason: 'x'.repeat(201), author: ORG, now: 1 })).rejects.toMatchObject({
      code: 'REFDATA_INVALID',
    });
    await expect(addOverride(s, { list: 'nonesuch', call: 'G0ABC', reason: 'x', author: ORG, now: 1 })).rejects.toMatchObject({
      code: 'REFDATA_LIST_NOT_FOUND',
    });
    await expect(withdrawOverride(s, { id: 999, reason: 'x', author: ORG, now: 1 })).rejects.toMatchObject({ code: 'REFDATA_NOT_FOUND' });
    expect(await s.overrides('members')).toEqual([]);
    expect(await s.audit()).toEqual([]);
  });
});
