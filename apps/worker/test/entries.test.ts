/** 004 T041 (US2 AS1–AS3, AS7; FR-015–FR-017, FR-022, FR-035): entering WAE 2027. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { buildRouter } from '../src/http/app.js';
import { client, DAY, loadLists, registerAs, registerContest, setSetting, T0 } from './client.js';

const UPLOADS_CLOSE = Date.UTC(2027, 11, 5) / 1000;
const RULE = 'You can enter if your callsign is on the members or invited list.';

beforeEach(async () => {
  await loadLists({
    members: ['M1DST', 'G4OED'],
    invited: [
      { value: 'M0ANA', group: 'ANDOVER' },
      { value: 'M0SWA', group: 'SWINDON' },
    ],
  });
  await registerContest(wae2027, 'open');
});

describe('entering WAE 2027', () => {
  it('a member enters: active, no club, audited (US2 AS1)', async () => {
    const { c } = await registerAs('M1DST');
    const r = await c.post('/contests/wae-2027/entry', {});
    expect(r.status).toBe(201);
    expect(r.json.entry).toMatchObject({
      contestId: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'active',
      group: null,
      declarations: {},
      firstUploadAt: null,
    });
    expect(await env.DB.prepare('SELECT entered_by, status, grp FROM entries').first()).toEqual({ entered_by: 'entrant', status: 'active', grp: null });
    expect(await env.DB.prepare("SELECT actor, target FROM audit_log WHERE action = 'entry.enter'").first()).toEqual({
      actor: expect.stringMatching(/^entrant:\d+$/),
      target: 'wae-2027:M1DST',
    });
  });

  it('an Andover member gets the ANDOVER group; a Swindon member SWINDON (US2 AS2)', async () => {
    const ana = await registerAs('M0ANA');
    expect((await ana.c.post('/contests/wae-2027/entry', {})).json.entry.group).toBe('ANDOVER');
    const swa = await registerAs('M0SWA');
    expect((await swa.c.post('/contests/wae-2027/entry', {})).json.entry.group).toBe('SWINDON');
    const page = await ana.c.get('/contests/wae-2027/entry');
    expect(page.json.contest).toMatchObject({ id: 'wae-2027', entryOpen: true, rule: RULE, groupLabel: 'Club', declarations: [] });
    expect(page.json.me).toMatchObject({ eligible: true, group: 'ANDOVER', entry: { status: 'active' } });
  });

  it('a non-member is refused with the rule in the rules page’s words (US2 AS3)', async () => {
    await setSetting('registration.mode', 'open');
    const { c } = await registerAs('G9ZZZ');
    const page = await c.get('/contests/wae-2027/entry');
    expect(page.json.me.eligible).toBe(false);
    const r = await c.post('/contests/wae-2027/entry', {});
    expect(r.status).toBe(403);
    expect(r.json.error).toMatchObject({ code: 'ENTRY_NOT_ELIGIBLE', details: { rule: RULE } });
    expect(r.json.error.message).toContain(RULE);
  });

  it('drafts are not found; published contests can be entered; after uploads close, entry is closed', async () => {
    await registerContest({ ...wae2027, id: 'draft-one' }, 'draft');
    await registerContest({ ...wae2027, id: 'soon' }, 'published');
    const { c, key } = await registerAs('M1DST');
    expect((await c.post('/contests/draft-one/entry', {})).json.error.code).toBe('NOT_FOUND');
    expect((await c.get('/contests/draft-one/entry')).status).toBe(404);
    expect((await c.post('/contests/soon/entry', {})).status).toBe(201);
    await c.post('/contests/wae-2027/entry', {});
    const late = client({ now: UPLOADS_CLOSE });
    await late.post('/auth/login', { callsign: 'M1DST', accessKey: key });
    expect((await late.post('/contests/wae-2027/entry/withdraw', {})).json.error.code).toBe('ENTRY_CLOSED');
    expect((await late.post('/contests/soon/entry', {})).json.error.code).toBe('ENTRY_CLOSED');
  });

  it('entering twice is idempotent; withdraw then re-enter keeps the entry date (US2 AS7)', async () => {
    const { c } = await registerAs('M1DST');
    const first = await c.post('/contests/wae-2027/entry', {});
    expect((await c.post('/contests/wae-2027/entry', {})).status).toBe(200);
    const w = await c.post('/contests/wae-2027/entry/withdraw', {});
    expect(w.json.entry.status).toBe('withdrawn');
    c.now = T0 + DAY;
    const again = await c.post('/contests/wae-2027/entry', {});
    expect(again.json.entry).toMatchObject({ status: 'active', enteredAt: first.json.entry.enteredAt });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM entries').first<{ n: number }>())!.n).toBe(1);
  });

  it('nothing public lists entrants (FR-035)', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/contests/wae-2027/entry', {});
    const anon = client();
    for (const path of ['/contests', '/contests/wae-2027/entry', '/config']) {
      const text = JSON.stringify((await anon.get(path)).json);
      expect(text).not.toContain('M1DST');
    }
    expect((await anon.get('/contests/wae-2027/entry')).json).not.toHaveProperty('me');
    // 006 adds one public page per entrant, only for those on a public leaderboard: M1DST has
    // entered but has no score, so has no page.
    expect(
      buildRouter()
        .list()
        .filter((r) => /entrant|players/.test(r)),
    ).toEqual(['GET /contests/:id/entrants/:callsign']);
    expect((await anon.get('/contests/wae-2027/entrants/M1DST')).status).toBe(404);
  });

  it('entering needs a signed-in, same-origin request', async () => {
    expect((await client().post('/contests/wae-2027/entry', {})).json.error.code).toBe('UNAUTHENTICATED');
    const { c } = await registerAs('M1DST');
    expect((await c.req('POST', '/contests/wae-2027/entry', {}, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
  });
});
