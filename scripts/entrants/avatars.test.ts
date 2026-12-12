/** 027 T030 (US5; contracts/cli.md): the organiser's `avatars` commands. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../tests/fixtures/avatars/fixtures.js';
import { registerAs, setSetting, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'organiser@club' }, argv);
const photo = { large: `data:image/webp;base64,${AVATAR_FIXTURES['large.webp']!}`, small: `data:image/webp;base64,${AVATAR_FIXTURES['small.webp']!}` };
const audits = async () =>
  (await env.DB.prepare("SELECT actor, action, target, reason FROM audit_log WHERE action LIKE 'avatar.%' AND action <> 'avatar.submit' ORDER BY id").all())
    .results;

async function waiting(call: string): Promise<number> {
  const { c } = await registerAs(call);
  return (await c.post('/me/avatar', photo)).json.waiting.id;
}

beforeEach(() => setSetting('registration.mode', 'open'));

describe('avatars commands', () => {
  it('pending lists waiting photos with sizes and points to the organiser page', async () => {
    expect((await run(['avatars', 'pending'])).text).toBe('No photos are waiting.');
    const id = await waiting('M0ABC');
    const r = await run(['avatars', 'pending', '--json']);
    expect(r.json).toEqual([
      { id, callsign: 'M0ABC', submittedAt: expect.any(Number), type: 'image/webp', bytes: { large: expect.any(Number), small: expect.any(Number) } },
    ]);
    const text = (await run(['avatars', 'pending'])).text;
    expect(text).toMatch(/M0ABC/);
    expect(text).toMatch(/organiser page/);
  });

  it('approve (reason optional) prints the SHA-256; a second approve is refused with the API message', async () => {
    const id = await waiting('M0ABC');
    const r = await run(['avatars', 'approve', String(id)]);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/M0ABC's photo is approved \(version \d+, SHA-256 [0-9a-f]{64}\)/);
    const again = await run(['avatars', 'approve', String(id), '--reason', 'again']);
    expect(again.code).toBe(1);
    expect(again.text).toMatch(/already decided/);
    expect(await audits()).toEqual([{ actor: 'organiser:organiser@club', action: 'avatar.approve', target: 'M0ABC', reason: null }]);
  });

  it('reject and remove need a reason the entrant then sees; bad input is a usage error', async () => {
    const id = await waiting('M0ABC');
    expect((await run(['avatars', 'reject', String(id)])).code).toBe(2);
    expect((await run(['avatars', 'reject', 'x', '--reason', 'r'])).code).toBe(2);
    expect((await run(['avatars', 'frobnicate'])).code).toBe(2);
    expect((await run(['avatars', 'reject', String(id), '--reason', 'Please use a photo of yourself.'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT kind, reason FROM avatar_notices').first()).toEqual({ kind: 'rejected', reason: 'Please use a photo of yourself.' });

    const id2 = await waiting('G4OED');
    await run(['avatars', 'approve', String(id2), '--reason', 'ok']);
    expect((await run(['avatars', 'remove', 'G4OED'])).code).toBe(2);
    expect((await run(['avatars', 'remove', 'g4oed', '--reason', 'Not you.'])).code).toBe(0);
    const none = await run(['avatars', 'remove', 'G4OED', '--reason', 'again']);
    expect(none.code).toBe(1);
    expect(none.text).toBe('That entrant has no approved photo.');
    expect((await run(['avatars', 'remove', 'M0NONE', '--reason', 'who'])).code).toBe(1);
    expect((await audits()).map((a) => (a as { action: string }).action)).toEqual(['avatar.reject', 'avatar.approve', 'avatar.remove']);
  });
});
