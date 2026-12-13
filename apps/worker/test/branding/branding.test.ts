/** 021 T007–T009: the club's branding settings, `/config` and `/club/logo` (contracts/api.md). */
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { logoDataUri } from '@sdarc/radio-kit/branding';
import { describe, expect, it } from 'vitest';
import worker from '../../src/index.js';
import type { WorkerEnv } from '../../src/env.js';
import { loadSettings } from '../../src/settings.js';
import { client } from '../client.js';

const PNG = Uint8Array.from({ length: 80 }, (_, i) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][i] ?? i);

async function put(key: string, value: unknown, at = 1_795_800_161): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value_json = ?2, updated_at = ?3',
  )
    .bind(key, JSON.stringify(value), at)
    .run();
}

/** The raw response (the test client reads bodies as text, which would spoil image bytes). */
async function raw(path: string, method = 'GET'): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`https://wa.test/api/v1${path}`, { method }) as Request<unknown, IncomingRequestCfProperties>,
    env as unknown as WorkerEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

describe('branding settings', () => {
  it('reads the website, invitation and source address, and only the logo’s version (never its bytes)', async () => {
    await put('club.url', 'https://club.example.org');
    await put('club.invite', 'organiser@example.org');
    await put('site.sourceUrl', 'https://git.example.org/worked-all');
    await put('club.logo', logoDataUri('image/png', PNG), 1_795_800_200);
    const s = await loadSettings(env.DB);
    expect(s).toMatchObject({
      clubUrl: 'https://club.example.org',
      clubInvite: { kind: 'email', value: 'organiser@example.org' },
      sourceUrl: 'https://git.example.org/worked-all',
      clubLogoVersion: 1_795_800_200,
    });
    await put('club.invite', 'https://club.example.org/contact');
    expect((await loadSettings(env.DB)).clubInvite).toEqual({ kind: 'url', value: 'https://club.example.org/contact' });
  });

  it('ignores stored values that no longer pass the checks (FR-021)', async () => {
    await put('club.url', 'javascript:alert(1)');
    await put('club.invite', 'not an address');
    await put('site.sourceUrl', 'https://user:pw@example.org');
    const s = await loadSettings(env.DB);
    expect([s.clubUrl, s.clubInvite, s.sourceUrl]).toEqual([null, null, null]);
  });
});

describe('GET /config branding (021)', () => {
  it('gives the logo’s versioned address and the club’s addresses', async () => {
    await put('club.url', 'https://club.example.org');
    await put('club.logo', logoDataUri('image/png', PNG), 1_795_800_161);
    const r = await client().get('/config');
    expect(r.json).toMatchObject({ clubUrl: 'https://club.example.org', clubLogoUrl: '/api/v1/club/logo?v=1795800161', clubInvite: null, sourceUrl: null });
  });
});

describe('GET /club/logo', () => {
  it('serves the bytes with their sniffed type; kept a year only at the current version', async () => {
    await put('club.logo', logoDataUri('image/png', PNG), 1_795_800_161);
    const current = await raw('/club/logo?v=1795800161');
    expect(current.status).toBe(200);
    expect(current.headers.get('Content-Type')).toBe('image/png');
    expect(current.headers.get('X-Content-Type-Options')).toBe('nosniff');
    // 031: the newsletter's email shows it from webmail, another origin.
    expect(current.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(current.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect([...new Uint8Array(await current.arrayBuffer())]).toEqual([...PNG]);
    expect((await raw('/club/logo?v=1')).headers.get('Cache-Control')).toBe('public, max-age=300');
    expect((await raw('/club/logo')).headers.get('Cache-Control')).toBe('public, max-age=300');
    const head = await raw('/club/logo?v=1795800161', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.headers.get('Content-Length')).toBe(String(PNG.length));
  });

  it('is not found when no logo is set, or the stored one fails the checks', async () => {
    expect((await client().get('/club/logo')).status).toBe(404);
    await put('club.logo', 'data:image/png;base64,PHN2Zy8+');
    const r = await client().get('/club/logo');
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
  });
});
