/** 004 T032 (US1 AS4, FR-006, FR-007): registration modes and the optional human check. */
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { client, DAY, loadLists, setSetting, T0 } from './client.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { removeOverride } from '../src/refdata/lists.js';

const register = (callsign: string, opts: Parameters<typeof client>[0] = {}, body: Record<string, unknown> = {}) =>
  client(opts).post('/auth/register', { callsign, ...body });

afterEach(() => vi.unstubAllGlobals());

describe('registration modes', () => {
  it('lists (the default): members, invited clubs and the allowlist may register; others are told why', async () => {
    await setSetting('club.name', 'Test Club');
    await loadLists({ members: ['M1DST'], invited: [{ value: 'M0ANA', group: 'ANDOVER' }] });
    await env.DB.prepare("INSERT INTO registration_allowlist (callsign, created_at) VALUES ('G0VIP', 0)").run();
    expect((await register('M1DST')).status).toBe(201);
    expect((await register('M0ANA')).status).toBe(201);
    expect((await register('G0VIP')).status).toBe(201);
    const no = await register('G9ZZZ');
    expect(no.status).toBe(403);
    expect(no.json.error).toMatchObject({
      code: 'NOT_ON_LIST',
      message: 'Registration is open to members of Test Club and invited clubs. Ask the organiser if you should be on the list.',
    });
  });

  it('lists: a member whose period has closed may not register', async () => {
    await loadLists({ members: ['G3OLD'] });
    await removeOverride(createD1RefStore(env.DB), { list: 'members', call: 'G3OLD', from: T0 - DAY, reason: 'lapsed', author: 'test', now: T0 - DAY });
    expect((await register('G3OLD')).json.error.code).toBe('NOT_ON_LIST');
  });

  it('open admits any valid callsign; allowlist admits only the allowlist; closed admits no one', async () => {
    await setSetting('registration.mode', 'open');
    expect((await register('G9ZZZ')).status).toBe(201);
    await setSetting('registration.mode', 'allowlist');
    await loadLists({ members: ['M1DST'] });
    expect((await register('M1DST')).json.error.code).toBe('NOT_ALLOWLISTED');
    await env.DB.prepare("INSERT INTO registration_allowlist (callsign, created_at) VALUES ('M1DST', 0)").run();
    expect((await register('M1DST')).status).toBe(201);
    await setSetting('registration.mode', 'closed');
    expect((await register('G4NEW')).json.error.code).toBe('REGISTRATION_CLOSED');
  });

  it('requires Turnstile when the secret is configured, and not otherwise', async () => {
    await setSetting('registration.mode', 'open');
    const verify = vi.fn(async (_url: string, init: RequestInit) => {
      const token = (init.body as FormData).get('response');
      return new Response(JSON.stringify({ success: token === 'good' }));
    });
    vi.stubGlobal('fetch', verify);
    const secret = { env: { TURNSTILE_SECRET_KEY: 'secret' } };
    expect((await register('G4AAA', secret)).json.error.code).toBe('TURNSTILE_FAILED');
    expect((await register('G4AAA', secret, { turnstileToken: 'bad' })).json.error.code).toBe('TURNSTILE_FAILED');
    expect((await register('G4AAA', secret, { turnstileToken: 'good' })).status).toBe(201);
    expect(verify).toHaveBeenCalledWith('https://challenges.cloudflare.com/turnstile/v0/siteverify', expect.anything());
    verify.mockClear();
    expect((await register('G4BBB')).status).toBe(201);
    expect(verify).not.toHaveBeenCalled();
  });
});
