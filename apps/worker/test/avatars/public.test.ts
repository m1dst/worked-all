/** 027 T025 (US5; FR-013, FR-015; research R6): the public picture, `GET /avatars/:callsign`. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, registerAs, setSetting, T0 } from '../client.js';

const uri = (name: string, type: string) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
const webp = { large: uri('large.webp', 'image/webp'), small: uri('small.webp', 'image/webp') };
const bytesOf = (name: string) => Uint8Array.from(atob(AVATAR_FIXTURES[name]!), (ch) => ch.charCodeAt(0));
const db = () => env.DB;

/** M1DST with an approved photo; returns its version. */
async function approved(callsign = 'M1DST'): Promise<number> {
  const { c } = await registerAs(callsign);
  const id = (await c.post('/me/avatar', webp)).json.waiting.id;
  const { c: o } = await registerAs('G0ORG');
  await addOrganiser(db(), { callsign: 'G0ORG', actor: 'organiser:cli', reason: 'test', now: T0 });
  return (await o.post(`/organiser/avatars/${id}/approve`, {})).json.version;
}

beforeEach(() => setSetting('registration.mode', 'open'));

describe('GET /avatars/:callsign', () => {
  it("serves an active entrant's approved photo at both sizes, to anyone", async () => {
    const v = await approved();
    const small = await client().raw('GET', `/avatars/M1DST?v=${v}`);
    expect(small.status).toBe(200);
    expect(small.bytes).toEqual(bytesOf('small.webp'));
    expect(small.headers.get('Content-Type')).toBe('image/webp');
    expect(small.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(small.headers.get('Content-Disposition')).toBe('inline; filename="avatar.webp"');
    const large = await client().raw('GET', `/avatars/m1dst?v=${v}&size=large`);
    expect(large.bytes).toEqual(bytesOf('large.webp'));
  });

  it('caches for a year only with the current version, briefly otherwise', async () => {
    const v = await approved();
    expect((await client().raw('GET', `/avatars/M1DST?v=${v}`)).headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect((await client().raw('GET', `/avatars/M1DST?v=${v + 1}`)).headers.get('Cache-Control')).toBe('public, max-age=300');
    expect((await client().raw('GET', '/avatars/M1DST')).headers.get('Cache-Control')).toBe('public, max-age=300');
  });

  it('answers HEAD with the headers and no body', async () => {
    const v = await approved();
    const r = await client().raw('HEAD', `/avatars/M1DST?v=${v}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Length')).toBe(String(bytesOf('small.webp').length));
    expect(r.bytes.length).toBe(0);
  });

  it('serves a callsign with a slash, encoded', async () => {
    await approved();
    await db().prepare("UPDATE players SET callsign = 'GB2/M1DST' WHERE callsign = 'M1DST'").run();
    expect((await client().raw('GET', '/avatars/GB2%2FM1DST')).status).toBe(200);
  });

  it('is 404 for no photo, a waiting photo, a suspended or deleted entrant, a bad callsign, or stored bytes that no longer pass', async () => {
    const { c } = await registerAs('G4OED');
    expect((await client().raw('GET', '/avatars/G4OED')).status).toBe(404);
    await c.post('/me/avatar', webp);
    expect((await client().raw('GET', '/avatars/G4OED')).status).toBe(404);
    expect((await client().raw('GET', '/avatars/M0NONE')).status).toBe(404);
    expect((await client().raw('GET', `/avatars/${encodeURIComponent('<script>')}`)).status).toBe(404);

    await approved();
    for (const status of ['suspended', 'deleted']) {
      await db().prepare("UPDATE players SET status = ?1 WHERE callsign = 'M1DST'").bind(status).run();
      expect((await client().raw('GET', '/avatars/M1DST')).status, status).toBe(404);
    }
    await db().prepare("UPDATE players SET status = 'active' WHERE callsign = 'M1DST'").run();
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(200);
    // Bytes that fail today's check (here, a byte after the end) are not served.
    const bad = bytesOf('small.webp');
    const tampered = new Uint8Array([...bad, 0x00]);
    await db().prepare("UPDATE avatars SET small = ?1 WHERE state = 'approved'").bind(tampered).run();
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(404);
  });
});
