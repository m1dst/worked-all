/** 004 T069 (FR-006, FR-026): registration mode, allowlist and club name. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org' }, argv);

describe('registration, allowlist and settings commands', () => {
  it('registration show and mode change what /config reports at once', async () => {
    expect((await run(['registration', 'show', '--json'])).json).toEqual({ mode: 'lists', allowlist: 0, clubName: 'Our club', turnstileSiteKey: false });
    expect((await run(['registration', 'mode', 'open', '--reason', 'season opens to all'])).code).toBe(0);
    expect((await client().get('/config')).json.registrationMode).toBe('open');
    expect((await run(['registration', 'mode', 'sometimes', '--reason', 'x'])).code).toBe(2);
    expect((await run(['registration', 'mode', 'closed'])).code).toBe(2);
    expect(await env.DB.prepare("SELECT action, reason FROM audit_log WHERE action = 'registration.mode'").first()).toEqual({
      action: 'registration.mode',
      reason: 'season opens to all',
    });
  });

  it('allowlist add validates each callsign and takes at most 100; remove works', async () => {
    expect((await run(['allowlist', 'add', 'g4vip/p', 'M0ABC', '--note', 'guest operators', '--reason', 'guests'])).code).toBe(0);
    expect((await env.DB.prepare('SELECT callsign, note FROM registration_allowlist ORDER BY callsign').all()).results).toEqual([
      { callsign: 'G4VIP', note: 'guest operators' },
      { callsign: 'M0ABC', note: 'guest operators' },
    ]);
    const bad = await run(['allowlist', 'add', 'MOIEP', '--reason', 'x']);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/letter O/);
    const many = Array.from({ length: 101 }, (_, i) => `M${i % 10}A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    expect((await run(['allowlist', 'add', ...many, '--reason', 'x'])).code).toBe(2);
    expect((await run(['allowlist', 'remove', 'G4VIP', '--reason', 'left'])).code).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM registration_allowlist').first<{ n: number }>())!.n).toBe(1);
  });

  it('settings club-name sets the header text', async () => {
    expect((await run(['settings', 'club-name', 'Anytown ARC', '--reason', 'new installation'])).code).toBe(0);
    expect((await client().get('/config')).json.clubName).toBe('Anytown ARC');
    expect((await run(['settings', 'club-name', '--reason', 'x'])).code).toBe(2);
  });
});
