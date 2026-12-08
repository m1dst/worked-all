/** 004 T042 (US2 AS4, FR-017–FR-019): declarations, their options and locks, and declared groups. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { markFirstUploadStmt } from '../src/entries/service.js';
import { client, DAY, loadLists, registerAs, registerContest, T0 } from './client.js';

const POWER = { id: 'power', label: 'Power category', options: ['10W', '50W', '100W', '400W'] };
const locked = { ...wae2027, id: 'counties', title: 'Counties (test)', entry: { ...wae2027.entry, declarations: [{ ...POWER, lock: 'on-first-upload' }] } };
const free = { ...wae2027, id: 'free', title: 'Free choice (test)', entry: { ...wae2027.entry, declarations: [{ ...POWER, lock: 'never' }] } };
const declaredGroup = {
  ...wae2027,
  id: 'clubs',
  title: 'Clubs (test)',
  entry: {
    ...wae2027.entry,
    groups: { label: 'Team', from: 'declaration:team' },
    declarations: [{ id: 'team', label: 'Team', options: ['Red', 'Blue'], lock: 'never' }],
  },
};
const UPLOADS_CLOSE = Date.UTC(2027, 11, 5) / 1000;

async function playerId(call: string) {
  return (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;
}

beforeEach(async () => {
  await loadLists({ members: ['M1DST', 'G4OED'] });
  for (const c of [locked, free, declaredGroup]) await registerContest(c, 'open');
});

describe('declarations', () => {
  it('an entry is incomplete until each declaration has one of its options', async () => {
    const { c } = await registerAs('M1DST');
    const r = await c.post('/contests/counties/entry', {});
    expect(r.json.entry).toMatchObject({ status: 'incomplete', declarations: {}, locked: { power: false } });
    const bad = await c.post('/contests/counties/entry/declarations', { declarations: { power: '5W' } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.code).toBe('DECLARATION_UNKNOWN_OPTION');
    expect((await c.post('/contests/counties/entry/declarations', { declarations: { colour: 'red' } })).json.error.code).toBe('VALIDATION_FAILED');
    const ok = await c.post('/contests/counties/entry/declarations', { declarations: { power: '50W' } });
    expect(ok.json.entry).toMatchObject({ status: 'active', declarations: { power: '50W' } });
    expect((await env.DB.prepare('SELECT declaration, old_value, new_value, actor FROM declaration_changes').all()).results).toEqual([
      { declaration: 'power', old_value: null, new_value: '50W', actor: expect.stringMatching(/^entrant:/) },
    ]);
  });

  it('entering with a declaration completes the entry at once', async () => {
    const { c } = await registerAs('M1DST');
    expect((await c.post('/contests/counties/entry', { declarations: { power: '10W' } })).json.entry.status).toBe('active');
  });

  it('on-first-upload: changeable until the first upload is accepted, then locked for the entrant (US2 AS4)', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/contests/counties/entry', { declarations: { power: '50W' } });
    expect((await c.post('/contests/counties/entry/declarations', { declarations: { power: '10W' } })).json.entry.declarations).toEqual({ power: '10W' });
    await markFirstUploadStmt(env.DB, 'counties', await playerId('M1DST'), T0 + DAY).run();
    c.now = T0 + 2 * DAY;
    const page = await c.get('/contests/counties/entry');
    expect(page.json.me.entry.locked).toEqual({ power: true });
    const r = await c.post('/contests/counties/entry/declarations', { declarations: { power: '100W' } });
    expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'DECLARATION_LOCKED' });
    expect(r.json.error.message).toMatch(/fixed as 10W when you first uploaded/);
    // The same value again is not a change.
    expect((await c.post('/contests/counties/entry/declarations', { declarations: { power: '10W' } })).status).toBe(200);
  });

  it('never: changeable after uploading, until uploads close', async () => {
    const { c, key } = await registerAs('M1DST');
    await c.post('/contests/free/entry', { declarations: { power: '50W' } });
    await markFirstUploadStmt(env.DB, 'free', await playerId('M1DST'), T0 + DAY).run();
    expect((await c.post('/contests/free/entry/declarations', { declarations: { power: '400W' } })).json.entry.declarations).toEqual({ power: '400W' });
    const late = client({ now: UPLOADS_CLOSE });
    await late.post('/auth/login', { callsign: 'M1DST', accessKey: key });
    expect((await late.post('/contests/free/entry/declarations', { declarations: { power: '10W' } })).json.error.code).toBe('ENTRY_CLOSED');
  });

  it('a group taken from a declaration follows it', async () => {
    const { c } = await registerAs('M1DST');
    expect((await c.post('/contests/clubs/entry', { declarations: { team: 'Red' } })).json.entry.group).toBe('RED');
    expect((await c.post('/contests/clubs/entry/declarations', { declarations: { team: 'Blue' } })).json.entry.group).toBe('BLUE');
  });
});
