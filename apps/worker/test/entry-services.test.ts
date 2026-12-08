/** 004 T043 (FR-020, FR-021, FR-023; research R10): the services features 005–007 call. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { activeEntries } from '../src/entries/store.js';
import { ensureEntry, entrantContextFor, markFirstUploadStmt, withdraw, enter } from '../src/entries/service.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { addOverride } from '../src/refdata/lists.js';
import { DAY, loadLists, registerAs, registerContest, setSetting, T0 } from './client.js';

const counties = {
  ...wae2027,
  id: 'counties',
  title: 'Counties (test)',
  entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power', options: ['10W', '100W'], lock: 'on-first-upload' }] },
};

async function entrant(call: string) {
  await registerAs(call);
  const id = (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;
  return { playerId: id, callsign: call };
}

beforeEach(async () => {
  await loadLists({
    members: ['M1DST', 'G4OED', 'M0BTH'],
    invited: [
      { value: 'M0ANA', group: 'ANDOVER' },
      { value: 'M0BTH', group: 'ANDOVER' },
    ],
  });
  await registerContest(wae2027, 'open');
  await registerContest(counties, 'open');
});

describe('ensureEntry (automatic entry on first upload, FR-020)', () => {
  it('enters an eligible entrant once, and reports the rule for an ineligible one', async () => {
    const m = await entrant('M1DST');
    const r = await ensureEntry(env.DB, 'wae-2027', m, T0);
    expect(r).toMatchObject({ ok: true, created: true, entry: { status: 'active' } });
    expect(await env.DB.prepare('SELECT entered_by FROM entries').first()).toEqual({ entered_by: 'auto' });
    expect(await ensureEntry(env.DB, 'wae-2027', m, T0 + 1)).toMatchObject({ ok: true, created: false });
    await setSetting('registration.mode', 'open');
    const g = await entrant('G9ZZZ');
    expect(await ensureEntry(env.DB, 'wae-2027', g, T0)).toEqual({
      ok: false,
      eligible: false,
      rule: 'You can enter if your callsign is on the members or invited list.',
    });
  });

  it('a contest with declarations gets an incomplete entry, whose contacts are not on the boards', async () => {
    const m = await entrant('M1DST');
    expect(await ensureEntry(env.DB, 'counties', m, T0)).toMatchObject({ ok: true, entry: { status: 'incomplete' } });
    expect(await activeEntries(env.DB, 'counties')).toEqual([]);
  });
});

describe('markFirstUpload (FR-021)', () => {
  it('sets the first-upload time once; later uploads, withdrawal and re-entry never change it', async () => {
    const m = await entrant('M1DST');
    await ensureEntry(env.DB, 'wae-2027', m, T0);
    const first = (await markFirstUploadStmt(env.DB, 'wae-2027', m.playerId, T0 + DAY).run()).meta.changes;
    expect(first).toBe(1);
    expect((await markFirstUploadStmt(env.DB, 'wae-2027', m.playerId, T0 + 2 * DAY).run()).meta.changes).toBe(0);
    expect((await markFirstUploadStmt(env.DB, 'wae-2027', m.playerId, T0).run()).meta.changes).toBe(0);
    await withdraw(env.DB, { contestId: 'wae-2027', entrant: m, actor: { kind: 'entrant', playerId: m.playerId }, now: T0 + 3 * DAY });
    await enter(env.DB, { contestId: 'wae-2027', entrant: m, actor: { kind: 'entrant', playerId: m.playerId }, now: T0 + 4 * DAY });
    expect(await env.DB.prepare('SELECT first_upload_at FROM entries').first()).toEqual({ first_upload_at: T0 + DAY });
  });
});

describe('entrantContextFor (FR-023)', () => {
  it('holds exactly the callsign, aliases, group, declarations, lists and first-upload time', async () => {
    const m = await entrant('M1DST');
    await env.DB.prepare(
      "INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'M7DST', 'approved', 0), (?1, 'M3OLD', 'revoked', 0)",
    )
      .bind(m.playerId)
      .run();
    await ensureEntry(env.DB, 'wae-2027', m, T0);
    await markFirstUploadStmt(env.DB, 'wae-2027', m.playerId, T0 + DAY).run();
    const ctx = await entrantContextFor(env.DB, 'wae-2027', m.playerId, T0 + DAY);
    expect(ctx).toEqual({
      entrantId: String(m.playerId),
      callsign: 'M1DST',
      aliases: ['M7DST'],
      group: null,
      declarations: {},
      lists: ['members'],
      firstUploadAt: T0 + DAY,
    });
    expect(Object.keys(ctx!).sort()).toEqual(['aliases', 'callsign', 'declarations', 'entrantId', 'firstUploadAt', 'group', 'lists']);
  });
});

describe('groups (FR-017)', () => {
  it('on members and on invited ANDOVER: the group is ANDOVER', async () => {
    const b = await entrant('M0BTH');
    expect(await ensureEntry(env.DB, 'wae-2027', b, T0)).toMatchObject({ entry: { group: 'ANDOVER' } });
  });

  it('a later change of the list group does not change the entry', async () => {
    const a = await entrant('M0ANA');
    await ensureEntry(env.DB, 'wae-2027', a, T0);
    await addOverride(createD1RefStore(env.DB), {
      list: 'invited',
      call: 'M0ANA',
      group: 'SWINDON',
      from: T0 + DAY,
      reason: 'moved',
      author: 'test',
      now: T0 + DAY,
    });
    expect(await env.DB.prepare('SELECT grp FROM entries').first()).toEqual({ grp: 'ANDOVER' });
  });

  it('activeEntries gives each club its entrants, without withdrawn ones', async () => {
    for (const call of ['M1DST', 'M0ANA', 'G4OED']) await ensureEntry(env.DB, 'wae-2027', await entrant(call), T0);
    const g = { playerId: (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'G4OED'").first<{ id: number }>())!.id, callsign: 'G4OED' };
    await withdraw(env.DB, { contestId: 'wae-2027', entrant: g, actor: { kind: 'entrant', playerId: g.playerId }, now: T0 + 1 });
    expect((await activeEntries(env.DB, 'wae-2027')).map((e) => [e.callsign, e.group])).toEqual([
      ['M0ANA', 'ANDOVER'],
      ['M1DST', null],
    ]);
  });
});
