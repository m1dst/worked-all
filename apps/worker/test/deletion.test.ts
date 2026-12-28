/** 004 T074 (US7 AS2–AS4; FR-009, FR-030; SC-010): deleting an account. */
import { env } from 'cloudflare:test';
import { AVATAR_FIXTURES } from '../../../tests/fixtures/avatars/fixtures.js';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { runCommand } from '../../../scripts/entrants/commands.js';
import { client, loadLists, registerAs, registerContest, setSetting, T0 } from './client.js';

const finalContest = { ...wae2027, id: 'wae-2026', title: 'Worked All Europe 2026' };

async function setUp() {
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['M1DST', 'G4OED'] });
  await registerContest(wae2027, 'open');
  await registerContest(finalContest, 'open');
  const m = await registerAs('M1DST');
  const g = await registerAs('G4OED');
  for (const x of [m, g]) {
    await x.c.post('/contests/wae-2027/entry', {});
    await x.c.post('/contests/wae-2026/entry', {});
  }
  await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2026'").run();
  await m.c.post('/me/aliases', { callsign: 'M7DST' });
  return { m, g };
}

const snapshot = async (call: string) =>
  JSON.stringify(
    (
      await env.DB.prepare(
        'SELECT e.contest_id, e.status, e.grp, e.declarations_json, e.entered_at, e.withdrawn_at FROM entries e JOIN players p ON p.id = e.player_id WHERE p.callsign = ?1 ORDER BY e.contest_id',
      )
        .bind(call)
        .all()
    ).results,
  );

beforeEach(() => setSetting('registration.mode', 'open'));

