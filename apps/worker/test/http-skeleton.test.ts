/** 004 T026: the Worker answers /api/v1 with the kit's envelope, headers and origin check (FR-033). */
import { describe, expect, it } from 'vitest';
import { client, setSetting } from './client.js';

describe('GET /config', () => {
  it('reports the club name and registration mode; no site key unless a Turnstile secret is set', async () => {
    const r = await client().get('/config');
    expect(r.status).toBe(200);
    const noBranding = { clubUrl: null, clubLogoUrl: null, clubInvite: null, sourceUrl: null, music: null, notice: null };
    expect(r.json).toEqual({ clubName: 'Our club', registrationMode: 'lists', ...noBranding });
    await setSetting('club.name', 'Test Club');
    await setSetting('turnstile.siteKey', '0x4AAA-site');
    expect((await client().get('/config')).json).toEqual({ clubName: 'Test Club', registrationMode: 'lists', ...noBranding });
    expect((await client({ env: { TURNSTILE_SECRET_KEY: 'secret' } }).get('/config')).json).toEqual({
      clubName: 'Test Club',
      registrationMode: 'lists',
      turnstileSiteKey: '0x4AAA-site',
      ...noBranding,
    });
  });
});

describe('the API envelope', () => {
  it('unknown paths give NOT_FOUND in the envelope, with a request id and the security headers', async () => {
    const r = await client().get('/nothing-here');
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
    expect(r.json.requestId).toBe(r.headers.get('X-Request-Id'));
    expect(r.headers.get('Content-Security-Policy')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('a POST from another origin is refused', async () => {
    const r = await client().req('POST', '/auth/register', { callsign: 'G4OED' }, { Origin: 'https://evil.test' });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('CSRF_REJECTED');
  });

  it('bodies are limited to 16 KB', async () => {
    const r = await client().post('/auth/register', { callsign: 'G4OED', pad: 'x'.repeat(17 * 1024) });
    expect(r.status).toBe(413);
    expect(r.json.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
