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

describe('040: aliases primary', () => {
  async function entrant() {
    await registerAs('2E0WHQ');
    await wae2027Entry('2E0WHQ');
    expect((await run(['aliases', 'add', '2E0WHQ', 'M9WHQ', '--reason', 'second licence'])).code).toBe(0);
    return (await env.DB.prepare("SELECT id FROM players WHERE callsign = '2E0WHQ'").first<{ id: number }>())!.id;
  }

  it('switches, found by the primary or an approved alias: output, --json, audit and the entrant notice', async () => {
    const id = await entrant();
    const r = await run(['aliases', 'primary', '2E0WHQ', 'm9whq', '--reason', 'Licence upgrade']);
    expect(r.code).toBe(0);
    expect(r.text).toBe('2E0WHQ -> M9WHQ: main callsign switched. 2E0WHQ is now another callsign.\nRe-scoring queued in 1 contest.');
    expect(await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'entrant.primary'").first()).toEqual({
      actor: 'organiser:organiser@club',
      target: '2E0WHQ',
      reason: 'Licence upgrade',
    });
    expect(await env.DB.prepare('SELECT kind, reason FROM account_notices WHERE player_id = ?1').bind(id).first()).toEqual({
      kind: 'primary-switched',
      reason: 'Licence upgrade',
    });
    // Back again at once, naming the account by its old callsign (now an alias): no 24-hour rule.
    const back = await run(['aliases', 'primary', '2E0WHQ', '2E0WHQ', '--reason', 'Undo', '--json']);
    expect(back.code).toBe(0);
    expect(back.json).toEqual({ from: 'M9WHQ', to: '2E0WHQ', contests: 1 });
  });

  it('is a usage error without a reason, for an unknown account or a callsign that is not an approved alias', async () => {
    await entrant();
    expect((await run(['aliases', 'primary', '2E0WHQ', 'M9WHQ'])).code).toBe(2);
    expect((await run(['aliases', 'primary', '2E0WHQ'])).code).toBe(2);
    expect((await run(['aliases', 'primary', 'G4NONE', 'M9WHQ', '--reason', 'x'])).code).toBe(2);
    const notAlias = await run(['aliases', 'primary', '2E0WHQ', 'G4NONE', '--reason', 'x']);
    expect(notAlias.code).toBe(2);
    expect(notAlias.text).toMatch(/G4NONE isn't one of 2E0WHQ's approved callsigns/);
    expect(await env.DB.prepare("SELECT 1 AS x FROM players WHERE callsign = '2E0WHQ'").first()).not.toBeNull();
  });

  it('is refused (exit 1) when the account changed at the same moment', async () => {
    const id = await entrant();
    const racing = new Proxy(env.DB, {
      get(target, prop, receiver) {
        if (prop === 'batch')
          return async (stmts: D1PreparedStatement[]) => {
            await target.prepare("UPDATE players SET callsign = 'G0RACE' WHERE id = ?1").bind(id).run();
            return target.batch(stmts);
          };
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    const r = await runCommand({ db: racing, now: T0, actor: 'organiser@club' }, ['aliases', 'primary', '2E0WHQ', 'M9WHQ', '--reason', 'x']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/changed at the same moment/);
  });
});
