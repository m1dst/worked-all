/** 027 T016 (US2; contracts/http.md): the entrant's own photo — save, see while waiting, withdraw, refusals. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, registerAs, setSetting, T0 } from '../client.js';
import { wae2027Entry } from '../fixtures.js';

const TYPE: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  html: 'text/html',
  pdf: 'application/pdf',
  gif: 'image/gif',
};
const uri = (name: string, type = TYPE[name.split('.').pop()!]!) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
const good = (ext = 'webp') => ({ large: uri(`large.${ext}`), small: uri(`small.${ext}`) });
const bytesOf = (name: string) => Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (ch) => ch.charCodeAt(0));

const rows = async () => (await env.DB.prepare('SELECT player_id, state, type, length(large) AS l, length(small) AS s FROM avatars ORDER BY id').all()).results;
const audits = async () =>
  (
    await env.DB.prepare("SELECT actor, action, target, detail_json FROM audit_log WHERE action LIKE 'avatar.%' ORDER BY id").all<{
      actor: string;
      action: string;
      target: string;
      detail_json: string;
    }>()
  ).results;

beforeEach(() => setSetting('registration.mode', 'open'));

describe('POST /me/avatar', () => {
  it('saves a photo as waiting, shows it in /me and /me/avatar, and audits it without the picture', async () => {
    const { c } = await registerAs('M1DST');
    const r = await c.post('/me/avatar', good());
    expect(r.status).toBe(201);
    expect(r.json.waiting).toMatchObject({ id: expect.any(Number), submittedAt: expect.stringMatching(/Z$/) });
    expect(await rows()).toEqual([
      { player_id: expect.any(Number), state: 'waiting', type: 'image/webp', l: bytesOf('large.webp').length, s: bytesOf('small.webp').length },
    ]);
    expect((await c.get('/me/avatar')).json).toMatchObject({ approved: null, waiting: { id: r.json.waiting.id }, notice: null });
    expect((await c.get('/me')).json.avatar).toMatchObject({ approved: null, waiting: { id: r.json.waiting.id } });
    const [a] = await audits();
    expect(a).toMatchObject({ action: 'avatar.submit', target: 'M1DST' });
    const detail = JSON.parse(a!.detail_json);
    expect(detail).toMatchObject({
      type: 'image/webp',
      bytes: { large: bytesOf('large.webp').length, small: bytesOf('small.webp').length },
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(a!.detail_json.length).toBeLessThan(400);
  });

  it('a new photo replaces the one waiting', async () => {
    const { c } = await registerAs('M1DST');
    const first = (await c.post('/me/avatar', good())).json.waiting.id;
    c.now += 60;
    const second = await c.post('/me/avatar', good('png'));
    expect(second.status).toBe(201);
    expect(second.json.waiting.id).not.toBe(first);
    expect(await rows()).toEqual([expect.objectContaining({ state: 'waiting', type: 'image/png' })]);
  });

  it('refuses unsafe or wrong pictures, writing nothing', async () => {
    const { c } = await registerAs('M1DST');
    const bad = [
      { large: uri('exif-gps.jpg'), small: uri('small.jpg') },
      { large: uri('rotated-exif.jpg'), small: uri('small.jpg') },
      { large: uri('text.png'), small: uri('small.png') },
      { large: uri('animated.png'), small: uri('small.png') },
      { large: uri('trailing.jpg'), small: uri('small.jpg') },
      { large: uri('profile.webp'), small: uri('small.webp') },
      { large: uri('size-255.png'), small: uri('small.png') },
      { large: uri('wide.jpg'), small: uri('small.jpg') },
      { large: uri('drawing.svg'), small: uri('small.webp') },
      { large: uri('page.html'), small: uri('small.webp') },
      { large: uri('document.pdf'), small: uri('small.webp') },
      { large: uri('picture.gif'), small: uri('small.webp') },
      { large: uri('large.webp', 'image/png'), small: uri('small.webp') },
      { large: uri('large.webp'), small: uri('small.png') },
      { large: uri('large.webp') },
    ];
    for (const b of bad) {
      const r = await c.post('/me/avatar', b);
      expect(r.status, JSON.stringify(Object.keys(b))).toBe(400);
      expect(r.json.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await rows()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('refuses a body over the limit, signed-out, cross-origin and suspended requests', async () => {
    expect((await client().post('/me/avatar', good())).json.error.code).toBe('UNAUTHENTICATED');
    const { c } = await registerAs('M1DST');
    const tooBig = { large: uri('too-big.png'), small: uri('small.png') };
    expect((await c.post('/me/avatar', tooBig)).json.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect((await c.req('POST', '/me/avatar', good(), { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    expect((await c.post('/me/avatar', good())).json.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(await rows()).toEqual([]);
  });

  it('allows ten saves a day, then refuses until the next day', async () => {
    const { c } = await registerAs('M1DST');
    for (let i = 0; i < 10; i++) expect((await c.post('/me/avatar', good())).status).toBe(201);
    const r = await c.post('/me/avatar', good());
    expect(r.status).toBe(429);
    expect(r.json.error.code).toBe('RATE_LIMITED');
    c.now += 86_400;
    expect((await c.post('/me/avatar', good())).status).toBe(201);
  });
});

describe('the waiting picture', () => {
  it('only its owner can see it, privately; nobody sees it publicly', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/me/avatar', good());
    const mine = await c.raw('GET', '/me/avatar/waiting?size=large');
    expect(mine.status).toBe(200);
    expect(mine.headers.get('Content-Type')).toBe('image/webp');
    expect(mine.headers.get('Cache-Control')).toBe('no-store, private');
    expect(mine.bytes).toEqual(bytesOf('large.webp'));
    expect((await c.raw('GET', '/me/avatar/waiting')).bytes).toEqual(bytesOf('small.webp'));

    const { c: other } = await registerAs('G4OED');
    expect((await other.raw('GET', '/me/avatar/waiting')).status).toBe(404);
    expect((await client().raw('GET', '/me/avatar/waiting')).status).toBe(401);
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(404);
  });
});

describe('POST /me/avatar/withdraw', () => {
  it('withdraws the waiting photo and audits it; with nothing waiting it is 404', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/me/avatar', good());
    expect((await c.post('/me/avatar/withdraw')).status).toBe(200);
    expect(await rows()).toEqual([]);
    expect((await audits()).map((a) => a.action)).toEqual(['avatar.submit', 'avatar.withdraw']);
    expect((await c.post('/me/avatar/withdraw')).status).toBe(404);
    expect((await c.raw('GET', '/me/avatar/waiting')).status).toBe(404);
  });
});

describe('POST /me/avatar/notice/dismiss', () => {
  it("dismisses the entrant's own notice, from the same origin only", async () => {
    const { c } = await registerAs('M1DST');
    await env.DB.prepare(
      "INSERT INTO avatar_notices (player_id, kind, reason, at) SELECT id, 'rejected', 'Not you.', 0 FROM players WHERE callsign = 'M1DST'",
    ).run();
    expect((await c.get('/me/avatar')).json.notice).toMatchObject({ kind: 'rejected', reason: 'Not you.' });
    expect((await c.req('POST', '/me/avatar/notice/dismiss', {}, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    expect((await client().post('/me/avatar/notice/dismiss')).json.error.code).toBe('UNAUTHENTICATED');
    expect((await c.post('/me/avatar/notice/dismiss')).status).toBe(200);
    expect((await c.get('/me/avatar')).json.notice).toBeNull();
  });
});

describe('changing or removing a photo (US4; FR-017)', () => {
  async function organiser() {
    const { c } = await registerAs('G0ORG');
    await addOrganiser(env.DB, { callsign: 'G0ORG', actor: 'organiser:cli', reason: 'test', now: T0 });
    return c;
  }
  const states = async () =>
    (await env.DB.prepare('SELECT id, state, type FROM avatars ORDER BY id').all<{ id: number; state: string; type: string }>()).results;
  const scoresVersion = async () =>
    (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v ?? 0;

  it('a new photo waits while the approved one keeps showing; approval replaces it and the old bytes go', async () => {
    const o = await organiser();
    const { c } = await registerAs('M1DST');
    const first = (await c.post('/me/avatar', good())).json.waiting.id;
    const v1 = (await o.post(`/organiser/avatars/${first}/approve`, {})).json.version;
    const second = (await c.post('/me/avatar', good('png'))).json.waiting.id;
    expect(await states()).toEqual([
      { id: v1, state: 'approved', type: 'image/webp' },
      { id: second, state: 'waiting', type: 'image/png' },
    ]);
    expect((await client().raw('GET', `/avatars/M1DST?v=${v1}`)).headers.get('Content-Type')).toBe('image/webp');
    expect((await c.get('/me/avatar')).json).toMatchObject({ approved: v1, waiting: { id: second } });

    const v2 = (await o.post(`/organiser/avatars/${second}/approve`, {})).json.version;
    expect(await states()).toEqual([{ id: v2, state: 'approved', type: 'image/png' }]);
    expect((await client().raw('GET', '/avatars/M1DST')).headers.get('Content-Type')).toBe('image/png');
  });

  it('withdrawing a replacement keeps the approved photo', async () => {
    const o = await organiser();
    const { c } = await registerAs('M1DST');
    const v = (await o.post(`/organiser/avatars/${(await c.post('/me/avatar', good())).json.waiting.id}/approve`, {})).json.version;
    await c.post('/me/avatar', good('png'));
    await c.post('/me/avatar/withdraw');
    expect(await states()).toEqual([{ id: v, state: 'approved', type: 'image/webp' }]);
  });

  it("removing deletes the approved photo, keeps one waiting, bumps the entrant's contests and audits the entrant", async () => {
    const o = await organiser();
    const { c } = await registerAs('M1DST');
    await wae2027Entry('M1DST');
    await o.post(`/organiser/avatars/${(await c.post('/me/avatar', good())).json.waiting.id}/approve`, {});
    const waitingId = (await c.post('/me/avatar', good('png'))).json.waiting.id;
    const before = await scoresVersion();
    expect((await c.req('POST', '/me/avatar/remove', {}, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    expect((await c.post('/me/avatar/remove')).status).toBe(200);
    expect(await states()).toEqual([{ id: waitingId, state: 'waiting', type: 'image/png' }]);
    expect(await scoresVersion()).toBe(before + 1);
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(404);
    const pid = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1DST'").first<{ id: number }>())!.id;
    expect(await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'avatar.remove'").first()).toEqual({
      actor: `entrant:${pid}`,
      target: 'M1DST',
      reason: null,
    });
    expect((await c.get('/me/avatar')).json.notice).toBeNull();
    expect((await c.post('/me/avatar/remove')).json.error.message).toBe('You have no photo to remove.');
  });
});
