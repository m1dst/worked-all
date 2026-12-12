/** 027 T023 (US5; contracts/http.md): organisers review, approve, reject and remove photos. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, registerAs, setSetting, T0, type Client } from '../client.js';
import { wae2027Entry } from '../fixtures.js';

const uri = (name: string, type: string) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
const webp = { large: uri('large.webp', 'image/webp'), small: uri('small.webp', 'image/webp') };
const png = { large: uri('large.png', 'image/png'), small: uri('small.png', 'image/png') };
const bytesOf = (name: string) => Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (ch) => ch.charCodeAt(0));

const db = () => env.DB;
const avatars = async () => (await db().prepare('SELECT id, state, type, approved_by FROM avatars ORDER BY id').all()).results;
const notice = async () => db().prepare('SELECT kind, reason FROM avatar_notices').first();
const audit = async (action: string) =>
  (await db().prepare('SELECT actor, target, reason, detail_json FROM audit_log WHERE action = ?1 ORDER BY id').bind(action).all()).results;
const scoresVersion = async () =>
  (await db().prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v ?? 0;

async function organiser(callsign = 'G0ORG'): Promise<Client> {
  const { c } = await registerAs(callsign);
  await addOrganiser(db(), { callsign, actor: 'organiser:cli', reason: 'test', now: T0 });
  return c;
}
async function entrantWithWaiting(callsign = 'M1DST', body = webp) {
  const { c } = await registerAs(callsign);
  const r = await c.post('/me/avatar', body);
  expect(r.status).toBe(201);
  return { c, id: r.json.waiting.id as number };
}

beforeEach(() => setSetting('registration.mode', 'open'));

describe('the guard', () => {
  it('answers 404 to signed-out visitors and entrants, on reads and writes', async () => {
    const { c, id } = await entrantWithWaiting();
    for (const who of [client(), c]) {
      expect((await who.get('/organiser/avatars')).status).toBe(404);
      expect((await who.raw('GET', `/organiser/avatars/${id}/image`)).status).toBe(404);
      expect((await who.post(`/organiser/avatars/${id}/approve`, {})).status).toBe(404);
      expect((await who.post(`/organiser/avatars/${id}/reject`, { reason: 'no' })).status).toBe(404);
      expect((await who.post('/organiser/avatars/remove', { callsign: 'M1DST', reason: 'no' })).status).toBe(404);
    }
    expect(await avatars()).toEqual([expect.objectContaining({ state: 'waiting' })]);
  });
});

describe('reviewing', () => {
  it('lists waiting photos oldest first and shows each one privately', async () => {
    const o = await organiser();
    const a = await entrantWithWaiting('M1DST');
    const b = await entrantWithWaiting('G4OED', png);
    const list = await o.get('/organiser/avatars');
    expect(list.json.waiting).toEqual([
      { id: a.id, callsign: 'M1DST', submittedAt: expect.stringMatching(/Z$/) },
      { id: b.id, callsign: 'G4OED', submittedAt: expect.stringMatching(/Z$/) },
    ]);
    const img = await o.raw('GET', `/organiser/avatars/${b.id}/image?size=large`);
    expect(img.headers.get('Content-Type')).toBe('image/png');
    expect(img.headers.get('Cache-Control')).toBe('no-store, private');
    expect(img.bytes).toEqual(bytesOf('large.png'));
    expect((await o.raw('GET', '/organiser/avatars/99999/image')).status).toBe(404);
  });
});

describe('approve', () => {
  it("makes the photo the entrant's under a new id, replaces the old one, clears a notice and bumps their contests", async () => {
    const o = await organiser();
    const { c } = await registerAs('M1DST');
    await wae2027Entry('M1DST');
    const first = (await c.post('/me/avatar', webp)).json.waiting.id as number;
    const v0 = await scoresVersion();
    const r1 = await o.post(`/organiser/avatars/${first}/approve`, {});
    expect(r1.status).toBe(200);
    expect(r1.json).toEqual({ callsign: 'M1DST', version: expect.any(Number) });
    expect(r1.json.version).not.toBe(first);
    expect(await scoresVersion()).toBe(v0 + 1);
    expect(await avatars()).toEqual([{ id: r1.json.version, state: 'approved', type: 'image/webp', approved_by: expect.stringMatching(/G0ORG/) }]);

    // A rejection notice, then a new photo approved: the notice goes and the old photo is replaced.
    const second = (await c.post('/me/avatar', png)).json.waiting.id as number;
    await db().prepare("INSERT INTO avatar_notices (player_id, kind, reason, at) SELECT id, 'rejected', 'old', 0 FROM players WHERE callsign = 'M1DST'").run();
    const r2 = await o.post(`/organiser/avatars/${second}/approve`, { reason: 'Clear face' });
    expect(await avatars()).toEqual([expect.objectContaining({ id: r2.json.version, state: 'approved', type: 'image/png' })]);
    expect(await notice()).toBeNull();
    expect((await c.get('/me/avatar')).json).toMatchObject({ approved: r2.json.version, waiting: null });
    expect((await c.get('/me/roles')).json.avatar).toBe(r2.json.version);
    const rows = await audit('avatar.approve');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ target: 'M1DST', reason: 'Clear face' });
    expect(JSON.parse(rows[1]!.detail_json as string)).toMatchObject({ type: 'image/png', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it('refuses a replaced, withdrawn or decided photo with 409, changing nothing', async () => {
    const o = await organiser();
    const { c, id: replaced } = await entrantWithWaiting();
    await wae2027Entry('M1DST');
    const current = (await c.post('/me/avatar', png)).json.waiting.id as number;
    const before = { rows: await avatars(), v: await scoresVersion(), audits: (await audit('avatar.approve')).length };
    for (const path of [`/organiser/avatars/${replaced}/approve`, `/organiser/avatars/${replaced}/reject`]) {
      const r = await o.post(path, { reason: 'late' });
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('AVATAR_DECIDED');
    }
    expect({ rows: await avatars(), v: await scoresVersion(), audits: (await audit('avatar.approve')).length }).toEqual(before);

    await o.post(`/organiser/avatars/${current}/approve`, {});
    expect((await o.post(`/organiser/avatars/${current}/approve`, {})).status).toBe(409);
    expect((await o.post(`/organiser/avatars/${current}/reject`, { reason: 'no' })).status).toBe(409);
    const withdrawn = (await c.post('/me/avatar', webp)).json.waiting.id as number;
    await c.post('/me/avatar/withdraw');
    expect((await o.post(`/organiser/avatars/${withdrawn}/approve`, {})).status).toBe(409);
  });

  it('keeps an optional reason to 300 characters, from the same origin', async () => {
    const o = await organiser();
    const { id } = await entrantWithWaiting();
    expect((await o.post(`/organiser/avatars/${id}/approve`, { reason: 'x'.repeat(301) })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await o.req('POST', `/organiser/avatars/${id}/approve`, {}, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    expect(await avatars()).toEqual([expect.objectContaining({ state: 'waiting' })]);
  });
});

describe('reject', () => {
  it('needs a reason of 1–300 characters, deletes the photo, and the entrant sees why', async () => {
    const o = await organiser();
    const { c, id } = await entrantWithWaiting();
    expect((await o.post(`/organiser/avatars/${id}/reject`, {})).json.error.code).toBe('VALIDATION_FAILED');
    expect((await o.post(`/organiser/avatars/${id}/reject`, { reason: 'x'.repeat(301) })).json.error.code).toBe('VALIDATION_FAILED');
    const r = await o.post(`/organiser/avatars/${id}/reject`, { reason: 'Please use a photo of yourself.' });
    expect(r.json).toEqual({ callsign: 'M1DST' });
    expect(await avatars()).toEqual([]);
    expect((await c.get('/me/avatar')).json).toMatchObject({
      approved: null,
      waiting: null,
      notice: { kind: 'rejected', reason: 'Please use a photo of yourself.' },
    });
    expect(await audit('avatar.reject')).toEqual([expect.objectContaining({ target: 'M1DST', reason: 'Please use a photo of yourself.' })]);
    await c.post('/me/avatar/notice/dismiss');
    expect((await c.get('/me/avatar')).json.notice).toBeNull();
  });
});

describe('remove', () => {
  it('removes an approved photo with a reason, bumps their contests, and tells the entrant', async () => {
    const o = await organiser();
    const { c, id } = await entrantWithWaiting();
    await wae2027Entry('M1DST');
    await o.post(`/organiser/avatars/${id}/approve`, {});
    const v = await scoresVersion();
    expect((await o.post('/organiser/avatars/remove', { callsign: 'm1dst' })).json.error.code).toBe('VALIDATION_FAILED');
    const r = await o.post('/organiser/avatars/remove', { callsign: 'm1dst', reason: 'Not a photo of you.' });
    expect(r.json).toEqual({ callsign: 'M1DST' });
    expect(await avatars()).toEqual([]);
    expect(await scoresVersion()).toBe(v + 1);
    expect((await c.get('/me/avatar')).json.notice).toMatchObject({ kind: 'removed', reason: 'Not a photo of you.' });
    expect(await audit('avatar.remove')).toEqual([expect.objectContaining({ target: 'M1DST', reason: 'Not a photo of you.' })]);
    expect((await o.post('/organiser/avatars/remove', { callsign: 'M1DST', reason: 'again' })).status).toBe(404);
    expect((await o.post('/organiser/avatars/remove', { callsign: 'M0NONE', reason: 'who' })).status).toBe(404);
  });

  it('lets the entrant remove their own approved photo, with no notice', async () => {
    const o = await organiser();
    const { c, id } = await entrantWithWaiting();
    await o.post(`/organiser/avatars/${id}/approve`, {});
    expect((await c.post('/me/avatar/remove')).status).toBe(200);
    expect(await avatars()).toEqual([]);
    expect(await notice()).toBeNull();
    expect(await audit('avatar.remove')).toEqual([expect.objectContaining({ actor: expect.stringMatching(/^entrant:/), reason: null })]);
    expect((await c.post('/me/avatar/remove')).status).toBe(404);
  });
});
