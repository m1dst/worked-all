/** 004 T067 (US6 AS1, AS2, AS4; FR-026–FR-028; SC-007): list, show, suspend and restore entrants. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, loadLists, registerAs, setSetting, T0 } from '../../apps/worker/test/client.js';
import { wae2027Entry } from '../../apps/worker/test/fixtures.js';
import { addOrganiser } from '../../apps/worker/src/organisers/role.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org' }, argv);

beforeEach(async () => {
  await setSetting('registration.mode', 'open');
  await loadLists({ invited: [{ value: 'M0ANA', group: 'ANDOVER' }] });
});

describe('entrants commands', () => {
  it('list for a contest shows callsign, entry status, group, declarations, entry and first-upload times; filters by group and status', async () => {
    for (const call of ['M1DST', 'M0ANA']) {
      await registerAs(call);
      await wae2027Entry(call);
    }
    const all = await run(['entrants', 'list', '--contest', 'wae-2027', '--json']);
    expect(all.code).toBe(0);
    expect(all.json).toEqual([
      { callsign: 'M0ANA', account: 'active', status: 'active', group: 'ANDOVER', declarations: {}, enteredAt: T0, firstUploadAt: null },
      { callsign: 'M1DST', account: 'active', status: 'active', group: null, declarations: {}, enteredAt: T0, firstUploadAt: null },
    ]);
    expect(((await run(['entrants', 'list', '--contest', 'wae-2027', '--group', 'andover', '--json'])).json as unknown[]).length).toBe(1);
    expect(((await run(['entrants', 'list', '--contest', 'wae-2027', '--status', 'withdrawn', '--json'])).json as unknown[]).length).toBe(0);
    expect((await run(['entrants', 'list'])).text).toMatch(/M0ANA\s+active/);
  });

  it('show never prints a verifier, key or token', async () => {
    const { key, c } = await registerAs('M1DST');
    const r = await run(['entrants', 'show', 'M1DST', '--json']);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ callsign: 'M1DST', status: 'active', sessions: { live: 1 } });
    const text = r.text + JSON.stringify(r.json);
    expect(text).not.toMatch(/sha256:/);
    expect(text).not.toContain(key.slice(3, 12));
    expect(text).not.toContain(c.cookie.split('=')[1]!.slice(0, 16));
  });

  it('suspend ends sessions and blocks sign-in, recovery and entries; standings data is untouched; restore undoes it', async () => {
    const { c, key } = await registerAs('M1DST');
    await wae2027Entry('M1DST');
    const before = await env.DB.prepare('SELECT * FROM entries').all();
    const s = await run(['entrants', 'suspend', 'M1DST', '--reason', 'abuse of the upload page']);
    expect(s.code).toBe(0);
    expect((await c.get('/auth/me')).json.authenticated).toBe(false);
    expect((await client().post('/auth/login', { callsign: 'M1DST', accessKey: key })).json.error.code).toBe('ACCOUNT_SUSPENDED');
    expect((await run(['recovery', 'issue', 'M1DST', '--reason', 'x'])).code).toBe(1);
    expect((await env.DB.prepare('SELECT * FROM entries').all()).results).toEqual(before.results);
    expect((await run(['entrants', 'restore', 'M1DST', '--reason', 'sorted out'])).code).toBe(0);
    expect((await client().post('/auth/login', { callsign: 'M1DST', accessKey: key })).status).toBe(200);
  });

  it('every change is audited with actor, time, target and reason (SC-007); a missing reason changes nothing (US6 AS4)', async () => {
    await registerAs('M1DST');
    expect((await run(['entrants', 'suspend', 'M1DST'])).code).toBe(2);
    expect(await env.DB.prepare('SELECT status FROM players').first()).toEqual({ status: 'active' });
    await run(['entrants', 'suspend', 'M1DST', '--reason', 'r1']);
    await run(['entrants', 'restore', 'M1DST', '--reason', 'r2']);
    const rows = (await env.DB.prepare("SELECT at, actor, action, target, reason FROM audit_log WHERE actor LIKE 'organiser:%' ORDER BY id").all()).results;
    expect(rows).toEqual([
      { at: T0, actor: 'organiser:org', action: 'entrant.suspend', target: 'M1DST', reason: 'r1' },
      { at: T0, actor: 'organiser:org', action: 'entrant.restore', target: 'M1DST', reason: 'r2' },
    ]);
  });

  it('usage errors exit 2', async () => {
    expect((await run(['nonsense'])).code).toBe(2);
    expect((await run(['entrants'])).code).toBe(2);
    expect((await run(['entrants', 'show'])).code).toBe(2);
  });
});

describe('027: suspension and photos', () => {
  it("suspending and restoring refresh the entrant's contests, so their photo stops and starts showing at once", async () => {
    await registerAs('M1DST');
    await wae2027Entry('M1DST');
    const version = async () =>
      (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v ?? 0;
    const v0 = await version();
    expect((await run(['entrants', 'suspend', 'M1DST', '--reason', 'r'])).code).toBe(0);
    expect(await version()).toBe(v0 + 1);
    expect((await run(['entrants', 'restore', 'M1DST', '--reason', 'r'])).code).toBe(0);
    expect(await version()).toBe(v0 + 2);
  });
});

describe('038: account actions on the command line notice every organiser', () => {
  // The command line's default actor (scripts/admin) is the bare word "organiser".
  const cli = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'organiser' }, argv);
  const notices = async (kind: string) =>
    (await env.DB.prepare('SELECT text FROM organiser_notices WHERE kind = ?1 ORDER BY id').bind(kind).all<{ text: string }>()).results.map((r) => r.text);

  it('delete keeps its output and exit codes and writes one notice; it still deletes an organiser', async () => {
    await registerAs('M1DST');
    const r = await cli(['entrants', 'delete', 'M1DST', '--confirm', 'M1DST', '--reason', 'asked to leave']);
    expect(r.code).toBe(0);
    expect(r.text).toBe('M1DST is deleted. The callsign stays reserved; restore it with recovery issue.');
    expect(r.json).toEqual({ callsign: 'M1DST', status: 'deleted' });
    expect(await notices('entrant.delete')).toEqual(["M1DST's account was deleted from the command line: asked to leave"]);
    const again = await cli(['entrants', 'delete', 'M1DST', '--confirm', 'M1DST', '--reason', 'again']);
    expect(again.code).toBe(1);
    expect(again.text).toBe('M1DST is already deleted.');
    expect(await notices('entrant.delete')).toHaveLength(1);

    await registerAs('M0ANA');
    await addOrganiser(env.DB, { callsign: 'M0ANA', actor: 'organiser', reason: 't', now: T0 });
    expect((await run(['entrants', 'delete', 'M0ANA', '--confirm', 'M0ANA', '--reason', 'r'])).code).toBe(0);
    expect(await notices('entrant.delete')).toContain("M0ANA's account was deleted by org: r");
  });
  it('suspend and restore keep their output and exit codes and each writes a notice; an organiser can still be suspended', async () => {
    await registerAs('M1DST');
    const s1 = await cli(['entrants', 'suspend', 'M1DST', '--reason', 'abuse', '--json']);
    expect(s1.code).toBe(0);
    expect(s1.text).toBe("M1DST is suspended: signed out everywhere, and can't sign in, recover or upload until restored. Standings are unchanged.");
    expect(s1.json).toEqual({ callsign: 'M1DST', status: 'suspended' });
    const again = await cli(['entrants', 'suspend', 'M1DST', '--reason', 'abuse']);
    expect(again.code).toBe(1);
    expect(again.text).toBe('M1DST is suspended.');
    const r1 = await cli(['entrants', 'restore', 'M1DST', '--reason', 'sorted out']);
    expect(r1.code).toBe(0);
    expect(r1.text).toBe('M1DST is active again.');
    expect((await cli(['entrants', 'restore', 'M1DST', '--reason', 'x'])).text).toBe("M1DST isn't suspended.");
    expect(await notices('entrant.suspend')).toEqual(["M1DST's account was suspended from the command line: abuse"]);
    expect(await notices('entrant.restore')).toEqual(["M1DST's account was restored from the command line: sorted out"]);

    await registerAs('M0ANA');
    await addOrganiser(env.DB, { callsign: 'M0ANA', actor: 'organiser', reason: 't', now: T0 });
    expect((await cli(['entrants', 'suspend', 'M0ANA', '--reason', 'r'])).code).toBe(0);
  });
});

describe('040: entrants show', () => {
  it('finds the account under an approved alias, and shows when the primary last changed', async () => {
    await registerAs('2E0WHQ');
    expect((await run(['aliases', 'add', '2E0WHQ', 'M9WHQ', '--reason', 'second licence'])).code).toBe(0);
    const before = await run(['entrants', 'show', 'M9WHQ', '--json']);
    expect(before.code).toBe(0);
    expect(before.json).toMatchObject({ callsign: '2E0WHQ', primaryChangedAt: null });
    expect(before.text).toContain('Main callsign: never changed');
    expect((await run(['aliases', 'primary', '2E0WHQ', 'M9WHQ', '--reason', 'upgrade'])).code).toBe(0);
    const after = await run(['entrants', 'show', '2E0WHQ', '--json']);
    expect(after.json).toMatchObject({ callsign: 'M9WHQ', primaryChangedAt: T0 });
    expect(after.text).toContain('Main callsign: last changed');
    // A revoked alias does not find it.
    expect((await run(['entrants', 'show', 'G4NONE'])).code).toBe(1);
  });
});
