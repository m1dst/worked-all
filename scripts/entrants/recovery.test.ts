/** 004 T058 (US4 AS1, FR-010, FR-009): the organiser issues a one-time recovery code. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, setSetting, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const run = (argv: string[], now = T0) => runCommand({ db: env.DB, now, actor: 'organiser@club' }, argv);

beforeEach(() => setSetting('registration.mode', 'open'));

describe('recovery issue', () => {
  it('prints a WA- code once, stores only its verifier for 72 h, cancels older codes and ends every session', async () => {
    const { c } = await registerAs('G4OED');
    const first = await run(['recovery', 'issue', 'G4OED', '--reason', 'lost key']);
    expect(first.code).toBe(0);
    const code = (first.json as { code: string }).code;
    expect(code).toMatch(/^WA-([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/);
    expect(first.text).toContain(code);
    expect((await c.get('/auth/me')).json.authenticated).toBe(false);
    const second = await run(['recovery', 'issue', 'G4OED', '--reason', 'lost key again']);
    const rows = (await env.DB.prepare("SELECT verifier, expires_at, revoked_at, created_by FROM credentials WHERE kind = 'recovery_code' ORDER BY id").all())
      .results as {
      verifier: string;
      expires_at: number;
      revoked_at: number | null;
      created_by: string;
    }[];
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => /^sha256:[0-9a-f]{64}$/.test(r.verifier) && r.expires_at === T0 + 72 * 3600 && r.created_by === 'organiser')).toBe(true);
    expect(rows[0]!.revoked_at).toBe(T0);
    expect(rows[1]!.revoked_at).toBeNull();
    const dump = JSON.stringify((await env.DB.prepare('SELECT * FROM credentials, audit_log').all()).results);
    for (const x of [code, (second.json as { code: string }).code]) expect(dump).not.toContain(x.replace(/^WA-/, '').replace(/-/g, ''));
    expect(await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'recovery.issue' ORDER BY id LIMIT 1").first()).toEqual({
      actor: 'organiser:organiser@club',
      target: 'G4OED',
      reason: 'lost key',
    });
  });

  it('is refused for a suspended account and for an unknown callsign', async () => {
    await registerAs('G4OED');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    const r = await run(['recovery', 'issue', 'G4OED', '--reason', 'x']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/suspended/);
    expect((await run(['recovery', 'issue', 'G9NONE', '--reason', 'x'])).code).toBe(1);
  });

  it('restores a deleted account', async () => {
    await registerAs('G4OED');
    await env.DB.prepare("UPDATE players SET status = 'deleted'").run();
    const r = await run(['recovery', 'issue', 'G4OED', '--reason', 'came back']);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ restored: true });
    expect(await env.DB.prepare('SELECT status FROM players').first()).toEqual({ status: 'active' });
    expect(
      (await env.DB.prepare("SELECT action FROM audit_log WHERE action IN ('entrant.restore', 'recovery.issue') ORDER BY id").all()).results.map(
        (x) => (x as { action: string }).action,
      ),
    ).toEqual(['entrant.restore', 'recovery.issue']);
    const redeem = await client().post('/auth/recover', { callsign: 'G4OED', recoveryCode: (r.json as { code: string }).code });
    expect(redeem.status).toBe(200);
  });

  it('needs a reason', async () => {
    await registerAs('G4OED');
    const r = await run(['recovery', 'issue', 'G4OED']);
    expect(r.code).toBe(2);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM credentials WHERE kind = 'recovery_code'").first<{ n: number }>())!.n).toBe(0);
  });
});

describe('038: restoring a deleted account is noticed', () => {
  const notices = async () =>
    (await env.DB.prepare("SELECT text FROM organiser_notices WHERE kind = 'entrant.restore' ORDER BY id").all<{ text: string }>()).results.map((r) => r.text);

  it('writes an entrant.restore notice for a deleted account, and none for an active one', async () => {
    await registerAs('G4OED');
    expect((await run(['recovery', 'issue', 'G4OED', '--reason', 'lost key'])).code).toBe(0);
    expect(await notices()).toEqual([]);
    expect((await run(['entrants', 'delete', 'G4OED', '--confirm', 'G4OED', '--reason', 'asked'])).code).toBe(0);
    expect((await run(['recovery', 'issue', 'G4OED', '--reason', 'came back'])).code).toBe(0);
    expect(await notices()).toEqual(["G4OED's account was restored by organiser@club: came back"]);
  });
});
