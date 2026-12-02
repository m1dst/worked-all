/** 004 T059 (US4 AS2–AS3, FR-007, FR-008, FR-011, SC-004): redeeming a recovery code. */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wae2027Entry } from './fixtures.js';
import { runCommand } from '../../../scripts/entrants/commands.js';
import { client, DAY, HOUR, registerAs, setSetting, T0 } from './client.js';

async function issue(call: string, now = T0): Promise<string> {
  const r = await runCommand({ db: env.DB, now, actor: 'organiser' }, ['recovery', 'issue', call, '--reason', 'lost key']);
  if (r.code !== 0) throw new Error(r.text);
  return (r.json as { code: string }).code;
}

beforeEach(() => setSetting('registration.mode', 'open'));
afterEach(() => vi.unstubAllGlobals());

describe('POST /auth/recover', () => {
  it('gives a new key and session; the old key fails at once; entries are untouched (SC-004)', async () => {
    const { key: oldKey } = await registerAs('G4OED');
    const entryBefore = await wae2027Entry('G4OED');
    const code = await issue('G4OED');
    const r = await client().post('/auth/recover', { callsign: 'g4oed', recoveryCode: code.toLowerCase() });
    expect(r.status).toBe(200);
    expect(r.json.accessKey).toMatch(/^WA-/);
    expect(r.headers.get('Set-Cookie')).toMatch(/^__Host-wa_session=/);
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: oldKey })).status).toBe(401);
    expect((await client().post('/auth/login', { callsign: 'G4OED', accessKey: r.json.accessKey })).status).toBe(200);
    expect(await wae2027Entry('G4OED')).toEqual(entryBefore);
    expect((await env.DB.prepare("SELECT created_by FROM credentials WHERE kind = 'access_key' AND revoked_at IS NULL").first())).toEqual({ created_by: 'recovery' });
    expect((await env.DB.prepare("SELECT action FROM audit_log WHERE action = 'entrant.recover'").all()).results).toHaveLength(1);
  });

  it('refuses a used, expired, unknown or other-callsign code with the same message', async () => {
    await registerAs('G4OED');
    await registerAs('M1DST');
    const used = await issue('G4OED');
    await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: used });
    const reuse = await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: used });
    const old = await issue('G4OED', T0 - 73 * HOUR);
    const expired = await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: old });
    const other = await issue('M1DST');
    const wrongCall = await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: other });
    const unknown = await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: 'WA-0000-0000-0000-0000-0000-0000-00' });
    for (const r of [reuse, expired, wrongCall, unknown]) {
      expect(r.status).toBe(401);
      expect({ ...r.json, requestId: '' }).toEqual({ ...reuse.json, requestId: '' });
    }
    expect(reuse.json.error.code).toBe('RECOVERY_INVALID');
  });

  it('requires Turnstile when configured', async () => {
    await registerAs('G4OED');
    const code = await issue('G4OED');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }))));
    const r = await client({ env: { TURNSTILE_SECRET_KEY: 'secret' } }).post('/auth/recover', { callsign: 'G4OED', recoveryCode: code, turnstileToken: 't' });
    expect(r.json.error.code).toBe('TURNSTILE_FAILED');
  });

  it('limits failed attempts per callsign (20 an hour) and attempts per address (10 an hour)', async () => {
    await registerAs('G4OED');
    const bad = { callsign: 'G4OED', recoveryCode: 'WA-0000-0000-0000-0000-0000-0000-00' };
    const oneAddress = client();
    for (let i = 0; i < 10; i++) expect((await oneAddress.post('/auth/recover', bad)).status).toBe(401);
    expect((await oneAddress.post('/auth/recover', bad)).status).toBe(429);
    for (let i = 0; i < 10; i++) await client().post('/auth/recover', bad);
    const blocked = await client().post('/auth/recover', { ...bad, recoveryCode: await issue('G4OED') });
    expect(blocked.status).toBe(429);
    const later = client({ now: T0 + DAY });
    expect((await later.post('/auth/recover', { ...bad, recoveryCode: await issue('G4OED', T0 + DAY) })).status).toBe(200);
  });

  it('a suspended account cannot recover', async () => {
    await registerAs('G4OED');
    const code = await issue('G4OED');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    expect((await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: code })).json.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});
