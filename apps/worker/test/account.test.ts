/** 004 T073 (US7 AS1; FR-029, FR-032): the account view and "download my data". */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, setSetting } from './client.js';
import { wae2027Entry } from './fixtures.js';

beforeEach(() => setSetting('registration.mode', 'open'));

describe('GET /me', () => {
  it('shows the principal, registration date, aliases, requests, entries (with locks) and sessions', async () => {
    const { c, key } = await registerAs('M1DST');
    await wae2027Entry('M1DST');
    await c.post('/me/aliases', { callsign: 'M7DST' });
    await client().post('/auth/login', { callsign: 'M1DST', accessKey: key });
    const r = await c.get('/me');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      principal: { callsign: 'M1DST', aliases: [], status: 'active' },
      registeredAt: expect.stringMatching(/^2027-01-10T12:00:00Z$/),
      aliases: [],
      aliasRequests: [{ callsign: 'M7DST', status: 'requested' }],
      entries: [{ contestId: 'wae-2027', status: 'active', locked: {} }],
    });
    expect(r.json.sessions).toHaveLength(2);
    expect(r.json.sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    expect(JSON.stringify(r.json)).not.toMatch(/playerId|token|verifier|sha256/);
  });

  it('needs a session; a suspended entrant can still see their account', async () => {
    expect((await client().get('/me')).json.error.code).toBe('UNAUTHENTICATED');
    const { c } = await registerAs('M1DST');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    expect((await c.get('/me')).json.principal.status).toBe('suspended');
  });
});

describe('GET /me/export', () => {
  it('is an attachment with everything about the entrant and no secrets or other entrants', async () => {
    const { c, key } = await registerAs('M1DST');
    await registerAs('G4OED');
    await wae2027Entry('M1DST');
    await c.post('/contests/wae-2027/entry', {});
    const r = await c.get('/me/export');
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Disposition')).toBe('attachment; filename="worked-all-M1DST-data.json"');
    expect(r.json).toMatchObject({
      site: 'Worked All',
      callsign: 'M1DST',
      status: 'active',
      entries: [{ contestId: 'wae-2027', declarationHistory: [] }],
      activity: expect.arrayContaining([expect.objectContaining({ action: 'entrant.register' }), expect.objectContaining({ action: 'entry.enter' })]),
    });
    const text = JSON.stringify(r.json);
    expect(text).not.toMatch(/sha256:|[0-9a-f]{64}/);
    expect(text).not.toContain(key.slice(3));
    expect(text).not.toContain('G4OED');
    const ipHashes = (await env.DB.prepare("SELECT bucket FROM rate_limits WHERE bucket LIKE '%-ip:%'").all<{ bucket: string }>()).results.map(
      (b) => b.bucket.split(':')[1]!,
    );
    expect(ipHashes.length).toBeGreaterThan(0);
    for (const h of ipHashes) expect(text).not.toContain(h);
  });
});
