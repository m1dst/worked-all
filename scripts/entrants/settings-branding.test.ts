/** 021 T012: the branding settings commands (contracts/commands.md). Synthetic images only. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const PNG = Uint8Array.from({ length: 120 }, (_, i) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][i] ?? i % 200);
const files: Record<string, Uint8Array> = {
  'logo.png': PNG,
  'logo.jpg': PNG, // a PNG under another name: judged by its bytes
  'logo.svg': new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  'big.png': Uint8Array.from({ length: 60_001 }, (_, i) => PNG[i] ?? 0),
};
const readFile = (p: string) => {
  const f = files[p];
  if (!f) throw new Error('ENOENT');
  return f;
};
const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org', readFile }, argv);
const audits = async () =>
  (await env.DB.prepare("SELECT action, actor, target, reason, detail_json FROM audit_log WHERE action LIKE 'settings.%' ORDER BY id").all()).results;

describe('settings logo', () => {
  it('sets a logo judged by its bytes, shows it, and clears it; each change audited', async () => {
    const set = await run(['settings', 'logo', 'set', 'logo.jpg', '--reason', 'club logo']);
    expect(set.code).toBe(0);
    expect(set.text).toMatch(/PNG, 120 bytes/);
    expect((await client().get('/config')).json.clubLogoUrl).toBe(`/api/v1/club/logo?v=${T0}`);
    expect((await run(['settings', 'logo', 'show'])).text).toMatch(/^PNG, 120 bytes, set /);
    expect((await run(['settings', 'logo', 'clear', '--reason', 'rebrand'])).code).toBe(0);
    expect((await run(['settings', 'logo', 'show'])).text).toBe('No logo set.');
    expect((await client().get('/config')).json.clubLogoUrl).toBeNull();
    expect(await audits()).toEqual([
      { action: 'settings.logo', actor: 'organiser:org', target: 'club.logo', reason: 'club logo', detail_json: '{"type":"image/png","bytes":120}' },
      { action: 'settings.logo-clear', actor: 'organiser:org', target: 'club.logo', reason: 'rebrand', detail_json: null },
    ]);
  });

  it('refuses SVG, oversized and missing files, storing nothing', async () => {
    const svg = await run(['settings', 'logo', 'set', 'logo.svg', '--reason', 'x']);
    expect(svg).toMatchObject({ code: 1, text: expect.stringMatching(/logo\.svg is an SVG/) });
    const big = await run(['settings', 'logo', 'set', 'big.png', '--reason', 'x']);
    expect(big).toMatchObject({ code: 1, text: 'big.png is 60,001 bytes; the limit is 60,000 (resize or compress it).' });
    expect((await run(['settings', 'logo', 'set', 'nope.png', '--reason', 'x'])).code).toBe(1);
    expect((await run(['settings', 'logo', 'set', 'logo.png'])).code).toBe(2); // no reason
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM settings WHERE key = 'club.logo'").first()).toEqual({ n: 0 });
  });
});

describe('settings club-url, invite and source-url', () => {
  it('set and clear the addresses /config reports', async () => {
    expect((await run(['settings', 'club-url', 'https://club.example.org', '--reason', 'website'])).code).toBe(0);
    expect((await run(['settings', 'invite', 'organiser@example.org', '--reason', 'invite clubs'])).code).toBe(0);
    expect((await run(['settings', 'source-url', 'https://git.example.org/worked-all', '--reason', 'source'])).code).toBe(0);
    expect((await client().get('/config')).json).toMatchObject({
      clubUrl: 'https://club.example.org',
      clubInvite: { kind: 'email', value: 'organiser@example.org' },
      sourceUrl: 'https://git.example.org/worked-all',
    });
    expect((await run(['settings', 'invite', 'https://club.example.org/contact', '--reason', 'page'])).code).toBe(0);
    expect((await client().get('/config')).json.clubInvite).toEqual({ kind: 'url', value: 'https://club.example.org/contact' });
    expect((await run(['settings', 'club-url', '--clear', '--reason', 'gone'])).code).toBe(0);
    expect((await client().get('/config')).json.clubUrl).toBeNull();
    expect((await audits()).map((r) => r.action)).toEqual([
      'settings.club-url',
      'settings.invite',
      'settings.source-url',
      'settings.invite',
      'settings.club-url-clear',
    ]);
  });

  it('analytics: off until a valid site token is set, and off again when cleared (041)', async () => {
    const token = '0123456789abcdef0123456789abcdef';
    expect((await client().get('/config')).json).not.toHaveProperty('analyticsToken');
    expect((await run(['settings', 'analytics', 'not-a-token', '--reason', 'x'])).code).toBe(1);
    expect((await run(['settings', 'analytics', token])).code).toBe(2); // no reason
    expect((await client().get('/config')).json).not.toHaveProperty('analyticsToken');
    expect((await run(['settings', 'analytics', token, '--reason', 'count visits'])).code).toBe(0);
    expect((await client().get('/config')).json.analyticsToken).toBe(token);
    expect((await run(['settings', 'analytics', '--clear', '--reason', 'stop'])).code).toBe(0);
    expect((await client().get('/config')).json).not.toHaveProperty('analyticsToken');
    expect((await audits()).map((r) => r.action)).toEqual(['settings.analytics', 'settings.analytics-clear']);
  });

  it('refuses unusable addresses with the reason', async () => {
    expect(await run(['settings', 'club-url', 'javascript:alert(1)', '--reason', 'x'])).toMatchObject({
      code: 1,
      text: expect.stringMatching(/http:\/\/ or https:\/\//),
    });
    expect((await run(['settings', 'club-url', 'https://user:pw@example.org', '--reason', 'x'])).code).toBe(1);
    expect((await run(['settings', 'invite', 'not an address', '--reason', 'x'])).code).toBe(1);
    expect((await run(['settings', 'source-url', '--reason', 'x'])).code).toBe(2);
    expect((await run(['settings', 'colour', '--reason', 'x'])).code).toBe(2);
  });
});
