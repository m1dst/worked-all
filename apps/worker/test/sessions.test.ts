/** 004 T033 (US1 AS5–AS7, FR-004, FR-005, FR-008, SC-008): signing in, sessions and key replacement. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, DAY, registerAs, setSetting, T0 } from './client.js';

beforeEach(() => setSetting('registration.mode', 'open'));

describe('sign-in', () => {
  it('works on a new device with a loosely typed key; failures look the same whether the callsign or the key is wrong', async () => {
    const { key } = await registerAs('G4OED');
    const phone = client();
    const ok = await phone.post('/auth/login', { callsign: 'g4oed', accessKey: key.toLowerCase().replaceAll('-', ' ') });
    expect(ok.status).toBe(200);
    expect(ok.json.principal.callsign).toBe('G4OED');
    const wrongKey = await client().post('/auth/login', { callsign: 'G4OED', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' });
    const unknown = await client().post('/auth/login', { callsign: 'G4XXX', accessKey: key });
    expect(wrongKey.status).toBe(401);
    expect({ ...wrongKey.json, requestId: '' }).toEqual({ ...unknown.json, requestId: '' });
    const wm = await client().post('/auth/login', { callsign: 'G4OED', accessKey: key.replace(/^WA/, 'WM') });
    expect(wm.json.error).toMatchObject({ code: 'INVALID_CREDENTIALS', details: { wrongProduct: true } });
  });

  it('the 21st wrong key for a callsign within an hour is refused with a retry time, but the right key still signs in (SC-008)', async () => {
    const { c, key } = await registerAs('G4OED');
    const wrong = () => client().post('/auth/login', { callsign: 'G4OED', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' });
    for (let i = 0; i < 20; i++) expect((await wrong()).status).toBe(401);
    const blocked = await wrong();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(blocked.json.error.details.retryAfterSeconds).toBeGreaterThan(0);
    // Strangers' wrong keys never lock the owner out (security review, 2026-12-08).
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: key })).status).toBe(200);
    expect((await c.get('/auth/me')).json.authenticated).toBe(true);
    const later = client({ now: T0 + 3600 });
    expect((await later.post('/auth/login', { callsign: 'G4OED', accessKey: 'WA-0000-0000-0000-0000-0000-0000-00' })).status).toBe(401);
  });

  it('sessions end after 30 days', async () => {
    const { c } = await registerAs('G4OED');
    c.now = T0 + 30 * DAY + 1;
    const r = await c.post('/auth/rotate-key');
    expect(r.json.error.code).toBe('SESSION_EXPIRED');
    expect((await c.get('/auth/me')).json.authenticated).toBe(false);
  });

  it('sign out ends this session; sign out everywhere ends every one (US1 AS5)', async () => {
    const { c: laptop, key } = await registerAs('G4OED');
    const phone = client();
    await phone.post('/auth/login', { callsign: 'G4OED', accessKey: key });
    const tablet = client();
    await tablet.post('/auth/login', { callsign: 'G4OED', accessKey: key });
    expect((await tablet.post('/auth/logout', {})).json.revoked).toBe('current');
    expect((await laptop.get('/auth/me')).json.authenticated).toBe(true);
    expect((await phone.post('/auth/logout', { all: true })).json.revoked).toBe('all');
    expect((await laptop.get('/auth/me')).json.authenticated).toBe(false);
    expect((await laptop.post('/auth/rotate-key')).json.error.code).toBe('SESSION_EXPIRED');
  });

  it('replacing the key stops the old one at once and ends other sessions, keeping this one (US1 AS6)', async () => {
    const { c, key: oldKey } = await registerAs('G4OED');
    const other = client();
    await other.post('/auth/login', { callsign: 'G4OED', accessKey: oldKey });
    const r = await c.post('/auth/rotate-key');
    expect(r.status).toBe(200);
    expect(r.json.accessKey).toMatch(/^WA-/);
    expect(r.json.principal).not.toHaveProperty('playerId');
    expect((await c.get('/auth/me')).json.authenticated).toBe(true);
    expect((await other.get('/auth/me')).json.authenticated).toBe(false);
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: oldKey })).status).toBe(401);
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: r.json.accessKey })).status).toBe(200);
    expect((await env.DB.prepare("SELECT action FROM audit_log WHERE action = 'entrant.rotate-key'").all()).results).toHaveLength(1);
  });

  it('a suspended account cannot sign in or act', async () => {
    const { c, key } = await registerAs('G4OED');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: key })).json.error.code).toBe('ACCOUNT_SUSPENDED');
    expect((await c.post('/auth/rotate-key')).json.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});
