/** 004 T031 (US1 AS1–AS3, FR-001–FR-003, SC-002): registering a callsign. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, setSetting } from './client.js';

const KEY_RE = /^WA-([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/;

beforeEach(() => setSetting('registration.mode', 'open'));

describe('POST /auth/register', () => {
  it('registers the base callsign, shows a WA- key once, sets the session cookie, and stores only a verifier', async () => {
    const c = client();
    const r = await c.post('/auth/register', { callsign: 'g4oed/p' });
    expect(r.status).toBe(201);
    expect(r.json.principal).toEqual({ callsign: 'G4OED', aliases: [], status: 'active', sessionExpiresAt: expect.any(String) });
    expect(r.json.principal).not.toHaveProperty('playerId');
    expect(r.json.accessKey).toMatch(KEY_RE);
    expect(r.headers.get('Set-Cookie')).toMatch(/^__Host-wa_session=[0-9a-f]{64}; Path=\/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
    const creds = (await env.DB.prepare('SELECT kind, verifier, created_by FROM credentials').all()).results;
    expect(creds).toEqual([{ kind: 'access_key', verifier: expect.stringMatching(/^sha256:[0-9a-f]{64}$/), created_by: 'player' }]);
    const raw = String(r.json.accessKey).replace(/^WA-/, '').replace(/-/g, '');
    const everything = JSON.stringify((await env.DB.prepare('SELECT * FROM credentials, sessions, players').all()).results);
    expect(everything).not.toContain(raw);
    expect(everything).not.toContain(c.cookie.split('=')[1]!);
    expect((await env.DB.prepare('SELECT actor, action, target FROM audit_log').all()).results).toEqual([
      { actor: expect.stringMatching(/^entrant:\d+$/), action: 'entrant.register', target: 'G4OED' },
    ]);
    expect((await c.get('/auth/me')).json).toMatchObject({ authenticated: true, principal: { callsign: 'G4OED' } });
  });

  it('refuses "MOIEP" with the letter-O hint, and SWL1066 as not a callsign (D12)', async () => {
    const o = await client().post('/auth/register', { callsign: 'MOIEP' });
    expect(o.status).toBe(400);
    expect(o.json.error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'callsign', hint: 'letter-o-for-zero' } });
    expect(o.json.error.message).toMatch(/letter O where a zero \(0\) belongs, e\.g\. M0IEP/);
    const swl = await client().post('/auth/register', { callsign: 'swl1066' });
    expect(swl.status).toBe(400);
    expect(swl.json.error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'callsign', notACallsign: true } });
    expect(swl.json.error.message).toMatch(/SWL1066 isn't a callsign/);
  });

  it('refuses G4OED, G4OED/M and EA8/G4OED once G4OED is registered, with the recovery hint', async () => {
    await client().post('/auth/register', { callsign: 'G4OED' });
    for (const call of ['G4OED', 'g4oed/m', 'EA8/G4OED']) {
      const r = await client().post('/auth/register', { callsign: call });
      expect(r.status).toBe(409);
      expect(r.json.error.code).toBe('CALLSIGN_TAKEN');
      expect(r.json.error.message).toBe("G4OED is already registered. If it's yours and you've lost your key, ask the organiser for a recovery code.");
    }
  });

  it('a suspended or deleted account still holds its callsign (FR-009)', async () => {
    await client().post('/auth/register', { callsign: 'G4OED' });
    for (const status of ['suspended', 'deleted']) {
      await env.DB.prepare('UPDATE players SET status = ?1').bind(status).run();
      expect((await client().post('/auth/register', { callsign: 'G4OED' })).json.error.code).toBe('CALLSIGN_TAKEN');
    }
  });

  it('100 concurrent attempts to claim one callsign give exactly one registration (SC-002)', async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => client().post('/auth/register', { callsign: 'G4RACE' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(99);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM players WHERE callsign = 'G4RACE'").first<{ n: number }>())!.n).toBe(1);
  });

  it('limits registrations to 5 per client address per hour', async () => {
    const c = client();
    for (let i = 0; i < 5; i++) expect((await c.post('/auth/register', { callsign: `M${i}ABC` })).status).toBe(201);
    const r = await c.post('/auth/register', { callsign: 'M9ABC' });
    expect(r.status).toBe(429);
    expect(r.json.error.code).toBe('RATE_LIMITED');
  });
});