describe('POST /me/delete', () => {
  it('needs the callsign typed to confirm', async () => {
    const { m } = await setUp();
    const r = await m.c.post('/me/delete', { confirmCallsign: 'G4OED' });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('VALIDATION_FAILED');
  });

  it('removes credentials, sessions and waiting requests; withdraws non-final entries; keeps the callsign and final results (SC-010)', async () => {
    const { m, g } = await setUp();
    const others = await snapshot('G4OED');
    const finalBefore = JSON.stringify((await env.DB.prepare("SELECT * FROM entries WHERE contest_id = 'wae-2026' ORDER BY player_id").all()).results);
    const r = await m.c.post('/me/delete', { confirmCallsign: 'm1dst' });
    expect(r.status).toBe(200);
    expect(r.headers.get('Set-Cookie')).toMatch(/^__Host-wa_session=; .*Max-Age=0/);
    const id = (await env.DB.prepare("SELECT id, status FROM players WHERE callsign = 'M1DST'").first<{ id: number; status: string }>())!;
    expect(id.status).toBe('deleted');
    for (const t of ['credentials', 'sessions'])
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE player_id = ?1`).bind(id.id).first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare('SELECT status FROM alias_requests WHERE player_id = ?1').bind(id.id).all()).results).toEqual([{ status: 'withdrawn' }]);
    expect(await env.DB.prepare("SELECT status, withdrawn_by FROM entries WHERE contest_id = 'wae-2027' AND player_id = ?1").bind(id.id).first()).toEqual({
      status: 'withdrawn',
      withdrawn_by: 'deletion',
    });
    expect(JSON.stringify((await env.DB.prepare("SELECT * FROM entries WHERE contest_id = 'wae-2026' ORDER BY player_id").all()).results)).toBe(finalBefore);
    expect(await env.DB.prepare("SELECT contest_id, detail_json FROM rescore_requests WHERE kind = 'entrant'").all()).toMatchObject({
      results: [
        { contest_id: 'wae-2027', detail_json: JSON.stringify({ player: id.id, cause: 'deletion' }) },
        { contest_id: '*', detail_json: JSON.stringify({ player: id.id, cause: 'deletion' }) },
      ],
    });
    expect(await snapshot('G4OED')).toBe(others);
    expect((await g.c.get('/auth/me')).json.authenticated).toBe(true);
    expect((await client().post('/auth/register', { callsign: 'M1DST' })).json.error.code).toBe('CALLSIGN_TAKEN');
    expect(await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'entrant.delete'").first()).toEqual({
      actor: `entrant:${id.id}`,
      target: 'M1DST',
      reason: 'Deleted by the entrant',
    });
  });

  it('the organiser can delete on request, and restore with a recovery code', async () => {
    await setUp();
    const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org' }, argv);
    expect((await run(['entrants', 'delete', 'M1DST', '--reason', 'asked by email'])).code).toBe(2);
    expect((await run(['entrants', 'delete', 'M1DST', '--confirm', 'M1DST', '--reason', 'asked by email'])).code).toBe(0);
    expect(await env.DB.prepare("SELECT status FROM players WHERE callsign = 'M1DST'").first()).toEqual({ status: 'deleted' });
    const r = await run(['recovery', 'issue', 'M1DST', '--reason', 'came back']);
    const redeem = await client().post('/auth/recover', { callsign: 'M1DST', recoveryCode: (r.json as { code: string }).code });
    expect(redeem.status).toBe(200);
    expect(redeem.json.principal.callsign).toBe('M1DST');
  });
});

describe('the last organiser deleting their own account (038 research R11)', () => {
  const grant = (call: string) =>
    env.DB.prepare("INSERT INTO organisers (player_id, granted_at, granted_by) SELECT id, 0, 'test' FROM players WHERE callsign = ?1").bind(call).run();
  const statusOf = async (call: string) =>
    (await env.DB.prepare('SELECT status FROM players WHERE callsign = ?1').bind(call).first<{ status: string }>())!.status;

  it('is refused with what to do instead, and nothing is deleted', async () => {
    const { m } = await setUp();
    await grant('M1DST');
    const r = await m.c.post('/me/delete', { confirmCallsign: 'M1DST' });
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('ORGANISER_REFUSED');
    expect(r.json.error.details.reason).toBe('last_organiser');
    expect(r.json.error.message).toMatch(/only organiser.*Make another organiser first/);
    expect(await statusOf('M1DST')).toBe('active');
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM organisers').first<{ n: number }>())!.n).toBe(1);
    expect((await m.c.get('/auth/me')).json.authenticated).toBe(true);
    expect(await env.DB.prepare("SELECT 1 FROM audit_log WHERE action = 'entrant.delete'").first()).toBeNull();
  });

  it('goes through once another organiser exists, and the other keeps the role', async () => {
    const { m } = await setUp();
    await grant('M1DST');
    await grant('G4OED');
    expect((await m.c.post('/me/delete', { confirmCallsign: 'M1DST' })).status).toBe(200);
    expect(await statusOf('M1DST')).toBe('deleted');
    expect((await env.DB.prepare('SELECT p.callsign FROM organisers o JOIN players p ON p.id = o.player_id').all()).results).toEqual([{ callsign: 'G4OED' }]);
  });

  it('two organisers deleting themselves at the same moment: one goes, the other is refused', async () => {
    const { m, g } = await setUp();
    await grant('M1DST');
    await grant('G4OED');
    const [a, b] = await Promise.all([m.c.post('/me/delete', { confirmCallsign: 'M1DST' }), g.c.post('/me/delete', { confirmCallsign: 'G4OED' })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM organisers').first<{ n: number }>())!.n).toBe(1);
    expect([await statusOf('M1DST'), await statusOf('G4OED')].sort()).toEqual(['active', 'deleted']);
  });

  it('an entrant who is not an organiser deletes as before, even with no organisers at all', async () => {
    const { g } = await setUp();
    expect((await g.c.post('/me/delete', { confirmCallsign: 'G4OED' })).status).toBe(200);
    expect(await statusOf('G4OED')).toBe('deleted');
  });

  it('the command line can still delete the last organiser', async () => {
    await setUp();
    await grant('M1DST');
    const r = await runCommand({ db: env.DB, now: T0, actor: 'org' }, ['entrants', 'delete', 'M1DST', '--confirm', 'M1DST', '--reason', 'asked by email']);
    expect(r.code).toBe(0);
    expect(await statusOf('M1DST')).toBe('deleted');
  });
});

const avatarPhoto = (ext: 'webp' | 'png', type: string) => ({
  large: `data:${type};base64,${AVATAR_FIXTURES[`large.${ext}`]!}`,
  small: `data:${type};base64,${AVATAR_FIXTURES[`small.${ext}`]!}`,
});

describe('027: photos', () => {
  it('deleting an account deletes its photos and notice, and the public picture is gone', async () => {
    await setSetting('registration.mode', 'open');
    const { c } = await registerAs('M1DST');
    const id = (await c.post('/me/avatar', avatarPhoto('webp', 'image/webp'))).json.waiting.id;
    await env.DB.batch([
      env.DB.prepare("UPDATE avatars SET state = 'approved', approved_at = 1, approved_by = 'test' WHERE id = ?1").bind(id),
      env.DB.prepare("INSERT INTO avatar_notices (player_id, kind, reason, at) SELECT player_id, 'removed', 'x', 0 FROM avatars WHERE id = ?1").bind(id),
    ]);
    await c.post('/me/avatar', avatarPhoto('png', 'image/png'));
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(200);
    expect((await c.post('/me/delete', { confirmCallsign: 'M1DST' })).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM avatars').first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM avatar_notices').first<{ n: number }>())!.n).toBe(0);
    expect((await client().raw('GET', '/avatars/M1DST')).status).toBe(404);
  });
});

describe('032: QRZ logbooks', () => {
  it('deleting an account deletes its QRZ links, kept keys and the records they brought, at once (US2-6)', async () => {
    await setSetting('registration.mode', 'open');
    const { c } = await registerAs('M1DST');
    const pid = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1DST'").first<{ id: number }>())!.id;
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, created_at) VALUES (1, ?1, 'M1DST', 'site', ?2, 'ABCD', 'v1.sealed', '2027-01-01', 0)",
      ).bind(pid, 'a'.repeat(64)),
      env.DB.prepare("INSERT INTO qrz_records (link_id, logid, player_id, fingerprint) VALUES (1, 5, ?1, 'x')").bind(pid),
    ]);
    expect((await c.post('/me/delete', { confirmCallsign: 'M1DST' })).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM qrz_links').first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM qrz_records').first<{ n: number }>())!.n).toBe(0);
  });
});
