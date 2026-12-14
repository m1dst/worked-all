/** 004 T073 (US7 AS1; FR-029, FR-032): the account view and "download my data". */
import { env } from 'cloudflare:test';
import { AVATAR_FIXTURES } from '../../../tests/fixtures/avatars/fixtures.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, setSetting, T0 } from './client.js';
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

describe('GET /me/export (027 photos)', () => {
  it('includes the approved and waiting photos as data URIs with their dates', async () => {
    const { c } = await registerAs('M1DST');
    expect((await c.get('/me/export')).json.avatar).toEqual({ approved: null, waiting: null });
    const uri = (n: string, t: string) => `data:${t};base64,${AVATAR_FIXTURES[n]!}`;
    const id = (await c.post('/me/avatar', { large: uri('large.webp', 'image/webp'), small: uri('small.webp', 'image/webp') })).json.waiting.id;
    await env.DB.prepare("UPDATE avatars SET state = 'approved', approved_at = ?2, approved_by = 'test' WHERE id = ?1")
      .bind(id, T0 + 60)
      .run();
    await c.post('/me/avatar', { large: uri('large.png', 'image/png'), small: uri('small.png', 'image/png') });
    const r = (await c.get('/me/export')).json.avatar;
    expect(r.approved).toEqual({
      sentAt: '2027-01-10T12:00:00Z',
      approvedAt: '2027-01-10T12:01:00Z',
      large: uri('large.webp', 'image/webp'),
      small: uri('small.webp', 'image/webp'),
    });
    expect(r.waiting).toEqual({ sentAt: '2027-01-10T12:00:00Z', large: uri('large.png', 'image/png'), small: uri('small.png', 'image/png') });
  });
});

describe('GET /me/export (032 QRZ logbooks)', () => {
  it('lists each linked logbook with where its key is kept and its tail, never the key, sealed key or hash', async () => {
    const { c } = await registerAs('M1DST');
    expect((await c.get('/me/export')).json.qrzLogbooks).toEqual([]);
    const pid = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1DST'").first<{ id: number }>())!.id;
    await env.DB.prepare(
      "INSERT INTO qrz_links (player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, last_pull_at, last_outcome, last_added, created_at) VALUES (?1, 'M1DST', 'site', ?2, 'WXYZ', 'v1.SEALEDKEYTEXT', '2027-01-01', ?3, 'ok', 4, ?3)",
    )
      .bind(pid, 'b'.repeat(64), T0)
      .run();
    const r = (await c.get('/me/export')).json;
    expect(r.qrzLogbooks).toEqual([
      {
        callsign: 'M1DST',
        keptOn: 'site',
        keyEndsWith: 'WXYZ',
        linkedAt: '2027-01-10T12:00:00Z',
        lastPullAt: '2027-01-10T12:00:00Z',
        lastOutcome: 'ok',
        lastAdded: 4,
      },
    ]);
    const text = JSON.stringify(r);
    expect(text).not.toContain('SEALEDKEYTEXT');
    expect(text).not.toContain('b'.repeat(64));
  });
});
