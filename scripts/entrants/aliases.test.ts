/** 004 T064 (US5, FR-012, FR-013, FR-027): the organiser's alias commands. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs, setSetting, T0 } from '../../apps/worker/test/client.js';
import { wae2027Entry } from '../../apps/worker/test/fixtures.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'organiser@club' }, argv);
const actions = async () =>
  (await env.DB.prepare("SELECT action, target, reason FROM audit_log WHERE action LIKE 'alias.%' AND actor = 'organiser:organiser@club' ORDER BY id").all())
    .results;

beforeEach(() => setSetting('registration.mode', 'open'));

describe('aliases commands', () => {
  it('pending lists requests; approve links the alias, audits it and asks for a re-score', async () => {
    const { c } = await registerAs('M0ABC');
    await wae2027Entry('M0ABC');
    const req = (await c.post('/me/aliases', { callsign: 'M7ABC' })).json.request;
    const pending = await run(['aliases', 'pending', '--json']);
    expect(pending.json).toEqual([expect.objectContaining({ id: req.id, entrant: 'M0ABC', callsign: 'M7ABC' })]);
    expect((await run(['aliases', 'approve', String(req.id), '--reason', 'Upgraded from M7ABC'])).code).toBe(0);
    expect(await env.DB.prepare("SELECT status FROM player_aliases WHERE callsign = 'M7ABC'").first()).toEqual({ status: 'approved' });
    expect(await actions()).toEqual([{ action: 'alias.approve', target: 'M7ABC', reason: 'Upgraded from M7ABC' }]);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM rescore_requests WHERE kind = 'entrant'").first<{ n: number }>())!.n).toBe(1);
  });

  it('approve is refused, naming the holder, when another entrant has the callsign', async () => {
    const { c } = await registerAs('M0ABC');
    const req = (await c.post('/me/aliases', { callsign: 'GB2XYZ' })).json.request;
    await registerAs('G4OED');
    await run(['aliases', 'add', 'G4OED', 'GB2XYZ', '--reason', 'special event']);
    const r = await run(['aliases', 'approve', String(req.id), '--reason', 'x']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/GB2XYZ is already an alias of G4OED/);
  });

  it('add, reject and revoke, each audited; a missing reason is a usage error', async () => {
    const { c } = await registerAs('M0ABC');
    const req = (await c.post('/me/aliases', { callsign: 'M7AAA' })).json.request;
    expect((await run(['aliases', 'reject', String(req.id)])).code).toBe(2);
    expect((await run(['aliases', 'reject', String(req.id), '--reason', 'not yours'])).code).toBe(0);
    expect((await run(['aliases', 'add', 'M0ABC', 'M7ZZZ', '--reason', 'old call'])).code).toBe(0);
    expect((await run(['aliases', 'revoke', 'M7ZZZ', '--reason', 'mistake'])).code).toBe(0);
    expect((await run(['aliases', 'revoke', 'M7ZZZ', '--reason', 'again'])).code).toBe(1);
    expect((await actions()).map((a) => (a as { action: string }).action)).toEqual(['alias.reject', 'alias.approve', 'alias.revoke']);
  });
});
